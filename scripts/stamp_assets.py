"""Give each Pages release content-addressed assets without modifying repo source."""
import hashlib
from pathlib import Path

root = Path("dist")
# 모듈은 가져오는 쪽보다 먼저 판 번호를 붙입니다. 같은 모듈은 모든 파일에서 같은 주소로 불러야 한 번만 실행됩니다.
MODULES = ("pauly-common.mjs", "record-scope.mjs", "place-tools.mjs", "session.mjs", "account.mjs", "storage-ui.mjs", "account-ui.mjs", "app.js")
names = {}

def stamped(name, data):
    p = Path(name)
    output = f"{p.stem}.{hashlib.sha256(data).hexdigest()[:12]}{p.suffix}"
    (root / output).write_bytes(data)
    return output

def stamp_text(name):
    text = (root / name).read_text(encoding="utf-8")
    for old, new in names.items():
        text = text.replace("./" + old, "./" + new)
    names[name] = stamped(name, text.encode("utf-8"))
    return names[name]

for data_file in ("places.json", "map-config.json"):
    names[data_file] = stamped(data_file, (root / data_file).read_bytes())
for module in MODULES:
    stamp_text(module)
js_name = names["app.js"]
css_name = stamped("style.css", (root / "style.css").read_bytes())
index = root / "index.html"
index.write_text(index.read_text(encoding="utf-8").replace("./app.js", "./" + js_name).replace("./style.css", "./" + css_name), encoding="utf-8")
print(f"Versioned static assets: {js_name}, {css_name}, {names['places.json']}")

theme_name = stamped("theme.js", (root / "theme.js").read_bytes())
for detail in root.glob("posts/*/index.html"):
    page=detail.read_text(encoding="utf-8").replace("../../style.css", "../../"+css_name).replace("../../theme.js", "../../"+theme_name)
    detail.write_text(page, encoding="utf-8")
