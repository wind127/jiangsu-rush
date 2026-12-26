"""Compare the bundled list with the Jiangsu Civil Affairs workbook, offline."""
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

import xlrd

SOURCE_SHA = "c0955755231ba250ee585ca79c6f8d51fda54ad819ba4315857c1a7a5a7256da"
MODULE = Path(__file__).resolve().parents[1] / "docs" / "lib" / "areas.js"


def parse(path):
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != SOURCE_SHA:
        raise SystemExit("Different workbook. Review source date and structure first.")
    sheet = xlrd.open_workbook(file_contents=raw).sheet_by_index(0)
    cities = []
    for i in range(3, sheet.nrows):
        city, area = sheet.row_values(i)[2:4]
        if city:
            name, code = re.fullmatch(r"(\S+)\s+(32\d{4})", city.splitlines()[0].strip()).groups()
            cities.append([code, name, {}])
        if area:
            name, code = re.fullmatch(r"(\S+)\s+(32\d{4})", area.splitlines()[0].strip()).groups()
            if not code.startswith(cities[-1][0][:4]) or code in cities[-1][2]:
                raise ValueError(f"Unexpected county code {code}")
            cities[-1][2][code] = name
    return cities


if __name__ == "__main__":
    data = parse(Path(sys.argv[1]))
    payload = ",\n".join("  " + json.dumps(row, ensure_ascii=False) for row in data)
    content = f"// Jiangsu Civil Affairs, 2026-06-30. See guide/RESEARCH.md.\nexport default [\n{payload}\n]\n"
    if "--print" in sys.argv:
        sys.stdout.write(content)
    elif MODULE.read_text(encoding="utf-8") != content:
        raise SystemExit("Bundled list differs from source")
    else:
        print(len(data), "cities and", sum(len(r[2]) for r in data), "county-level divisions match")
