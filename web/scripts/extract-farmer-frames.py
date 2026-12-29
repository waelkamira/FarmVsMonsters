#!/usr/bin/env python3
"""Extract separated farmer frames from transparent-gutter PNG sheets.

The source is never modified. Fully transparent gutters define frame rows and
columns. Every extracted frame is normalized to a 512x512 transparent canvas,
using one shared scale per source sheet and a common bottom/foot baseline.
Requires Pillow: python -m pip install Pillow
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from PIL import Image, ImageDraw


CANVAS = 512
PADDING = 16
ALPHA_THRESHOLD = 8


def occupied_runs(values: list[bool], minimum_gutter: int = 8) -> list[tuple[int, int]]:
    """Return half-open runs of occupied rows or columns."""
    runs = []
    start = None
    for index, occupied in enumerate(values + [False]):
        if occupied and start is None:
            start = index
        elif not occupied and start is not None:
            runs.append((start, index))
            start = None

    # Tiny transparent slits inside a drawing are not frame separators.
    # Only gaps at least minimum_gutter pixels wide split separate frames.
    merged = []
    for left, right in runs:
        if merged and left - merged[-1][1] < minimum_gutter:
            merged[-1] = (merged[-1][0], right)
        else:
            merged.append((left, right))
    return merged


def detect_frames(image: Image.Image, alpha_threshold: int = ALPHA_THRESHOLD):
    rgba = image.convert("RGBA")
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda value: 255 if value > alpha_threshold else 0)
    width, height = rgba.size
    px = mask.load()

    occupied_columns = [
        any(px[x, y] for y in range(height)) for x in range(width)
    ]
    occupied_rows = [
        any(px[x, y] for x in range(width)) for y in range(height)
    ]
    columns = occupied_runs(occupied_columns)
    rows = occupied_runs(occupied_rows)
    if not columns or not rows:
        raise ValueError("No visible sprite pixels found.")
    boxes = []
    for top, bottom in rows:
        for left, right in columns:
            crop = mask.crop((left, top, right, bottom))
            bbox = crop.getbbox()
            if bbox:
                boxes.append((left + bbox[0], top + bbox[1],
                              left + bbox[2], top + bbox[3]))
    if not boxes:
        raise ValueError("No frames could be detected.")
    return rgba, boxes, rows, columns



def detect_grid_frames(image: Image.Image, frame_width: int, frame_height: int,
                       alpha_threshold: int = ALPHA_THRESHOLD, trailing_right: int = 0):
    """Crop a known Phaser grid; frame boundaries never depend on transparent gutters."""
    if frame_width <= 0 or frame_height <= 0:
        raise ValueError("Frame width and height must be positive.")
    rgba = image.convert("RGBA")
    width, height = rgba.size
    if width % frame_width > trailing_right or height % frame_height:
        raise ValueError(
            f"Image {width}x{height} does not match frame grid "
            f"{frame_width}x{frame_height} with allowed right padding {trailing_right}px; refusing to guess frame boundaries."
        )
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda value: 255 if value > alpha_threshold else 0)
    columns, rows = width // frame_width, height // frame_height
    boxes = []
    for row in range(rows):
        for column in range(columns):
            left, top = column * frame_width, row * frame_height
            bbox = mask.crop((left, top, left + frame_width, top + frame_height)).getbbox()
            if bbox:
                boxes.append((left + bbox[0], top + bbox[1],
                              left + bbox[2], top + bbox[3]))
            else:
                raise ValueError(f"Known grid cell {row * columns + column + 1} is empty.")
    return rgba, boxes, [(row * frame_height, (row + 1) * frame_height) for row in range(rows)], [(col * frame_width, (col + 1) * frame_width) for col in range(columns)]


def normalize_frames(image: Image.Image, boxes, canvas=CANVAS, padding=PADDING,
                     shared_scale: float | None = None):
    usable = canvas - 2 * padding
    max_dimension = max(max(x2 - x1, y2 - y1) for x1, y1, x2, y2 in boxes)
    scale = shared_scale if shared_scale is not None else usable / max_dimension
    if scale <= 0:
        raise ValueError("Scale must be a positive number.")
    if max_dimension * scale > usable:
        raise ValueError(
            f"Scale {scale} makes the largest frame exceed the {usable}px usable area."
        )
    frames = []
    metadata = []
    for index, (x1, y1, x2, y2) in enumerate(boxes, start=1):
        crop = image.crop((x1, y1, x2, y2))
        width = max(1, round(crop.width * scale))
        height = max(1, round(crop.height * scale))
        sprite = crop.resize((width, height), Image.Resampling.LANCZOS)
        frame = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
        x = (canvas - width) // 2
        y = canvas - padding - height
        frame.alpha_composite(sprite, (x, y))
        frames.append(frame)
        metadata.append({
            "frame": index,
            "source_bbox": [x1, y1, x2, y2],
            "source_size": [x2 - x1, y2 - y1],
            "output_size": [canvas, canvas],
            "sprite_bbox_on_canvas": [x, y, x + width, y + height],
            "foot_baseline_y": canvas - padding,
        })
    return frames, metadata, scale



def build_phaser_strip(frames, canvas=CANVAS):
    """Pack normalized frames into a horizontal Phaser spritesheet."""
    if not frames:
        raise ValueError("At least one frame is required.")
    if any(frame.size != (canvas, canvas) for frame in frames):
        raise ValueError(f"Every frame must be {canvas}x{canvas}.")
    strip = Image.new("RGBA", (len(frames) * canvas, canvas), (0, 0, 0, 0))
    for index, frame in enumerate(frames):
        strip.alpha_composite(frame, (index * canvas, 0))
    return strip


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--output-dir", type=Path, default=None)
    parser.add_argument("--alpha-threshold", type=int, default=ALPHA_THRESHOLD)
    parser.add_argument("--frame-width", type=int, default=None, help="Use explicit fixed-grid cell width instead of transparent-gutter detection.")
    parser.add_argument("--frame-height", type=int, default=None, help="Use explicit fixed-grid cell height instead of transparent-gutter detection.")
    parser.add_argument("--trailing-right", type=int, default=0, help="Explicit unused right-edge padding after the final fixed-grid cell.")
    parser.add_argument(
        "--scale", type=float, default=None,
        help="Reuse the exact scale reported for the idle sheet to keep all action sheets the same visual size.",
    )
    args = parser.parse_args()

    if not args.input.is_file():
        raise SystemExit(f"Input image not found: {args.input}")
    output_dir = args.output_dir or args.input.parent / (args.input.stem + "-frames")
    output_dir.mkdir(parents=True, exist_ok=True)

    if (args.frame_width is None) != (args.frame_height is None):
        raise SystemExit("Pass both --frame-width and --frame-height for fixed-grid extraction.")
    with Image.open(args.input) as source:
        detector = detect_grid_frames if args.frame_width is not None else detect_frames
        if detector is detect_grid_frames:
            rgba, boxes, row_runs, column_runs = detector(
                source, args.frame_width, args.frame_height, args.alpha_threshold, args.trailing_right
            )
        else:
            rgba, boxes, row_runs, column_runs = detector(source, args.alpha_threshold)
        frames, metadata, scale = normalize_frames(
            rgba, boxes, shared_scale=args.scale
        )

    for index, frame in enumerate(frames, start=1):
        frame.save(output_dir / f"frame-{index:02d}.png")

    # A Phaser-ready horizontal spritesheet: each cell is exactly 512x512.
    # No inter-cell gutter is used because Phaser's frameWidth/frameHeight
    # define the cell boundaries explicitly.
    strip = build_phaser_strip(frames)
    strip.save(output_dir / "farmer-animation-strip.png")

    columns = len(column_runs)
    rows = len(row_runs)
    pad, label_h = 12, 24
    preview = Image.new(
        "RGBA",
        (columns * (CANVAS + pad) + pad,
         rows * (CANVAS + label_h + pad) + pad),
        (232, 232, 232, 255),
    )
    draw = ImageDraw.Draw(preview)
    for index, frame in enumerate(frames):
        row, col = divmod(index, columns)
        x = pad + col * (CANVAS + pad)
        y = pad + row * (CANVAS + label_h + pad)
        preview.alpha_composite(frame, (x, y + label_h))
        draw.text((x, y + 4), f"Frame {index + 1}", fill=(20, 20, 20, 255))
    preview.convert("RGB").save(output_dir / "contact-sheet.jpg")

    report = {
        "source": str(args.input),
        "frame_count": len(frames),
        "detected_grid": {"rows": rows, "columns": columns},
        "source_frame_grid": ([args.frame_width, args.frame_height] if args.frame_width is not None else None),
        "source_grid_trailing_right_px": args.trailing_right if args.frame_width is not None else None,
        "canvas": [CANVAS, CANVAS],
        "phaser_spritesheet": {
            "file": "farmer-animation-strip.png",
            "frame_width": CANVAS,
            "frame_height": CANVAS,
            "frame_count": len(frames),
            "spacing": 0,
            "margin": 0,
        },
        "transparent_padding": PADDING,
        "shared_scale": scale,
        "frames": metadata,
    }
    (output_dir / "frames.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    print(f"Extracted {len(frames)} frames to {output_dir}")
    print(f"Phaser spritesheet: {output_dir / 'farmer-animation-strip.png'}")
    print(f"Detected grid: {rows} row(s) x {columns} column(s)")
    print(f"Shared scale: {scale:.8f}")
    print("Pass this exact --scale value to every other action sheet.")
    print("Review contact-sheet.jpg before integrating frames into the game.")


if __name__ == "__main__":
    main()
