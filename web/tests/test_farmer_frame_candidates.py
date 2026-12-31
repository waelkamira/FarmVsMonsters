from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "web" / "scripts" / "build-farmer-frame-candidates.py"
SPEC = importlib.util.spec_from_file_location("farmer_frame_candidates", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class FarmerFrameCandidateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.output_dir = Path(cls.temp_dir.name) / "candidate-output"
        cls.report = MODULE.build_candidates(cls.output_dir)

    @classmethod
    def tearDownClass(cls):
        cls.temp_dir.cleanup()

    def test_candidate_actions_have_expected_frame_counts_and_dimensions(self):
        expected = {
            action: (
                config["frames"],
                config["frameWidth"],
                config["frameHeight"],
            )
            for action, config in MODULE.FARMER_FRAME_CONFIG["actions"].items()
        }
        for action, (count, frame_width, frame_height) in expected.items():
            with self.subTest(action=action):
                record = self.report["actions"][action]
                self.assertEqual(record["frame_count"], count)
                with Image.open(record["strip"]) as strip:
                    self.assertEqual(strip.size, (count * frame_width, frame_height))

    def test_every_candidate_pose_is_nonempty_and_respects_frame_padding(self):
        for action, record in self.report["actions"].items():
            frame_width, frame_height = record["cell"]
            with Image.open(record["strip"]) as strip:
                alpha = strip.convert("RGBA").getchannel("A")
                for index in range(record["frame_count"]):
                    with self.subTest(action=action, frame=index + 1):
                        frame_alpha = alpha.crop((
                            index * frame_width, 0,
                            (index + 1) * frame_width, frame_height,
                        ))
                        bbox = frame_alpha.getbbox()
                        self.assertIsNotNone(bbox, "candidate frame must not be empty")
                        left, top, right, bottom = bbox
                        self.assertGreaterEqual(left, MODULE.PADDING)
                        self.assertGreaterEqual(top, MODULE.PADDING)
                        self.assertLessEqual(right, frame_width - MODULE.PADDING)
                        self.assertLessEqual(bottom, frame_height - MODULE.PADDING)

    def test_non_jump_actions_share_one_foot_baseline(self):
        expected_baseline = MODULE.ACTION_HEIGHT - MODULE.PADDING
        for action in ("attack", "hit", "death", "collect"):
            with self.subTest(action=action):
                for frame in self.report["actions"][action]["frames"]:
                    self.assertEqual(
                        frame["output_canvas_bbox"][3],
                        expected_baseline,
                    )

    def test_attack_avoids_the_merged_runtime_source_component(self):
        frames = self.report["actions"]["attack"]["frames"]
        self.assertEqual(
            [frame["source_key"] for frame in frames],
            [
                "attack_base", "attack_base", "attack_base",
                "attack_followthrough", "attack_followthrough",
                "attack_base",
            ],
        )
        self.assertEqual(
            [frame["source_component_index"] for frame in frames],
            [1, 2, 3, 4, 5, 5],
        )
        self.assertNotIn(
            4,
            [frame["source_component_index"] for frame in frames[:3]],
        )

    def test_jump_keeps_five_motion_frames_after_the_standing_setup_pose(self):
        frames = self.report["actions"]["jump"]["frames"]
        self.assertEqual(len(frames), MODULE.FARMER_FRAME_CONFIG["actions"]["jump"]["frames"])
        self.assertEqual(
            [frame["source_component_index"] for frame in frames],
            [2, 3, 4, 5, 6],
        )
        bottoms = [frame["output_canvas_bbox"][3] for frame in frames]
        self.assertGreater(max(bottoms), min(bottoms))

    def test_collect_review_contains_six_isolated_main_poses(self):
        record = self.report["actions"]["collect"]
        self.assertEqual(record["frame_count"], MODULE.FARMER_FRAME_CONFIG["actions"]["collect"]["frames"])
        self.assertTrue(Path(record["contact_sheet"]).is_file())

    def test_reviewed_original_source_hashes_are_unchanged(self):
        for key, path in MODULE.SOURCES.items():
            with self.subTest(source=key):
                self.assertEqual(
                    MODULE.source_sha256(path),
                    MODULE.EXPECTED_SOURCE_SHA256[key],
                )


if __name__ == "__main__":
    unittest.main()
