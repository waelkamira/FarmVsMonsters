#!/usr/bin/env python3
"""Build review-only, connected-component farmer animation frame candidates.

The original and live runtime PNGs are never modified. The script writes
candidate Phaser strips, contact sheets, and a provenance report to a separate
output directory. It intentionally refuses any source whose component counts
or frame dimensions differ from the reviewed inputs.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw

FRAME_CONFIG_PATH = Path(__file__).resolve().parents[1] / "game/visuals/farmer-frame-config.json"
FARMER_FRAME_CONFIG = json.loads(FRAME_CONFIG_PATH.read_text(encoding="utf-8"))
CELL_WIDTH = FARMER_FRAME_CONFIG["actions"]["attack"]["frameWidth"]
ACTION_HEIGHT = FARMER_FRAME_CONFIG["actions"]["attack"]["frameHeight"]
JUMP_HEIGHT = FARMER_FRAME_CONFIG["actions"]["jump"]["frameHeight"]
PADDING = FARMER_FRAME_CONFIG["padding"]
ALPHA_THRESHOLD = 8
MIN_COMPONENT_AREA = 5000
JUMP_GROUND_BOTTOM = FARMER_FRAME_CONFIG["jumpGroundReferenceY"]

SOURCE_ROOT = Path("شخصيات/farmer")
SOURCES = {
    "attack_base": SOURCE_ROOT / "WhatsApp Image 2026-11-14 at 7.27.42 PM-Photoroom.png",
    "attack_followthrough": SOURCE_ROOT / "WhatsApp Image 2026-11-14 at 7.27.42 PM (6)-Photoroom.png",
    "hit": SOURCE_ROOT / "WhatsApp Image 2026-11-14 at 7.27.42 PM (1)-Photoroom.png",
    "death": SOURCE_ROOT / "WhatsApp Image 2026-11-14 at 7.27.42 PM (2)-Photoroom.png",
    "jump": SOURCE_ROOT / "jump-Photoroom.png",
    "collect": SOURCE_ROOT / "WhatsApp Image 2026-11-14 at 7.27.41 PM (3)-Photoroom.png",
}
EXPECTED_MAJOR_COMPONENTS = {
    "attack_base": 5,
    "attack_followthrough": 6,
    "hit": 6,
    "death": 6,
    "jump": 6,
    "collect": 6,
}
EXPECTED_SOURCE_SHA256 = {
    "attack_base": "b1d80b9b176c0a3c9f31c9f9a85726e80e09b2887f5f9957e61dc445b8a08cc8",
    "attack_followthrough": "c616d0d8600d1129ad85c2de5a0d28cbbe1fda561c8f51f1b999ae7cd9acdf8a",
    "hit": "a6647eb6f551925e3eb124c0b05d7692d6c6c717ef77c3c719aebfb3b634e558",
    "death": "9e34a0636dffe7fa156bd259df5a4e8cdf6353b97e36e9edf51125714ca9aa39",
    "jump": "cb782d549e1f08e24005a0922e1acac8c60965e3f7fc6db1101a043338159f36",
    "collect": "765f23dc9b38ac4188a1cbfc6d2ecd9f4b0cde34c45d4b0d02fa339d3acd7762",
}


def connected_components(image: Image.Image, alpha_threshold: int = ALPHA_THRESHOLD):
    """Return 8-connected alpha components with half-open source bounding boxes."""
    rgba = image.convert("RGBA")
    width, height = rgba.size
    alpha = rgba.getchannel("A").tobytes()
    seen = bytearray(width * height)

    for start in range(width * height):
        if seen[start] or alpha[start] <= alpha_threshold:
            continue
        seen[start] = 1
        queue = deque([start])
        pixels = []
        min_x = max_x = start % width
        min_y = max_y = start // width
        while queue:
            index = queue.popleft()
            pixels.append(index)
            x, y = index % width, index // width
            min_x, max_x = min(min_x, x), max(max_x, x)
            min_y, max_y = min(min_y, y), max(max_y, y)
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= height:
                    continue
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if nx < 0 or nx >= width or (dx == 0 and dy == 0):
                        continue
                    nxt = ny * width + nx
                    if not seen[nxt] and alpha[nxt] > alpha_threshold:
                        seen[nxt] = 1
                        queue.append(nxt)
        yield {
            "pixels": pixels,
            "bbox": (min_x, min_y, max_x + 1, max_y + 1),
            "area": len(pixels),
        }


def load_major_components(path: Path):
    if not path.is_file():
        raise FileNotFoundError(f"Farmer source image not found: {path}")
    with Image.open(path) as source:
        rgba = source.convert("RGBA")
        components = [
            component for component in connected_components(rgba)
            if component["area"] >= MIN_COMPONENT_AREA
        ]
    components.sort(key=lambda item: (item["bbox"][0], item["bbox"][1]))
    return rgba, components


def crop_component(image: Image.Image, component):
    """Crop exactly one connected component while preserving its source alpha."""
    x0, y0, x1, y1 = component["bbox"]
    width, height = image.size
    crop_width, crop_height = x1 - x0, y1 - y0
    source_alpha = image.getchannel("A").tobytes()
    alpha = bytearray(crop_width * crop_height)
    for index in component["pixels"]:
        x, y = index % width, index // width
        if x0 <= x < x1 and y0 <= y < y1:
            alpha[(y - y0) * crop_width + (x - x0)] = source_alpha[index]
    crop = image.crop((x0, y0, x1, y1))
    crop.putalpha(Image.frombytes("L", (crop_width, crop_height), bytes(alpha)))
    return crop


def source_sha256(path: Path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def make_frame(crop: Image.Image, cell_width: int, cell_height: int, source_bbox, preserve_jump_height=False):
    if crop.width > cell_width - 2 * PADDING:
        raise ValueError(f"Pose width {crop.width}px exceeds safe cell width.")
    if crop.height > cell_height - 2 * PADDING:
        raise ValueError(f"Pose height {crop.height}px exceeds safe cell height.")
    frame = Image.new("RGBA", (cell_width, cell_height), (0, 0, 0, 0))
    x = (cell_width - crop.width) // 2
    if preserve_jump_height:
        source_bottom = source_bbox[3]
        vertical_lift = JUMP_GROUND_BOTTOM - source_bottom
        y = cell_height - PADDING - crop.height - vertical_lift
    else:
        y = cell_height - PADDING - crop.height
    if x < PADDING or x + crop.width > cell_width - PADDING:
        raise ValueError("Pose violates horizontal safety padding.")
    if y < PADDING or y + crop.height > cell_height - PADDING:
        raise ValueError("Pose violates vertical safety padding.")
    frame.alpha_composite(crop, (x, y))
    return frame, (x, y, x + crop.width, y + crop.height)


def build_strip(frames, width, height):
    strip = Image.new("RGBA", (len(frames) * width, height), (0, 0, 0, 0))
    for index, frame in enumerate(frames):
        strip.alpha_composite(frame, (index * width, 0))
    return strip


def write_action(output_root: Path, name: str, selected, action_config,
                 preserve_jump_height=False):
    cell_width = action_config["frameWidth"]
    cell_height = action_config["frameHeight"]
    expected_frames = action_config["frames"]
    if len(selected) != expected_frames:
        raise ValueError(
            f"{name} frame selection changed: expected {expected_frames}, found {len(selected)}"
        )
    frames = []
    frame_records = []
    for order, (source_key, source_path, image, component_index, component) in enumerate(selected, 1):
        crop = crop_component(image, component)
        frame, canvas_bbox = make_frame(
            crop, cell_width, cell_height, component["bbox"],
            preserve_jump_height=preserve_jump_height,
        )
        frames.append(frame)
        frame_records.append({
            "frame": order,
            "source_key": source_key,
            "source": str(source_path),
            "source_sha256": source_sha256(source_path),
            "source_component_index": component_index + 1,
            "source_bbox": list(component["bbox"]),
            "source_area": component["area"],
            "output_canvas_bbox": list(canvas_bbox),
            "source_foot_y": component["bbox"][3],
            "output_foot_y": canvas_bbox[3],
            "jump_ground_reference_y": (
                JUMP_GROUND_BOTTOM if preserve_jump_height else None
            ),
        })

    if not frames:
        raise ValueError(f"No frames were selected for {name}.")
    strip = build_strip(frames, cell_width, cell_height)
    action_dir = output_root / name
    action_dir.mkdir(parents=True, exist_ok=True)
    strip_path = action_dir / f"farmer-{name}-candidate.png"
    strip.save(strip_path)

    pad, label_height = 12, 24
    preview = Image.new(
        "RGBA",
        (3 * (cell_width + pad) + pad,
         ((len(frames) + 2) // 3) * (cell_height + label_height + pad) + pad),
        (232, 232, 232, 255),
    )
    draw = ImageDraw.Draw(preview)
    for index, frame in enumerate(frames):
        row, column = divmod(index, 3)
        x = pad + column * (cell_width + pad)
        y = pad + row * (cell_height + label_height + pad)
        preview.alpha_composite(frame, (x, y + label_height))
        draw.text((x, y + 4), f"{name} frame {index + 1}", fill=(20, 20, 20, 255))
    contact_path = action_dir / "contact-sheet.jpg"
    preview.convert("RGB").save(contact_path, quality=94)

    return {
        "action": name,
        "frame_count": len(frames),
        "cell": [cell_width, cell_height],
        "strip": str(strip_path),
        "contact_sheet": str(contact_path),
        "frames": frame_records,
    }


def build_candidates(output_dir: Path):
    output_dir.mkdir(parents=True, exist_ok=True)
    loaded = {}
    component_counts = {}
    for key, path in SOURCES.items():
        actual_sha256 = source_sha256(path)
        expected_sha256 = EXPECTED_SOURCE_SHA256[key]
        if actual_sha256 != expected_sha256:
            raise ValueError(
                f"{key} source artwork changed: expected SHA-256 {expected_sha256}, "
                f"found {actual_sha256}. Review the new artwork before extraction."
            )
        image, components = load_major_components(path)
        loaded[key] = (path, image, components)
        component_counts[key] = len(components)
        expected = EXPECTED_MAJOR_COMPONENTS[key]
        if len(components) != expected:
            raise ValueError(
                f"{key} source changed: expected {expected} major components, "
                f"found {len(components)}. Refusing to guess frame boundaries."
            )

    def choose(key, indices):
        path, image, components = loaded[key]
        return [(key, path, image, index, components[index]) for index in indices]

    actions = {}
    # The original runtime attack sheet contains one merged two-pose component.
    # Use its four clean outer poses and two clean middle follow-through poses
    # from the alternate original attack sheet; no pixels are shared between frames.
    attack = (
        choose("attack_base", [0, 1, 2])
        + choose("attack_followthrough", [3, 4])
        + choose("attack_base", [4])
    )
    actions["attack"] = write_action(output_dir, "attack", attack, FARMER_FRAME_CONFIG["actions"]["attack"])
    actions["hit"] = write_action(
        output_dir, "hit", choose("hit", list(range(6))), FARMER_FRAME_CONFIG["actions"]["hit"]
    )
    actions["death"] = write_action(
        output_dir, "death", choose("death", list(range(6))), FARMER_FRAME_CONFIG["actions"]["death"]
    )
    # The first jump source pose is the standing setup pose, not a jump frame.
    actions["jump"] = write_action(
        output_dir, "jump", choose("jump", list(range(1, 6))),
        FARMER_FRAME_CONFIG["actions"]["jump"], preserve_jump_height=True,
    )
    actions["collect"] = write_action(
        output_dir, "collect", choose("collect", list(range(6))), FARMER_FRAME_CONFIG["actions"]["collect"]
    )

    report = {
        "purpose": "Review-only candidate extraction. No source or runtime assets are modified.",
        "cell_width": CELL_WIDTH,
        "action_height": ACTION_HEIGHT,
        "jump_height": JUMP_HEIGHT,
        "source_pixel_scale": 1.0,
        "padding_px": PADDING,
        "major_source_component_counts": component_counts,
        "actions": actions,
        "safety": [
            "All output frames are built from isolated alpha components.",
            "The merged two-pose component in the original runtime attack sheet is excluded.",
            "Jump setup pose is excluded; five airborne/landing poses are retained.",
            "Original source PNGs and live runtime assets are never overwritten.",
            "Do not register or assign the farmer until every contact sheet is approved.",
        ],
    }
    (output_dir / "candidate-report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (output_dir / "README.md").write_text(
        "# Farmer frame candidates\n\n"
        "Review-only output generated from the preserved original artwork. "
        "These files are not wired into the runtime or Studio registry.\n\n"
        "The attack candidate combines isolated poses from two existing attack "
        "art exports because the current runtime source merges adjacent poses. "
        "Inspect frame order and scale before approving any replacement.\n",
        encoding="utf-8",
    )
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=Path("/tmp/farmer-frame-candidates"))
    args = parser.parse_args()
    report = build_candidates(args.output_dir)
    print(json.dumps({
        "output_dir": str(args.output_dir),
        "actions": {
            name: action["frame_count"]
            for name, action in report["actions"].items()
        },
        "source_component_counts": report["major_source_component_counts"],
    }, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
