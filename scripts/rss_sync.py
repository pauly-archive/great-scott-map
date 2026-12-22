"""Daily sync of the official public RSS feed; never opens individual blog pages.

If source access is refused there is no retry or alternate request path. Only
metadata and explicit, attributable location fields are published.
"""
import datetime as dt
from email.utils import parsedate_to_datetime
import html
import json
from html.parser import HTMLParser
import math
import re
from pathlib import Path
import urllib.error
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET

from collect import BLOG_ID, infer_kind, post_identity
from validate_places import validate
from place_lookup import public_names, enrich

FEED = f"https://rss.blog.naver.com/{BLOG_ID}.xml"
GEO = "{http://www.w3.org/2003/01/geo/wgs84_pos#}"
GEORSS = "{http://www.georss.org/georss}"
MAX_BYTES = 5_000_000

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def fetch():
    req = urllib.request.Request(FEED, headers={
        "User-Agent": "GreatScottMap/1.1 (https://github.com/pauly-archive/great-scott-map; RSS reader)",
        "Accept": "application/rss+xml, application/xml, text/xml",
    })
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=25) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("RSS too large")
    return data

def clean(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()

class PreviewText(HTMLParser):
    """Collect readable text only. Never render the publisher's HTML."""
    BLOCKED = {"script","style","iframe","video","audio","object","embed","noscript","svg"}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in self.BLOCKED:
            self.skip += 1
        elif not self.skip and tag in {"p","div","br","li","section","article","h1","h2","h3"}:
            self.parts.append(" ")
    def handle_endtag(self, tag):
        if tag in self.BLOCKED:
            self.skip = max(0, self.skip - 1)
        elif not self.skip and tag in {"p","div","li","section","article","h1","h2","h3"}:
            self.parts.append(" ")
    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)

def readable_text(raw):
    """Extract readable feed text without displaying source HTML or embedded ads."""
    parser=PreviewText()
    try:
        parser.feed(raw or "")
    except Exception:
        return ""
    return re.sub(r"\s+", " ", re.sub(r"https?://[^\s]+", "", "".join(parser.parts))).strip()

