"""Publish only a domain-restricted browser JavaScript SDK key, if configured."""
import json
import os
import re
from pathlib import Path
key=os.getenv("KAKAO_MAP_JS_KEY","").strip()
if key and not re.fullmatch(r"[0-9a-fA-F]{32}", key):
    print("Invalid browser SDK key format; using the built-in ordinary map")
    key=""
Path("dist/map-config.json").write_text(json.dumps({"kakaoJsKey":key})+"\n",encoding="utf-8")
print("Kakao SDK enabled" if key else "No browser SDK key configured; ordinary map enabled")
