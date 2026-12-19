"""Collect candidates through the official NAVER API HUB only.

No scraping, no location guesses, no publication of unreviewed results.
API credentials must be supplied as environment variables.
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ENDPOINT = "https://naverapihub.apigw.ntruss.com/search/v1/blog"
BLOG_ID = "zazenna0113"
QUERIES = ("Great Scott 짜증이 맛집", "Great Scott 짜증이 카페", "Great Scott 짜증이 영화",
           "Great Scott 짜증이 여행", "Great Scott 짜증이 전시", "Great Scott 짜증이", "zazenna0113")
TAG = re.compile(r"<[^>]+>")

def clean(value):
    return html.unescape(TAG.sub("", str(value or ""))).strip()

def post_identity(url):
    try:
        u = urllib.parse.urlsplit(url)
        if u.scheme not in {"http", "https"} or u.hostname not in {"blog.naver.com", "m.blog.naver.com"}:
            return None
        parts = u.path.strip("/").split("/")
        if len(parts) == 2 and parts[0].lower() == BLOG_ID and parts[1].isdigit():
            return BLOG_ID + "/" + parts[1]
        params = urllib.parse.parse_qs(u.query)
        if u.path.lower() == "/postview.naver" and params.get("blogId", [""])[0].lower() == BLOG_ID:
            no = params.get("logNo", [""])[0]
            if no.isdigit():
                return BLOG_ID + "/" + no
    except (ValueError, AttributeError):
        return None
    return None

def infer_kind(text):
    for kind, keywords in [
        ("영화", ("영화", "시사회", "극장", "촬영지", "영화관")),
        ("문화", ("전시", "공연", "박물관", "미술관", "뮤지컬")),
        ("카페", ("카페", "커피", "디저트", "베이커리")),
        ("맛집", ("맛집", "식당", "한식", "일식", " 중식", "레스토랑", "국밥", "냉면", "스시")),
        ("여행", ("여행", "호텔", "관광", "숙소")),
    ]:
        if any(key in text for key in keywords):
            return kind
    return "기타"

def candidates(items):
    found = {}
    for item in items:
        key = post_identity(item.get("link", ""))
        if key is None:
            continue
        title = clean(item.get("title"))
        if not title:
            continue
        date = str(item.get("postdate", ""))
        if re.fullmatch(r"\d{8}", date):
            date = f"{date[:4]}-{date[4:6]}-{date[6:]}"
        else:
            date = ""
        found[key] = {
            "id": key, "title": title, "url": "https://m.blog.naver.com/" + key,
            "date": date, "suggested_kind": infer_kind(title),
            "status": "needs_review"
        }
    return sorted(found.values(), key=lambda x: (x["date"], x["id"]), reverse=True)

def request_page(query, start, client_id, secret):
    qs = urllib.parse.urlencode({"query": query, "display": 100, "start": start, "sort": "date", "format": "json"})
    req = urllib.request.Request(ENDPOINT + "?" + qs, headers={
        "X-NCP-APIGW-API-KEY-ID": client_id,
        "X-NCP-APIGW-API-KEY": secret,
        "User-Agent": "GreatScottMap/1.0 official-search",
        "Accept": "application/json",
    })
    with urllib.request.urlopen(req, timeout=20) as res:
        data = json.load(res)
    if not isinstance(data.get("items"), list):
        raise ValueError("Unexpected API response")
    return data["items"]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="out/candidates.json")
    parser.add_argument("--pages", type=int, default=2, choices=range(1, 11))
    args = parser.parse_args()
    client_id, secret = os.environ.get("NAVER_CLIENT_ID"), os.environ.get("NAVER_CLIENT_SECRET")
    if not client_id or not secret:
        print("API credentials missing; no network requests made.", file=sys.stderr)
        return 2
    items = []
    try:
        for query in QUERIES:
            for page in range(args.pages):
                result = request_page(query, 1 + page * 100, client_id, secret)
                items.extend(result)
                if len(result) < 100:
                    break
    except Exception as exc:
        # Do not print secrets, full response URLs or response content.
        print(f"Collection failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    data = {"checked_at": dt.datetime.now(dt.timezone.utc).isoformat(), "source": BLOG_ID,
            "scope": "Search result candidates only, not exhaustive", "candidates": candidates(items)}
    dest = Path(args.output)
    dest.parent.mkdir(parents=True, exist_ok=True)
    temp = dest.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(dest)
    print(f"Collected {len(data['candidates'])} review candidates.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
