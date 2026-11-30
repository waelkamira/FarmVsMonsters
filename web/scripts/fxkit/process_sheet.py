#!/usr/bin/env python3
"""Sheet -> atlas + units.json for Phaser.
usage: python process_sheet.py sheet_001.json out_dir [--scale 1.0]
Needs: pip install -r requirements.txt
"""
import json, math, re, argparse
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

WHITE = 236
MIN_UNIT = 5000
MIN_EXTRA = 100

def slug(s):
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")

def background_mask(rgb, hole_min=600):
    cand = rgb.min(2) >= WHITE
    lab, _ = ndi.label(cand)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(edge))
    inner = cand & ~outside
    il, k = ndi.label(inner)
    if k:
        for i, size in enumerate(ndi.sum(inner, il, range(1, k + 1)), 1):
            if size > hole_min:
                outside |= il == i
    return outside

def cutout(rgb, mask):
    core = ndi.binary_erosion(mask, iterations=1)
    idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
    filled = rgb[idx[0], idx[1]]
    alpha = ndi.gaussian_filter(mask.astype(np.float32), 0.7)
    alpha[mask & (alpha < 0.9)] = np.maximum(alpha[mask & (alpha < 0.9)], 0.9)
    out = np.dstack([np.where(core[..., None], rgb, filled), (alpha * 255).astype(np.uint8)]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")

def bbox_dist(a, b):
    dx = max(a[0] - b[2], b[0] - a[2], 0)
    dy = max(a[1] - b[3], b[1] - a[3], 0)
    return math.hypot(dx, dy)

def run(manifest_path, out_dir, scale=1.0):
    man = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    rgb = np.array(Image.open(man["sheet"]).convert("RGB"))
    fg = ~background_mask(rgb, man.get("hole_min", 600))
    opened = ndi.binary_opening(fg, iterations=1)
    fg = opened | (fg & ~opened & ndi.binary_dilation(opened, iterations=2))
    lab, n = ndi.label(ndi.binary_dilation(fg, iterations=3))
    comps = []
    for i in range(1, n + 1):
        mask = (lab == i) & fg
        area = int(mask.sum())
        if area < MIN_EXTRA:
            continue
        ys, xs = np.where(mask)
        comps.append(dict(mask=mask, area=area, bbox=(xs.min(), ys.min(), xs.max(), ys.max()), cy=ys.mean(), cx=xs.mean()))
    bodies = [c for c in comps if c["area"] >= MIN_UNIT]
    extras = [c for c in comps if c["area"] < MIN_UNIT]
    units_meta = man["units"]
    assert len(bodies) == len(units_meta), f"found {len(bodies)} bodies, manifest has {len(units_meta)}"
    rows = man.get("rows", 1)
    per = len(bodies) // rows
    bodies.sort(key=lambda c: c["cy"])
    ordered = []
    for row in range(rows):
        ordered += sorted(bodies[row * per:(row + 1) * per], key=lambda c: c["cx"])
    for body in ordered:
        body["extras"] = []
    for extra in extras:
        min(ordered, key=lambda body: bbox_dist(extra["bbox"], body["bbox"]))["extras"].append(extra)
    for cut in man.get("cuts", []):
        body = ordered[cut["unit"]]
        mask = body["mask"]
        selected = np.zeros_like(mask)
        y0, y1 = cut["y_range"]
        selected[y0:y1, cut["x_from"]:] = True
        piece = mask & selected
        body["mask"] = mask & ~selected
        ys, xs = np.where(piece)
        body["extras"].append(dict(mask=piece, area=int(piece.sum()), bbox=(xs.min(), ys.min(), xs.max(), ys.max()), cx=xs.mean(), cy=ys.mean(), name=cut["name"], forced_role=cut["role"]))
    sprites = []
    units = {}
    prefix = man.get("prefix", "u")
    for k, (body, meta) in enumerate(zip(ordered, units_meta), 1):
        uid = f"{prefix}_{k:02d}"
        fname = f"{uid}_{slug(meta['name'])}"
        mask = body["mask"]
        ys, xs = np.where(mask)
        x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max()
        img = cutout(rgb, mask).crop((x0, y0, x1 + 1, y1 + 1))
        low = ys > y1 - 0.08 * (y1 - y0)
        foot_x = float(np.median(xs[low])) - x0
        w, h = img.size
        extras_sorted = sorted(body["extras"], key=lambda e: -e["area"])
        melee = meta["role"] == "melee"
        pframes = []
        for j, extra in enumerate(extras_sorted):
            ex0, ey0, ex1, ey1 = extra["bbox"]
            eimg = cutout(rgb, extra["mask"]).crop((ex0, ey0, ex1 + 1, ey1 + 1))
            en = f"{uid}_{'proj' if (j == 0 and not melee) else 'fx'}_{j}"
            sprites.append((en, eimg))
            pframes.append(dict(frame=en, w=eimg.width, h=eimg.height, cx=float(extra["cx"] - x0), cy=float(extra["cy"] - y0)))
        override = next((o for o in man.get("muzzle_override", []) if o["unit"] == k - 1), None)
        if override:
            i = int(((xs - override["x"]) ** 2 + (ys - override["y"]) ** 2).argmin())
        elif pframes and not melee:
            px, py = pframes[0]["cx"] + x0, pframes[0]["cy"] + y0
            i = int(((xs - px) ** 2 + (ys - py) ** 2).argmin())
        else:
            top = ys < y0 + 0.65 * (y1 - y0)
            candidates = np.where(top)[0]
            i = int(candidates[xs[candidates].argmax()])
        muzzle = dict(x=float(xs[i] - x0), y=float(ys[i] - y0))
        sprites.append((fname, img))
        units[uid] = dict(id=uid, name=meta["name"], frame=fname, size=meta["size"], role=meta["role"], move=meta["move"], attack=meta["attack"], flags=meta.get("flags", []), facing=man.get("facing", "right"), width=w, height=h, pivot=dict(x=round(foot_x / w, 4), y=1.0), muzzle=muzzle, projectile=(pframes[0] if (pframes and not melee) else None), fx=(pframes if melee else pframes[1:]))
    if scale != 1.0:
        sprites = [(name, img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.Resampling.LANCZOS)) for name, img in sprites]
        for unit in units.values():
            for key in ("width", "height"):
                unit[key] = round(unit[key] * scale)
            unit["muzzle"] = {key: value * scale for key, value in unit["muzzle"].items()}
            for part in ([unit["projectile"]] if unit["projectile"] else []) + unit["fx"]:
                for key in ("w", "h", "cx", "cy"):
                    part[key] *= scale
    sprites.sort(key=lambda item: -item[1].height)
    atlas_width = 1024
    x = y = row_height = 2
    placement = {}
    for name, img in sprites:
        if x + img.width + 2 > atlas_width:
            x, y, row_height = 2, y + row_height + 2, 0
        placement[name] = (x, y)
        x += img.width + 2
        row_height = max(row_height, img.height)
    atlas_height = 1 << math.ceil(math.log2(max(64, y + row_height + 2)))
    atlas = Image.new("RGBA", (atlas_width, atlas_height), (0, 0, 0, 0))
    frames = {}
    for name, img in sprites:
        px, py = placement[name]
        atlas.alpha_composite(img, (px, py))
        frames[name] = {"frame":{"x":px,"y":py,"w":img.width,"h":img.height},"rotated":False,"trimmed":False,"spriteSourceSize":{"x":0,"y":0,"w":img.width,"h":img.height},"sourceSize":{"w":img.width,"h":img.height}}
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    atlas.save(out / "atlas.webp", "WEBP", quality=92, method=6, exact=True)
    atlas.save(out / "atlas.png", optimize=True)
    (out / "atlas.json").write_text(json.dumps({"frames":frames,"meta":{"image":"atlas.webp","size":{"w":atlas_width,"h":atlas_height},"scale":"1"}}, indent=1))
    (out / "units.json").write_text(json.dumps({"atlas":"atlas","scale":scale,"units":units}, indent=1, ensure_ascii=False))
    print(f"{len(units)} units, {len(sprites)} sprites -> atlas {atlas_width}x{atlas_height}")
    return atlas, units

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("manifest")
    parser.add_argument("out")
    parser.add_argument("--scale", type=float, default=1.0)
    args = parser.parse_args()
    run(args.manifest, args.out, args.scale)
