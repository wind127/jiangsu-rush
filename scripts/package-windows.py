"""Build the portable Windows edition from tracked files and an official Node ZIP."""
from pathlib import Path
from hashlib import sha256
from subprocess import check_output
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import argparse

ROOT = Path(__file__).resolve().parents[1]
NODE = "node-v24.24.0-win-x64"
ZIP_SHA256 = "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
EXE_SHA256 = "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e"
PUBLIC = {"LICENSE", "server.mjs", "启动.cmd", "手机同场.cmd", "Windows-使用说明.txt"}


def include(name: str) -> bool:
    return name in PUBLIC or (
        name.startswith(("docs/", "lib/")) and not name.endswith(".nojekyll")
        and Path(name).suffix in {".txt", ".js", ".mjs", ".html", ".css", ".svg", ".woff2", ".webp"}
    )


def put(archive, name, data):
    info = ZipInfo("JiangsuRush/" + name, date_time=(2026, 12, 26, 0, 0, 0))
    info.compress_type = ZIP_DEFLATED
    info.create_system = 0
    if name.endswith((".txt", ".cmd")):
        data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    archive.writestr(info, data)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("node_zip", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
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
