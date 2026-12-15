"""Offline tests. No tokens, network access, real footage or checkpoints required."""

import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import astra
import lipread
import media
import reader
from assets import digest

SNAPSHOT = "gpt-6.3-astra-2026-12-11"
ANSWER = {"words": [{"start": 2, "end": 10, "text": "[unclear]"}], "note": "Soft focus."}


def response():
    return {
        "model": SNAPSHOT,
        "status": "completed",
        "output": [
            {"type": "video_read_call", "call_id": "read_1", "status": "completed"},
            {
                "type": "video_read_call_output",
                "call_id": "read_1",
                "status": "completed",
                "output": {"frames": [{"timestamp_seconds": i / 25} for i in range(25)]},
            },
            {"type": "message", "content": [{"type": "output_text", "text": json.dumps(ANSWER)}]},
        ],
    }


def movie(path, seconds=1):
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=352x176:rate=25",
            "-f",
            "lavfi",
            "-i",
            "sine=f=500",
            "-t",
            str(seconds),
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-metadata",
            "title=private title",
            str(path),
        ],
        check=True,
    )


class Gate(unittest.TestCase):
    def test_numeric_family_and_snapshot(self):
        for item in [astra.MODEL, SNAPSHOT, "gpt-6.10-astra", "gpt-7.0-astra"]:
            self.assertEqual(astra.require_model(item), item)
        for item in [
            "gpt-6.2-astra",
            "gpt-5.99-astra",
            "astra",
            "gpt-6.3",
            "gpt-7.0-sol",
            "gpt-6.3-astra-latest",
            "gpt-6.3-astra-2026-13-01",
            "gpt-6.03-astra",
            None,
        ]:
            with self.subTest(model=item), self.assertRaises(ValueError):
                astra.require_model(item)
        with self.assertRaises(ValueError):
            astra.require_model(astra.MODEL, "gpt-6.10-astra")

    def test_declines_missing_or_sparse_frames(self):
        for value in [None, "diagnostic", {"audio": {}}, {"frames": [{"timestamp_seconds": 0.32}]}]:
            data = response()
            data["output"][1]["output"] = value
            with self.assertRaises(ValueError):
                astra.parse_response(data, astra.MODEL, 25)
        data = response()
        data["output"][1]["call_id"] = "another"
        with self.assertRaises(ValueError):
            astra.parse_response(data, astra.MODEL, 25)

    def test_crop_bounds_and_empty_result(self):
        for a, b, text in [
            (-1, 5, "no"),
            (0, 26, "word"),
            (0, 0, "zero"),
            (0, 6, "a phrase"),
            (1.5, 3, "bad"),
            (True, 3, "bad"),
        ]:
            with self.assertRaises(ValueError):
                astra.validate_reading(
                    {"words": [{"start": a, "end": b, "text": text}], "note": "test"}, 25
                )
        with self.assertRaises(ValueError):
            astra.validate_reading({"words": ANSWER["words"] * 2, "note": "test"}, 25)
        self.assertFalse(astra.validate_reading({"words": [], "note": "Obscured."}, 25)["words"])


