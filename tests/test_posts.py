import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from rss_sync import make_preview, extract_facts
from post_pages import render

class PostTests(unittest.TestCase):
    def test_preview_is_bounded(self):
        raw="<html><script>secret code</script><p>"+" ".join("word"+str(i) for i in range(80))+"</p><iframe>advertisement</iframe></html>"
        preview=make_preview(raw)
        self.assertLessEqual(len(preview.split()),12)
        self.assertLessEqual(len(preview),131)
        self.assertNotIn("secret",preview)
        self.assertNotIn("advertisement",preview)
    def test_preview_no_ellipsis(self):
        raw="첫 문장입니다. " + " ".join("단어"+str(i) for i in range(80))
        self.assertEqual(make_preview(raw),"첫 문장입니다.")
    def test_factual_fields(self):
        raw="<p>★★★☆☆ 스포일러 주의 12,000원 3500원 12,000원</p><script>98765원</script>"
        facts=extract_facts(raw)
        self.assertEqual(facts,{"rating":3,"spoiler":True,"amounts_krw":[12000,3500]})
        self.assertEqual(extract_facts("테스트 문장"),{})
        page=render({"title":"테스트", "preview":"일부 내용…", "facts":facts, "url":"https://m.blog.naver.com/zazenna0113/123","kind":"맛집"},[])
        self.assertIn("3 / 5",page)
        self.assertIn("12,000원, 3,500원",page)
        self.assertNotIn("일부 내용…",page)
        self.assertIn("원본 페이지 가기",page)
    def test_short_not_copied(self):
        self.assertEqual(make_preview("짧은 글"),"")
    def test_safe_html(self):
        post={"title":"<img src=x onerror=alert(1)>","preview":"<script>bad</script>","url":"https://m.blog.naver.com/zazenna0113/123","kind":"맛집"}
        page=render(post,[])
        self.assertNotIn("<script>bad</script>",page)
        self.assertIn("&lt;script&gt;",page)
        self.assertIn("원본 페이지 가기",page)

if __name__=="__main__":
    unittest.main()