def make_preview(raw):
    """Bounded excerpt; prefer a complete sentence instead of a cut-off fragment."""
    plain=readable_text(raw)
    words=re.findall(r"\S+",plain)
    if len(words)<8 or len(plain.strip())<30:
        return ""
    # At most 12 words and at most half of the supplied text; no full-body copy.
    take=min(12,len(words)//2)
    value=" ".join(words[:take])
    limit=min(130,len(plain.strip())//2)
    if len(value)>limit:
        value=value[:limit].rsplit(" ",1)[0]
    if not value.strip():
        return ""
    # Prefer a complete sentence when one fits within the excerpt limit.
    sentence = re.match(r"^.+?[.!?。！？](?=\s|$)", value)
    return (sentence.group(0) if sentence else value).strip().rstrip("…").rstrip()

def extract_facts(raw):
    """Publish only explicit factual fields, never an inferred rating or full text."""
    plain = readable_text(raw)
    facts = {}
    # Five-star strings are common at the beginning of this blog's reviews.
    stars = re.search(r"(?<![★☆])([★☆]{5})(?![★☆])", plain[:240])
    if stars and "☆" * (5-stars[1].count("★")) == stars[1].lstrip("★"):
        facts["rating"] = stars[1].count("★")
    # Only explicit won amounts; no inference about what each price buys.
    amounts = []
    for m in re.finditer(r"(?<![\d,])([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{2,8})\s*원(?![가-힣])", plain):
        value = int(m[1].replace(",", ""))
        if value not in amounts:
            amounts.append(value)
        if len(amounts) == 8:
            break
    if amounts:
        facts["amounts_krw"] = amounts
    if re.search(r"스포일러\s*(?:주의|포함)|스포\s*(?:주의|포함)|결말\s*포함", plain):
        facts["spoiler"] = True
    return facts

def coords(lat, lng):
    try:
        lat, lng = float(lat), float(lng)
        if math.isfinite(lat) and math.isfinite(lng) and -85.05112878 <= lat <= 85.05112878 and -180 <= lng <= 180 and (lat or lng):
            return lat, lng
    except (TypeError, ValueError):
        pass
    return None

class LinkedData(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active = False
        self.buffer = []
        self.objects = []
    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("type", "").lower() == "application/ld+json":
            self.active = True
            self.buffer = []
    def handle_data(self, data):
        if self.active:
            self.buffer.append(data)
    def handle_endtag(self, tag):
        if tag == "script" and self.active:
            self.active = False
            try:
                self.objects.append(json.loads("".join(self.buffer)))
            except (TypeError, ValueError):
                pass

def walk(obj):
    if isinstance(obj, dict):
        yield obj
        for v in obj.values():
            yield from walk(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from walk(v)

def places_from_markup(markup):
    parser = LinkedData()
    try:
        parser.feed(markup)
    except Exception:
        return []
    found = []
    for obj in walk(parser.objects):
        typ = obj.get("@type", "")
        types = typ if isinstance(typ, list) else [typ]
        if not any(t.rsplit("/",1)[-1] in {"Place","Restaurant","CafeOrCoffeeShop","MovieTheater","TouristAttraction","Museum","School","CollegeOrUniversity","EducationalOrganization","LocalBusiness","Hotel","FoodEstablishment","PerformingArtsTheater","Store"} for t in types if isinstance(t, str)):
            continue
        geo, address = obj.get("geo"), obj.get("address")
        if not isinstance(geo, dict) or not address or not isinstance(obj.get("name"), str):
            continue
        xy = coords(geo.get("latitude"), geo.get("longitude"))
        if not xy:
            continue
        if isinstance(address, dict):
            region = " ".join(str(address.get(k,"")) for k in ("addressRegion","addressLocality")).strip()
            address = " ".join(str(address.get(k,"")) for k in ("addressRegion","addressLocality","streetAddress")).strip()
        else:
            region = str(address).split()[0] if str(address).split() else ""
        if not isinstance(address, str) or not address.strip() or not region:
            continue
        found.append({"name": clean(obj["name"])[:200], "address": clean(address)[:200], "region": clean(region)[:100], "lat":xy[0],"lng":xy[1],"evidence":"RSS 구조화 장소 정보"})
    return found

def source_profile(data):
    # Use only the original profile image explicitly syndicated by the source feed.
    # Never scrape the blog page or download/rehost the author's image.
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        return ""
    try:
        root = ET.fromstring(data)
        url = root.findtext("./channel/image/url", "").strip()
        parsed = urllib.parse.urlsplit(url)
        if (parsed.scheme == "https" and parsed.hostname in {
            "blogpfthumb-phinf.pstatic.net", "blogpfthumb-phinf.naver.net"
        } and not parsed.username and not parsed.password and not parsed.port):
            return url
    except (ValueError, ET.ParseError):
        pass
    return ""

def parse(data):
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("DTD not allowed")
    root = ET.fromstring(data)
    if root.tag != "rss" or root.find("channel") is None:
        raise ValueError("Not RSS")
    posts, places = {}, {}
    for item in root.findall("./channel/item"):
        key = post_identity(item.findtext("link",""))
        if not key:
            continue
        title = clean(item.findtext("title",""))[:300]
        if not title:
            continue
        try:
            date = parsedate_to_datetime(item.findtext("pubDate","")).date().isoformat()
        except (ValueError, TypeError, AttributeError):
            date = ""
        url = f"https://m.blog.naver.com/{key}"
        raw = item.findtext("description","")
        body = readable_text(raw)
        facts = extract_facts(raw)
        if facts.get("spoiler"):
            # Fiction and plot descriptions are not evidence of a real visited venue.
            kind = "영화" if re.search(r"영화(?:를|관람|입니다|예요)|시사회",body[:350]) else "문화"
        elif any(word in title for word in ("김밥","양꼬치","냉삼","곱창","초밥","부대찌개","피자","냉면","국수","샤브","코다리","면옥","뒷고기","화로구이","스파게티","타코","쿠우쿠우","스시","만두","소바","짬뽕")):
            kind="맛집"
        elif any(word in title for word in ("카페","커피","크레페","수제모찌","디저트","베이커리")):
            kind="카페"
        elif any(word in title for word in ("JLPT","필기시험","시험 후기","대학교","고사장")):
            kind="교육"
        elif re.search(r"연극(?:을|이에요|입니다)|뮤지컬(?:을|이에요|입니다)|국립국악원",body[:300]):
            kind = "문화"
        elif re.match(r"^[★☆]{5}\s*:",body) and re.search(r"음식점|식당|술집|메뉴가|먹어본 메뉴|파스타|다찌석|시켜서|주문했",body[:240]):
            kind = "맛집"
        else:
            kind = infer_kind(title + " " + clean(raw)[:1500])
        post = {"id":key,"title":title,"url":url,"date":date,"kind":kind,"location_status":"unlocated","preview":make_preview(raw),"facts":facts,"place_names":public_names(title,kind,body) if not facts.get("spoiler") else []}
        explicit = places_from_markup(raw) + places_from_markup(item.findtext("{http://purl.org/rss/1.0/modules/content/}encoded",""))
        # A GeoRSS point is a location explicitly attached by the publisher, not a guessed POI.
        pair = item.findtext(GEORSS+"point","").split()
        xy = coords(*pair) if len(pair)==2 else coords(item.findtext(GEO+"lat"),item.findtext(GEO+"long"))
        if xy and not explicit:
            explicit.append({"name":title[:200],"address":"RSS에 공개된 위치 좌표", "region":"지역 미상","lat":xy[0],"lng":xy[1],"evidence":"RSS 게시글 좌표"})
        for place in explicit:
            if not place["name"]:
                continue
            row = {**place,"kind":kind,"category":"","url":url,"date":date,"work":""}
            ident = tuple(row[k] for k in ("name","address","lat","lng"))
            places[ident] = row
            post["location_status"] = "located"
        posts[key] = post
    return list(posts.values()), list(places.values())

def sync(path=Path("dist/places.json")):
    existing = json.loads(path.read_text(encoding="utf-8"))
    seeds = json.loads(path.with_name("matched-places.json").read_text(encoding="utf-8"))["places"]
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    try:
        feed = fetch()
        posts, places = parse(feed)
        profile = source_profile(feed)
        if not posts and existing.get("posts"):
            raise ValueError("Empty RSS would discard the published snapshot")
    except (urllib.error.URLError, ValueError, ET.ParseError, OSError) as exc:
        existing["sync_status"]="unavailable"
        existing["checked_at"]=now
        existing["sync_detail"]="HTTP "+str(exc.code) if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
        existing["places"]=existing.get("places") or seeds
        print("RSS unavailable:", existing["sync_detail"])
    else:
        # Display the published current feed only: do not infer deleted or older posts.
        existing["posts"]=sorted(posts,key=lambda x:(x["date"],x["id"]),reverse=True)
        explicit_urls={p["url"] for p in places}
        matches=[p for p in seeds if p["url"] not in explicit_urls]
        found, lookup_status = enrich(posts,places+matches,existing.get("places", []))
        matches += found
        existing["lookup_status"] = lookup_status
        candidate_urls={p["url"] for p in matches}
        for post in posts:
            if post["url"] in candidate_urls and post["location_status"]=="unlocated":
                post["location_status"]="candidate"
                post["kind"]=next(p["kind"] for p in matches if p["url"]==post["url"])
        existing["posts"]=sorted(posts,key=lambda x:(x["date"],x["id"]),reverse=True)
        combined={(p["name"],p["address"],p["lat"],p["lng"]):p for p in places+matches}
        existing["places"]=sorted(combined.values(),key=lambda x:(x["date"],x["name"]),reverse=True)
        existing["source_profile"]=profile
        print("RSS source profile:", "available" if profile else "not provided")
        existing["sync_status"]="ok"
        existing["checked_at"]=now
        existing["updated_at"]=now
        existing["sync_detail"]=""
        print(f"RSS: {len(posts)} posts, {len(places)} explicit locations, {len(matches)} externally sourced place candidates")
    validate(existing)
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(existing, ensure_ascii=False, indent=2)+"\n",encoding="utf-8")
    tmp.replace(path)

if __name__ == "__main__":
    sync()
