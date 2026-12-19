import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from place_lookup import public_names,match,make_query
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
