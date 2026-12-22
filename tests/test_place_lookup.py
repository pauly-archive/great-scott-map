import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from place_lookup import public_names,match,make_query,enrich
from unittest.mock import patch
from urllib.error import URLError
class PlaceLookupTests(unittest.TestCase):
    def test_named_school(self):
        self.assertEqual(public_names("시험 후기","교육","고사장은 동국대학교에서"),[{"name":"동국대학교","kind":"교육"}])
    def test_film_does_not_become_place(self):
        self.assertEqual(public_names("인턴","영화","영화를 봤습니다."),[])
    def test_exact_kind_unique(self):
        post={"place_names":[{"name":"테스트대학교","kind":"교육"}],"url":"https://m.blog.naver.com/zazenna0113/123","date":"2026-08-01"}
        element={"type":"node","id":1,"lat":37.5,"lon":127.0,"tags":{"name":"테스트대학교","amenity":"university"}}
        self.assertEqual(len(match(post,[element])),1)
        self.assertEqual(match(post,[element,{**element,"id":2,"lat":37.6}]),[])
        self.assertEqual(match(post,[{**element,"tags":{"name":"테스트대학교 분교","amenity":"university"}}]),[])
        self.assertEqual(match(post,[{**element,"tags":{"name":"테스트대학교","amenity":"restaurant"}}]),[])
    def test_query_anchored(self):
        self.assertIn("^(테스트대학교)$",make_query(["테스트대학교"]))

    def test_failed_lookup_keeps_only_current_exact_terms(self):
        post={"place_names":[{"name":"테스트대학교","kind":"교육"}],"url":"https://m.blog.naver.com/zazenna0113/123","date":"2026-08-01"}
        element={"type":"node","id":1,"lat":37.5,"lon":127.0,"tags":{"name":"테스트대학교","amenity":"university"}}
        old=match(post,[element])[0]
        with patch("place_lookup.fetch_elements",side_effect=URLError("offline")):
            rows,status=enrich([post],[],[old,{**old,"name":"다른대학교"},{**old,"url":"https://m.blog.naver.com/zazenna0113/999"}])
            self.assertEqual(status,"unavailable")
            self.assertEqual(rows,[old])
        with patch("place_lookup.fetch_elements",return_value=[]):
            self.assertEqual(enrich([post],[],[old]),([],"ok"))

    def test_space_variant_only(self):
        post={"place_names":[{"name":"테스트 식당","kind":"맛집"}],"url":"https://m.blog.naver.com/zazenna0113/1","date":"2026-08-01"}
        element={"type":"node","id":1,"lat":37.5,"lon":127.0,"tags":{"name":"테스트식당","amenity":"restaurant"}}
        self.assertEqual(len(match(post,[element])),1)
        self.assertEqual(match(post,[{**element,"tags":{"name":"테스트식당 본점","amenity":"restaurant"}}]),[])