class Hosted(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        root = Path(cls.temp.name)
        cls.original = root / "private.mp4"
        movie(cls.original)
        media.convert(cls.original, root)
        cls.crop = root / "source.mp4"
        cls.meta = {"crop_sha256": digest(cls.crop), "count": 25}

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        self.requests = []
        self.check = astra.MODEL
        self.reply = response()
        self.deleted = True

    def mock(self, req):
        self.requests.append(req.method + " " + req.url.path)
        self.assertEqual(req.url.host, "api.openai.com")
        if req.method == "GET":
            return httpx.Response(200, json={"id": self.check})
        if req.method == "DELETE":
            return httpx.Response(200, json={"deleted": self.deleted})
        if req.url.path == "/v1/files":
            self.assertIn(b'filename="mouth.mp4"', req.content)
            self.assertIn(self.crop.read_bytes(), req.content)
            self.assertNotIn(b"private title", req.content)
            return httpx.Response(200, json={"id": "file-test"})
        body = json.loads(req.content)
        self.assertEqual(body["model"], astra.MODEL)
        self.assertFalse(body["store"])
        self.assertEqual(body["tools"], [{"type": "video_read", "execution": "server"}])
        self.assertEqual(body["input"][0]["content"][0]["file_id"], "file-test")
        return httpx.Response(200, json=self.reply)

    def run_request(self, **kwargs):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-only"}):
            return astra.request(
                self.crop,
                self.meta,
                astra.MODEL,
                allow_upload=kwargs.get("allow", True),
                transport=httpx.MockTransport(self.mock),
            )

    def test_rejects_audio_and_changed_crop(self):
        with self.assertRaises(ValueError):
            astra.verify_crop(self.original, dict(self.meta, crop_sha256=digest(self.original)))
        with self.assertRaises(ValueError):
            astra.verify_crop(self.crop, dict(self.meta, crop_sha256="changed"))

    def test_preflight_before_upload(self):
        with self.assertRaises(ValueError):
            self.run_request(allow=False)
        self.assertFalse(self.requests)
        self.check = "gpt-6.2-astra"
        with self.assertRaises(ValueError):
            self.run_request()
        self.assertEqual(self.requests, ["GET /v1/models/" + astra.MODEL])

    def test_actual_model_and_delete(self):
        result = self.run_request()
        self.assertEqual(result["model"], SNAPSHOT)
        self.assertEqual(result["words"], ANSWER["words"])
        self.assertEqual(len(result["frames_seen"]), 25)
        self.assertEqual(self.requests[-1], "DELETE /v1/files/file-test")

    def test_unexpected_model_and_delete_warning(self):
        self.reply["model"] = "gpt-6.2-astra"
        self.deleted = False
        with contextlib.redirect_stderr(io.StringIO()) as err, self.assertRaises(ValueError):
            self.run_request()
        self.assertEqual(self.requests[-1], "DELETE /v1/files/file-test")
        self.assertIn("file-test", err.getvalue())

    def test_incomplete_results_deleted(self):
        self.reply["status"] = "incomplete"
        with self.assertRaises(ValueError):
            self.run_request()
        self.assertEqual(self.requests[-1], "DELETE /v1/files/file-test")


class Workflow(unittest.TestCase):
    def test_control_counts_passes_not_pooled_words(self):
        with tempfile.TemporaryDirectory() as tmp:
            a = Path(tmp)
            b = a / "second"
            b.mkdir()
            for folder in [a, b]:
                np.save(folder / "gray.npy", np.zeros((1, 88, 88), np.uint8))

            def word(i):
                return [{"text": "One", "frame": i}]

            with patch.object(
                reader,
                "predict",
                side_effect=[(word(9), [word(5), word(13)]), (word(9), [word(4), word(9)])],
            ):
                out = reader.control(a, b)
            self.assertEqual(out["pooled"][0][0]["matches"], 3)
            self.assertFalse(out["pooled"][0][0]["repeat"])

    def test_full_speed_gap_and_native_export(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            base = Path(tmp)
            clip = base / "example.mp4"
            movie(clip, 2)
            run = base / "run"
            lipread.prepare(SimpleNamespace(run=run, clip=clip, url=None, posted=None))
            meta = lipread.source(run)
            self.assertTrue(meta["source_audio"])
            self.assertEqual(len(media.streams(run / "source.mp4")), 1)
            self.assertEqual(meta["count"], 50)
            # Bypass only the face detector for this synthetic test pattern.
            points = np.repeat(reader.REFERENCE[None], 25, axis=0)
            with patch.object(reader, "track", return_value=(points, np.ones(25, dtype=bool))):
                params = SimpleNamespace(run=run, first=25, end=50, at=None, anchor=[], radius=0.24)
                lipread.track(params)
                with self.assertRaises(ValueError):
                    lipread.track(params)
            with self.assertRaises(ValueError):
                lipread.report(run)
            inp = base / "result.json"
            lipread.save(inp, dict(ANSWER, note="</script><script>danger()</script>"))
            native = SimpleNamespace(
                run=run,
                command="native",
                first=25,
                model=astra.MODEL,
                result=inp,
                verified_session_video=True,
            )
            lipread.analyze(native)
            with self.assertRaises(ValueError):
                lipread.analyze(native)
            with self.assertRaises(ValueError):
                lipread.report(run, gaps=[(20, 35, "overlap")])
            lipread.export(SimpleNamespace(run=run, control_only=False, gap=[(0, 25, "Side view")]))
            out = run / "review"
            data = lipread.read(out / "readings.json")
            self.assertEqual(data["regions"][0]["reason"], "Side view")
            self.assertEqual(data["words"][0]["start"], 27)
            self.assertIn("00:00:01,080 --> 00:00:01,400", (out / "unverified.srt").read_text())
            self.assertNotIn("<script>danger()", (out / "index.html").read_text())
            vid = media.streams(out / "review.mp4")
            self.assertEqual(len(vid), 1)
            self.assertEqual((vid[0]["nb_frames"], vid[0]["avg_frame_rate"]), ("50", "25/1"))
            self.assertEqual((vid[0]["width"], vid[0]["height"]), (1920, 1080))


if __name__ == "__main__":
    unittest.main()
