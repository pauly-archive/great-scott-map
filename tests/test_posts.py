import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from rss_sync import make_preview
from post_pages import render

class PostTests(unittest.TestCase):
    def test_preview_is_bounded(self):
        raw="<html><script>secret code</script><p>"+" ".join("word"+str(i) for i in range(80))+"</p><iframe>advertisement</iframe></html>"
        preview=make_preview(raw)
        self.assertLessEqual(len(preview.split()),12)
        self.assertLessEqual(len(preview),131)
        self.assertNotIn("secret",preview)
        self.assertNotIn("advertisement",preview)
    def test_short_not_copied(self):
        self.assertEqual(make_preview("짧은 글"),"")
    def test_safe_html(self):
        post={"title":"<img src=x onerror=alert(1)>","preview":"<script>bad</script>","url":"https://m.blog.naver.com/zazenna0113/123","kind":"맛집"}
        page=render(post,[])
        self.assertNotIn("<script>bad</script>",page)
        self.assertIn("&lt;script&gt;",page)
        self.assertIn("원본 글 보기",page)

if __name__=="__main__":
    unittest.main()
