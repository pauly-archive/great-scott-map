import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from rss_sync import parse,source_profile,sync
from tempfile import TemporaryDirectory
from unittest.mock import patch
import json

class TestRss(unittest.TestCase):
    def test_only_source_and_explicit_point(self):
        # Synthetic fixtures, not real Great Scott content; remain in tests only.
        data="""<rss xmlns:georss="http://www.georss.org/georss"><channel>
        <item><title>테스트 맛집</title><link>https://m.blog.naver.com/zazenna0113/111</link><georss:point>37.5 127.1</georss:point></item>
        <item><title>테스트 영화 후기</title><link>https://m.blog.naver.com/zazenna0113/222</link></item>
        <item><title>다른 블로그</title><link>https://m.blog.naver.com/other/111</link><georss:point>37 127</georss:point></item>
        </channel></rss>""".encode()
        posts,places=parse(data)
        self.assertEqual(len(posts),2)
        self.assertEqual(len(places),1)
        self.assertEqual(places[0]["lat"],37.5)
        self.assertEqual(posts[1]["location_status"],"unlocated")
    def test_source_profile_only_if_explicitly_syndicated(self):
        good=b"<rss><channel><image><url>https://blogpfthumb-phinf.pstatic.net/example.png</url></image></channel></rss>"
        self.assertEqual(source_profile(good),"https://blogpfthumb-phinf.pstatic.net/example.png")
        self.assertEqual(source_profile(good.replace(b"blogpfthumb-phinf.pstatic.net",b"other.example")),"")
        self.assertEqual(source_profile(b"<rss><channel/></rss>"),"")
    def test_html_not_feed(self):
        with self.assertRaises(ValueError):
            parse(b"<html></html>")
    def test_duplicate(self):
        data=b"<rss><channel><item><title>test</title><link>https://blog.naver.com/zazenna0113/1</link></item><item><title>test</title><link>https://m.blog.naver.com/zazenna0113/1</link></item></channel></rss>"
        self.assertEqual(len(parse(data)[0]),1)

    def test_empty_feed_keeps_existing_posts(self):
        with TemporaryDirectory() as tmp:
            target=Path(tmp)/"places.json"
            original={"places":[],"posts":[{"id":"zazenna0113/1"}]}
            target.write_text(json.dumps(original))
            target.with_name("matched-places.json").write_text('{"places":[]}')
            with patch("rss_sync.fetch",return_value=b"<rss><channel/></rss>"):
                sync(target)
            result=json.loads(target.read_text())
            self.assertEqual(result["posts"],original["posts"])
            self.assertEqual(result["sync_status"],"unavailable")
    def test_food_and_culture_classification(self):
        for title,body,kind in [("음식점 이름","★★★☆☆ : 동네 음식점입니다.","맛집"),("공연 제목","국립국악원에서 본 공연입니다.","문화")]:
            feed=f"<rss><channel><item><title>{title}</title><link>https://m.blog.naver.com/zazenna0113/1</link><description>{body}</description></item></channel></rss>".encode()
            self.assertEqual(parse(feed)[0][0]["kind"],kind)

    def test_plot_does_not_map_fictional_venues(self):
        feed="<rss><channel><item><title>카페 이야기</title><link>https://m.blog.naver.com/zazenna0113/1</link><description>스포일러 주의. 작품 속 주인공은 테스트대학교에 갑니다.</description></item></channel></rss>".encode()
        post=parse(feed)[0][0]
        self.assertEqual(post["kind"],"문화")
        self.assertEqual(post["place_names"],[])

if __name__=="__main__":
    unittest.main()
