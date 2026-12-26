"""Build the portable Windows edition from tracked files and an official Node ZIP."""
from pathlib import Path
from hashlib import sha256
from subprocess import check_output
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import argparse
import json
import re

ROOT = Path(__file__).resolve().parents[1]
NODE = "node-v24.24.0-win-x64"
ZIP_SHA256 = "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
EXE_SHA256 = "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e"
PUBLIC = {
    "LICENSE", "server.mjs", "live.mjs", "启动.cmd", "手机同场.cmd", "直播联动.cmd",
    "停止联动.cmd", "创建桌面快捷方式.cmd", "JiangsuRush.ico", "Windows-使用说明.txt",
}
DYHUB_REF = "441276b6cd11262092c1a31868566c8fa4c74a23"
DYHUB_MANIFEST = "d01ce1d64eac9c8c5fa486979f5adf53b978739c159e9d179815df08b6843489"


def include(name: str) -> bool:
    return name in PUBLIC or (
        name.startswith(("docs/", "lib/")) and not name.endswith(".nojekyll")
        and Path(name).suffix in {".txt", ".js", ".mjs", ".html", ".css", ".svg", ".woff2", ".webp"}
    )


def put(archive, name, data):
    info = ZipInfo("JiangsuRush/" + name, date_time=(2026, 12, 26, 0, 0, 0))
    info.compress_type = ZIP_DEFLATED
    info.create_system = 0
    if name in PUBLIC and name.endswith((".txt", ".cmd")):
        data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    archive.writestr(info, data)


def dyhub_files(folder: Path) -> dict[str, bytes]:
    """Include only the freshly built program, never a browser profile or login."""
    manifest = (folder / "manifest.json").read_bytes()
    if sha256(manifest).hexdigest() != DYHUB_MANIFEST:
        raise SystemExit("DyHub manifest differs from the verified release build")
    meta = json.loads(manifest)
    if meta["ref"] != DYHUB_REF or meta["name"] != "dyhub" or meta["version"] != "0.3.1":
        raise SystemExit("Unexpected DyHub build")
    files = {"manifest.json": manifest}
    for name, checksum in meta["files"].items():
        path = folder / name
        if (not re.fullmatch(r"(?:dist/|node_modules/)[\w@./-]+|LICENSE|THIRD-PARTY\.txt|package\.json", name)
                or any(not part or part.startswith(".") for part in name.split("/"))
                or not path.resolve().is_relative_to(folder.resolve()) or path.is_symlink()):
            raise SystemExit("Unexpected DyHub path")
        content = path.read_bytes()
        if sha256(content).hexdigest() != checksum:
            raise SystemExit("DyHub digest mismatch")
        files[name] = content
    if not {"LICENSE", "THIRD-PARTY.txt", "dist/ui/dashboard.html", "dist/index.js", "package.json"} <= files.keys():
        raise SystemExit("Incomplete DyHub build")
    return files


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("node_zip", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--dyhub", type=Path, default=ROOT / "vendor" / "dyhub")
    args = cli.parse_args()
    vendor = dyhub_files(args.dyhub)
    if sha256(args.node_zip.read_bytes()).hexdigest() != ZIP_SHA256:
        raise SystemExit("Unexpected Node ZIP SHA-256. See guide/RELEASE.md.")
    with ZipFile(args.node_zip) as release:
        exe = release.read(NODE + "/node.exe")
        notice = release.read(NODE + "/LICENSE")
    if sha256(exe).hexdigest() != EXE_SHA256:
        raise SystemExit("Unexpected node.exe hash")
    tracked = check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    names = sorted(name for name in tracked if include(name))
    if not PUBLIC.issubset(names) or "docs/index.html" not in names:
        raise SystemExit("Run in a complete tracked checkout")
    args.output.parent.mkdir(exist_ok=True, parents=True)
    with ZipFile(args.output, "x") as archive:
        for name in names:
            put(archive, name, check_output(["git", "show", ":" + name], cwd=ROOT))
        for name in sorted(vendor):
            put(archive, "vendor/dyhub/" + name, vendor[name])
        put(archive, "runtime/node.exe", exe)
        put(archive, "runtime/LICENSE", notice)
    with ZipFile(args.output) as archive:
        corrupt = archive.testzip()
        if corrupt is not None:
            raise SystemExit("ZIP CRC failure")
    digest = sha256(args.output.read_bytes()).hexdigest()
    print(digest, args.output.name, sep="  ")


if __name__ == "__main__":
    main()
