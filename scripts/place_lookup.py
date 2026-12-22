"""Low-volume, keyless lookup of explicitly named public venues in OSM.

One bounded Overpass request for the current feed per run, no retries. Exact
names and compatible venue types only; ambiguous sites remain unlocated.
"""
import json
import math
import re
import urllib.parse
import urllib.request
from urllib.error import URLError

OVERPASS = "https://overpass-api.de/api/interpreter"
VENUE = re.compile(r"(?<![가-힣A-Za-z0-9])([가-힣A-Za-z0-9]{2,18}(?:대학교|고등학교|중학교|초등학교|미술관|박물관|도서관|영화관|극장|아트센터|문화센터|국악원|한강공원))(?=\s|[은는이가을를에의,.:!?]|$)")
SCHOOL = ("대학교", "고등학교", "중학교", "초등학교")
CULTURE = ("미술관", "박물관", "도서관", "극장", "아트센터", "문화센터", "국악원")
FOOD = {"restaurant","fast_food","food_court","pub","bar","ice_cream","cafe"}

def public_names(title, kind, body):
    names = {}
    # Generic titles, books, films and multi-branch names are never fuzzy matched.
    if kind in {"맛집","카페"} and re.fullmatch(r"[가-힣A-Za-z0-9 &().-]{2,45}", title):
        names[title.strip()] = kind
    for value in VENUE.findall(title+" "+body):
        if value.endswith(SCHOOL):
            names[value] = "교육"
        elif value.endswith("영화관"):
            names[value] = "영화"
        elif value.endswith("한강공원"):
            names[value] = "여행"
        elif value.endswith(CULTURE):
            names[value] = "문화"
    return [{"name":name,"kind":category} for name,category in names.items()][:8]

def make_query(names):
    # JSON quoting also escapes the Overpass string literal. The regex is exact.
    alternatives = {s for s in names} | {re.sub(r"\s+", "", s) for s in names}
    pattern = json.dumps("^("+"|".join(re.escape(s) for s in sorted(alternatives))+")$",ensure_ascii=False)
    return '[out:json][timeout:12];(nwr["name"~'+pattern+'](33,124,39,132);nwr["name:ko"~'+pattern+'](33,124,39,132););out center tags;'

def fetch_elements(names):
    if not names:
        return []
    data=urllib.parse.urlencode({"data":make_query(names)}).encode()
    req=urllib.request.Request(OVERPASS,data=data,headers={"User-Agent":"GreatScottMap/1.2 (https://github.com/pauly-archive/great-scott-map; daily public POI matching)","Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=22) as res:
        payload=res.read(2_000_001)
    if len(payload)>2_000_000:
        raise ValueError("Response too large")
    result=json.loads(payload)
    if result.get("remark"):
        raise ValueError("Partial Overpass result")
    return result["elements"]

def compatible(tags,kind):
    amenity=tags.get("amenity")
    if kind=="맛집":
        return amenity in FOOD
    if kind=="카페":
        return amenity in FOOD or tags.get("shop") in {"bakery","confectionery","coffee","pastry"}
    if kind=="교육":
        return amenity in {"school","college","university"}
    if kind=="영화":
        return amenity=="cinema"
    if kind=="문화":
        return amenity in {"theatre","arts_centre","library","community_centre"} or tags.get("tourism") in {"museum","gallery"}
    if kind=="여행":
        return tags.get("leisure")=="park" or tags.get("tourism") in {"attraction","viewpoint"}
    return False

def match(post, elements):
    rows=[]
    for term in post.get("place_names",[]):
        name, kind=term["name"],term["kind"]
        candidates=[]
        for e in elements:
            tags=e.get("tags",{})
            normalized = re.sub(r"\s+", "", name)
            tag_names = {re.sub(r"\s+", "", v) for v in (tags.get("name"),tags.get("name:ko")) if isinstance(v,str)}
            if normalized not in tag_names or not compatible(tags,kind):
                continue
            if e.get("type") not in ("node","way","relation") or type(e.get("id")) is not int:
                continue
            xy=e.get("center",e)
            lat,lng=xy.get("lat"),xy.get("lon")
            if type(lat) not in {int,float} or type(lng) not in {int,float} or not (33<=lat<=39 and 124<=lng<=132):
                continue
            candidates.append((lat,lng,e,tags))
        if not candidates:
            continue
        # Co-located building and POI are one site; distant branches are ambiguous.
        lat,lng,e,tags=candidates[0]
        if any(math.hypot(lat-a,lng-b)>0.0006 for a,b,_,_ in candidates):
            continue
        region=" ".join(dict.fromkeys(tags[k] for k in ("addr:province","addr:city","addr:district") if isinstance(tags.get(k),str))) or "지역 상세정보 미확인"
        street=" ".join(tags[k] for k in ("addr:street","addr:housenumber") if isinstance(tags.get(k),str))
        address=" ".join(x for x in (region if region!="지역 상세정보 미확인" else "",street) if x) or "공개 지도 좌표, 상세주소 미확인"
        source=f'https://www.openstreetmap.org/{e["type"]}/{e["id"]}'
        rows.append({"name":name,"kind":kind,"category":"","region":region,"address":address,
                     "lat":lat,"lng":lng,"url":post["url"],"date":post["date"],"work":"",
                     "candidate":True,"evidence":"공개 지도에서 이름이 같은 장소를 찾았습니다. 실제 방문 장소와 일치하는지는 미확인입니다.",
                     "coordinate_source":source,"address_source":source})
    return rows

def enrich(posts, existing, previous=()):
    known={p["url"] for p in existing}
    pending=[p for p in posts if p["url"] not in known and p.get("place_names")]
    names=sorted({s["name"] for p in pending for s in p["place_names"]})[:60]
    if not names:
        return [], "not_needed"
    try:
        elements=fetch_elements(names)
    except (URLError, OSError, ValueError, KeyError, TypeError) as exc:
        print("OSM lookup unavailable:",type(exc).__name__)
        # Retain only earlier exact-name matches for posts and names still present.
        # Removed posts or changed venue names must not be resurrected.
        terms={(p["url"], term["name"], term["kind"]) for p in pending for term in p["place_names"]}
        saved=[p for p in previous if p.get("candidate") is True
               and (p.get("url"),p.get("name"),p.get("kind")) in terms
               and str(p.get("coordinate_source","")).startswith("https://www.openstreetmap.org/")
               and str(p.get("address_source","")).startswith("https://www.openstreetmap.org/")]
        return saved, "unavailable"
    rows=[row for post in pending for row in match(post,elements)]
    print(f"OSM exact public venue matches: {len(rows)}")
    return rows, "ok"
