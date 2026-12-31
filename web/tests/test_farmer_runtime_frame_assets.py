from __future__ import annotations

import json
import unittest
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
ASSET_ROOT = ROOT / "web/public/assets/characters/farmer"
MANIFEST_PATH = ROOT / "web/public/assets/asset-manifest.json"
AUDIT_PATH = ROOT / "web/public/assets/asset-audit.json"
FRAME_CONFIG_PATH = ROOT / "web/game/visuals/farmer-frame-config.json"
FARMER_FRAME_CONFIG = json.loads(FRAME_CONFIG_PATH.read_text(encoding="utf-8"))
EXPECTED = {
    "farmer-" + action: (
        config["frames"],
        config["frameWidth"],
        config["frameHeight"],
    )
    for action, config in FARMER_FRAME_CONFIG["actions"].items()
}
PADDING = FARMER_FRAME_CONFIG["padding"]


def flatten_manifest_assets(manifest):
    return [
        asset
        for group in manifest.get("groups", {}).values()
        for asset in group
    ]


class FarmerRuntimeFrameAssetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        cls.audit = json.loads(AUDIT_PATH.read_text(encoding="utf-8"))
        cls.assets = {
            asset["key"]: asset for asset in flatten_manifest_assets(cls.manifest)
        }
        cls.audit_assets = {
            asset["key"]: asset for asset in cls.audit.get("spritesheets", [])
        }

    def test_runtime_sheet_dimensions_and_manifest_frame_counts(self):
        for key, (count, frame_width, frame_height) in EXPECTED.items():
            with self.subTest(asset=key):
                path = ASSET_ROOT / f"{key}.png"
                self.assertTrue(path.is_file(), f"Missing runtime asset: {path}")
                with Image.open(path) as image:
                    self.assertEqual(image.size, (count * frame_width, frame_height))
                manifest_asset = self.assets[key]
                self.assertEqual(manifest_asset["type"], "spritesheet")
                self.assertEqual(
                    manifest_asset["frameConfig"],
                    {
                        "frameWidth": frame_width,
                        "frameHeight": frame_height,
                    },
                )
                audit_asset = self.audit_assets[key]
                self.assertEqual(audit_asset["frameConfig"]["frameWidth"], frame_width)
                self.assertEqual(audit_asset["frameConfig"]["frameHeight"], frame_height)

    def test_each_runtime_frame_is_nonempty_and_has_safe_alpha_margins(self):
        for key, (count, frame_width, frame_height) in EXPECTED.items():
            with self.subTest(asset=key):
                with Image.open(ASSET_ROOT / f"{key}.png") as source:
                    rgba = source.convert("RGBA")
                    alpha = rgba.getchannel("A")
                    for frame_index in range(count):
                        frame_alpha = alpha.crop((
                            frame_index * frame_width,
                            0,
                            (frame_index + 1) * frame_width,
                            frame_height,
                        ))
                        bbox = frame_alpha.getbbox()
                        self.assertIsNotNone(bbox, f"{key} frame {frame_index + 1} is empty")
                        left, top, right, bottom = bbox
                        self.assertGreaterEqual(left, PADDING)
                        self.assertGreaterEqual(top, PADDING)
                        self.assertLessEqual(right, frame_width - PADDING)
                        self.assertLessEqual(bottom, frame_height - PADDING)

    def test_non_jump_actions_share_the_same_foot_baseline(self):
        expected_bottom = FARMER_FRAME_CONFIG["actions"]["hit"]["frameHeight"] - PADDING
        for key in ("farmer-attack", "farmer-hit", "farmer-death", "farmer-collect"):
            with self.subTest(asset=key):
                count, frame_width, frame_height = EXPECTED[key]
                with Image.open(ASSET_ROOT / f"{key}.png") as source:
                    alpha = source.convert("RGBA").getchannel("A")
                    for frame_index in range(count):
                        bbox = alpha.crop((
                            frame_index * frame_width, 0,
                            (frame_index + 1) * frame_width, frame_height,
                        )).getbbox()
                        self.assertEqual(bbox[3], expected_bottom)

    def test_jump_preserves_vertical_motion_instead_of_flattening_to_the_ground(self):
        count, frame_width, frame_height = EXPECTED["farmer-jump"]
        with Image.open(ASSET_ROOT / "farmer-jump.png") as source:
            alpha = source.convert("RGBA").getchannel("A")
            bottoms = []
            for frame_index in range(count):
                bbox = alpha.crop((
                    frame_index * frame_width, 0,
                    (frame_index + 1) * frame_width, frame_height,
                )).getbbox()
                self.assertIsNotNone(bbox)
                bottoms.append(bbox[3])
        self.assertGreater(max(bottoms), min(bottoms))

    def test_original_farmer_artwork_is_preserved(self):
        source_paths = [
            "WhatsApp Image 2026-11-14 at 7.27.42 PM-Photoroom.png",
            "WhatsApp Image 2026-11-14 at 7.27.42 PM (6)-Photoroom.png",
            "WhatsApp Image 2026-11-14 at 7.27.42 PM (1)-Photoroom.png",
            "WhatsApp Image 2026-11-14 at 7.27.42 PM (2)-Photoroom.png",
            "jump-Photoroom.png",
            "WhatsApp Image 2026-11-14 at 7.27.41 PM (3)-Photoroom.png",
        ]
        for source in source_paths:
            self.assertTrue((ROOT / "شخصيات/farmer" / source).is_file(), source)


if __name__ == "__main__":
    unittest.main()
