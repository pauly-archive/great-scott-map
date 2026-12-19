import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from rss_sync import parse,source_profile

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

if __name__=="__main__":
    unittest.main()
