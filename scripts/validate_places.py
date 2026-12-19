"""Validate reviewed, factual place data before publication."""
import json
import math
from pathlib import Path
from collect import post_identity

KINDS = {"맛집", "카페", "영화", "여행", "문화", "교육", "기타"}

def validate(data):
    assert isinstance(data["places"], list), "places must be an array"
    seen = set()
    for row in data["places"]:
        for key in ("name", "region", "address", "kind", "url"):
            assert isinstance(row.get(key), str) and row[key].strip(), f"Missing {key}"
        assert row["kind"] in KINDS, "Unknown kind"
        assert row["url"].startswith("https://") and post_identity(row["url"]), "Wrong source blog URL"
        for key, bound in (("lat", 85.05112878), ("lng", 180)):
            val = row.get(key)
            assert isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val) and -bound <= val <= bound, f"Invalid {key}"
        id_ = (row["name"], row["address"], row["lat"], row["lng"])
        assert id_ not in seen, "Duplicate place"
        seen.add(id_)
    return len(seen)

if __name__ == "__main__":
    data = json.loads(Path("dist/places.json").read_text(encoding="utf-8"))
    print(f"Validated {validate(data)} reviewed places")
