"""Give each Pages release content-addressed assets without modifying repo source."""
import hashlib
from pathlib import Path

root = Path("dist")
def stamped(name, data):
    p = Path(name)
    output = f"{p.stem}.{hashlib.sha256(data).hexdigest()[:12]}{p.suffix}"
    (root / output).write_bytes(data)
    return output

data_name = stamped("places.json", (root / "places.json").read_bytes())
config_name = stamped("map-config.json", (root / "map-config.json").read_bytes())
scope_name = stamped("record-scope.mjs", (root / "record-scope.mjs").read_bytes())
account_name = stamped("account.mjs", (root / "account.mjs").read_text(encoding="utf-8").replace("./record-scope.mjs","./"+scope_name).encode("utf-8"))
ui_name = stamped("account-ui.mjs", (root / "account-ui.mjs").read_text(encoding="utf-8").replace("./account.mjs","./"+account_name).encode("utf-8"))
js = (root / "app.js").read_text(encoding="utf-8").replace("./places.json", "./" + data_name).replace("./map-config.json", "./" + config_name).replace("./record-scope.mjs","./"+scope_name).replace("./account.mjs","./"+account_name).replace("./account-ui.mjs","./"+ui_name)
js_name = stamped("app.js", js.encode("utf-8"))
css_name = stamped("style.css", (root / "style.css").read_bytes())
index = root / "index.html"
index.write_text(index.read_text(encoding="utf-8").replace("./app.js", "./" + js_name).replace("./style.css", "./" + css_name), encoding="utf-8")
print(f"Versioned static assets: {js_name}, {css_name}, {data_name}")

theme_name = stamped("theme.js", (root / "theme.js").read_bytes())
for detail in root.glob("posts/*/index.html"):
    page=detail.read_text(encoding="utf-8").replace("../../style.css", "../../"+css_name).replace("../../theme.js", "../../"+theme_name)
    detail.write_text(page, encoding="utf-8")
