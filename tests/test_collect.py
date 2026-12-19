import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from collect import candidates, infer_kind, post_identity
from validate_places import validate

class TestCollect(unittest.TestCase):
    def test_source(self):
        self.assertEqual(post_identity("https://m.blog.naver.com/zazenna0113/123"), "zazenna0113/123")
        self.assertEqual(post_identity("https://blog.naver.com/PostView.naver?blogId=zazenna0113&logNo=123"), "zazenna0113/123")
        self.assertIsNone(post_identity("https://m.blog.naver.com/other/123"))
        self.assertIsNone(post_identity("https://m.blog.naver.com.evil.example/zazenna0113/123"))
    def test_candidates(self):
        rows = [
            {"link": "https://blog.naver.com/zazenna0113/123", "title":"<b>영화</b> 후기", "postdate":"20260101"},
            {"link": "https://m.blog.naver.com/zazenna0113/123", "title":"영화 후기", "postdate":"20260101"},
            {"link": "https://blog.naver.com/another/123", "title":"맛집"},
        ]
        result = candidates(rows)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["suggested_kind"], "영화")
        self.assertEqual(result[0]["status"], "needs_review")
        self.assertNotIn("lat", result[0])
    def test_classify(self):
        self.assertEqual(infer_kind("카페"), "카페")
        self.assertEqual(infer_kind("일상"), "기타")
    def test_validate(self):
        self.assertEqual(validate({"places":[]}), 0)
        with self.assertRaises(AssertionError):
            validate({"places":[{"name":"test","region":"서울","address":"test","kind":"영화","url":"https://example.org/","lat":37,"lng":127}]})

if __name__ == "__main__":
    unittest.main()
