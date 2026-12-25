import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class StampTests(unittest.TestCase):
    def test_every_module_reference_is_stamped(self):
        with tempfile.TemporaryDirectory() as tmp:
            shutil.copytree(ROOT / "dist", Path(tmp) / "dist")
            subprocess.run([sys.executable, str(ROOT / "scripts" / "stamp_assets.py")], cwd=tmp, check=True, capture_output=True)
            dist = Path(tmp) / "dist"
            app = re.search(r'\./(app\.[0-9a-f]{12}\.js)', (dist / "index.html").read_text(encoding="utf-8"))
            self.assertIsNotNone(app)
            # app.js 부터 따라가며 모든 모듈과 자료 주소에 판 번호가 붙었는지 봅니다. 하나라도 빠지면 같은 모듈이 두 번 실행됩니다.
            seen, todo = set(), [app.group(1)]
            while todo:
                name = todo.pop()
                if name in seen:
                    continue
                seen.add(name)
                text = (dist / name).read_text(encoding="utf-8")
                for ref in re.findall(r'["\']\./([\w.-]+\.(?:mjs|js|json))["\']', text):
                    self.assertRegex(ref, r'\.[0-9a-f]{12}\.(mjs|js|json)$', f"{name} -> {ref}")
                    self.assertTrue((dist / ref).exists(), ref)
                    if ref.endswith((".mjs", ".js")):
                        todo.append(ref)
            for module in ("pauly-common", "record-scope", "place-tools", "account", "storage-ui", "account-ui"):
                self.assertTrue(any(n.startswith(module + ".") for n in seen), module)

if __name__ == "__main__":
    unittest.main()
