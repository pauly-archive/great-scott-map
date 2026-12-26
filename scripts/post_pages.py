"""Generate safe static preview pages for the RSS entries."""
import html
import json
from pathlib import Path

from collect import post_identity

ROOT = Path("dist")
KINDS = {"맛집", "카페", "영화", "여행", "문화", "교육", "기타"}

def esc(value):
    return html.escape(str(value or ""), quote=True)

def post_number(post):
    identity = post_identity(post.get("url", ""))
    return identity.split("/")[1] if identity else None

def render(post, places, previous=None, following=None):
    title = esc(post["title"])
    kind = post.get("kind") if post.get("kind") in KINDS else "기타"
    date = esc(post.get("date") or "게시일 미확인")
    preview = esc(str(post.get("preview") or "").rstrip("…").rstrip())
    body = f'<p class="post-preview">{preview}</p>' if preview else '<p class="post-preview muted">RSS에서 표시할 수 있는 본문 미리보기를 제공하지 않습니다.</p>'
    facts = post.get("facts") or {}
    fields = []
    rating = facts.get("rating")
    if type(rating) is int and 0 <= rating <= 5:
        fields.append(f"<div><dt>작성자 별점</dt><dd>{rating} / 5</dd></div>")
    amounts = [v for v in facts.get("amounts_krw", []) if type(v) is int and v > 0][:8]
    if amounts:
        fields.append("<div><dt>글에 언급된 금액</dt><dd>" + ", ".join(f"{v:,}원" for v in amounts) + "</dd></div>")
    if facts.get("spoiler") is True:
        fields.append("<div><dt>열람 안내</dt><dd>스포일러가 포함될 수 있습니다.</dd></div>")
    info = '<dl class="post-facts">' + "".join(fields) + '</dl>' if fields else ""
    linked = [p for p in places if post_identity(p.get("url","")) == post_identity(post["url"])]
    locations = ""
    if linked:
        items = []
        for place in linked:
            detail = esc(place.get("evidence") or ("공개 장소 자료에서 확인한 위치입니다. 블로그 방문 장소와 일치하는지는 미확인입니다." if place.get("candidate") else "RSS에 공개된 위치입니다."))
            items.append(f'<div class="detail-location"><h3>{esc(place["name"])}</h3><p>{esc(place["address"])}</p><p class="muted">{detail}</p><div class="links"><a href="../../?place={post_number(post)}#map">지도에서 보기</a></div></div>')
        locations = '<section class="detail-box"><h2>관련 장소</h2>' + "".join(items) + '</section>'
    nav = []
    if previous:
        nav.append(f'<a href="../{post_number(previous)}/">이전 글: {esc(previous["title"])}</a>')
    if following:
        nav.append(f'<a href="../{post_number(following)}/">다음 글: {esc(following["title"])}</a>')
    return f'''<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} | Great Scott 지도</title><link rel="stylesheet" href="../../style.css"></head>
<body><a class="skip-link" href="#main">본문으로 건너뛰기</a><header><div class="header-inner"><a class="brand-link" href="../../">Great Scott 지도</a><div class="header-actions"><label for="theme">테마</label><select id="theme"><option value="system">시스템</option><option value="light">라이트</option><option value="dark">다크</option></select></div></div></header>
<main class="detail-main" id="main" tabindex="-1"><a class="back-link" href="../../#posts">게시글 목록</a><article class="detail-box">
<div class="detail-meta"><span class="tag" data-kind="{esc(kind)}">{esc(kind)}</span><span>{date}</span><span>Great Scott</span></div>
<h1>{title}</h1>{info}<div class="detail-divider"></div><h2>글에서 발췌한 내용</h2>{body}
<p class="muted detail-foot">공개 RSS에서 확인한 일부 내용입니다. 전체 글은 원본 페이지에서 확인합니다.</p><a class="primary detail-source" href="{esc(post["url"])}" target="_blank" rel="noopener noreferrer">원본 페이지 가기</a></article>
{locations}<nav class="detail-nav" aria-label="이전 글 및 다음 글">{''.join(nav)}</nav></main>
<footer class="site-footer detail-footer"><details class="detail-attribution"><summary>출처</summary><p>출처: Great Scott 공개 RSS. 이 페이지는 원본 본문 전체를 복제하지 않습니다.</p></details></footer>
<script src="../../theme.js" defer></script></body></html>'''

def routes(posts):
    """주간 링크 점검이 200 응답을 기대하는 주소 목록입니다. 첫 화면과 만든 글 페이지만 넣고 바뀌는 값은 넣지 않습니다."""
    return {"app": "great-scott-map", "routes": [""] + sorted({f"posts/{post_number(p)}/" for p in posts})}

def generate():
    data = json.loads((ROOT/"places.json").read_text(encoding="utf-8"))
    posts = [p for p in data.get("posts", []) if isinstance(p.get("title"), str) and post_number(p)]
    for i, post in enumerate(posts):
        directory = ROOT / "posts" / post_number(post)
        directory.mkdir(parents=True, exist_ok=True)
        (directory/"index.html").write_text(render(post, data.get("places", []), posts[i-1] if i else None, posts[i+1] if i+1 < len(posts) else None), encoding="utf-8")
    (ROOT/"routes.json").write_text(json.dumps(routes(posts), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(posts)} RSS detail pages and routes.json; no original full text or images")

if __name__ == "__main__":
    generate()
