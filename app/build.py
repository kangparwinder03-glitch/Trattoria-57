#!/usr/bin/env python3
"""Puts the restaurant app back together from its sections.

The app the tablets, phones and till run is still ONE file: docs/index.html.
The sections in app/page, app/styles and app/code are that same file cut into
named pieces, in the order listed in app/parts.txt. Joining them gives
docs/index.html back, letter for letter.

  python3 app/build.py            join the sections into docs/index.html
  python3 app/build.py --check    only check docs/index.html matches the sections (changes nothing)
  python3 app/build.py --split    the other way round: cut docs/index.html into the sections again
                                  (use after docs/index.html was changed directly, e.g. an older branch)
  python3 app/build.py --stamp 76 set the version number to 76 and the build time to now,
                                  in the auto-update section and docs/version.json, then join

See app/MAP.md for which section holds what.
"""
import datetime, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
APP = os.path.join(ROOT, "docs", "index.html")
VERSION = os.path.join(ROOT, "docs", "version.json")
STAMP = re.compile(r'const APP_BUILD="(\d+)";const APP_VER=(\d+);')


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def parts():
    out = []
    for raw in read(os.path.join(HERE, "parts.txt")).split("\n"):
        line = raw.rstrip("\r")
        if not line.strip() or line.startswith("#"):
            continue
        name, sep, marker = line.partition(" | ")
        if not sep or not marker.strip():
            sys.exit(f"parts.txt: can't read this line: {line!r}")
        out.append((name.strip(), marker.rstrip()))
    return out


def joined():
    text = ""
    for name, marker in parts():
        piece = read(os.path.join(HERE, name))
        if not piece.startswith(marker):
            sys.exit(f"{name} should start with: {marker}\n(change parts.txt if you changed that first line on purpose)")
        if not piece.endswith("\n"):
            sys.exit(f"{name} must end with a line break")
        text += piece
    return text


def split():
    lines = read(APP).split("\n")
    if lines[-1] != "":
        sys.exit("docs/index.html must end with a line break")
    lines = lines[:-1]
    plist = parts()
    starts, at = [], 0
    for name, marker in plist:
        hit = next((i for i in range(at, len(lines)) if lines[i].startswith(marker)), None)
        if hit is None:
            sys.exit(f"Couldn't find where {name} starts (a line starting with: {marker}). Fix parts.txt.")
        starts.append(hit)
        at = hit + 1
    if starts[0] != 0:
        sys.exit("The first section must start on the first line")
    starts.append(len(lines))
    for k, (name, _) in enumerate(plist):
        write(os.path.join(HERE, name), "\n".join(lines[starts[k]:starts[k + 1]]) + "\n")
    print(f"Cut docs/index.html into {len(plist)} sections")


def stamp(ver):
    build = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d%H%M%S")
    hits = [n for n, _ in parts() if STAMP.search(read(os.path.join(HERE, n)))]
    if len(hits) != 1:
        sys.exit("Couldn't find the one APP_BUILD/APP_VER stamp in the sections")
    p = os.path.join(HERE, hits[0])
    write(p, STAMP.sub(f'const APP_BUILD="{build}";const APP_VER={ver};', read(p), count=1))
    write(VERSION, json.dumps({"build": build, "ver": ver}, separators=(",", ":")) + "\n")
    print(f"Stamped version {ver}, build {build}")


def main():
    args = sys.argv[1:]
    if args[:1] == ["--split"]:
        split()
        return
    if args[:1] == ["--stamp"]:
        if len(args) != 2 or not args[1].isdigit():
            sys.exit("Use: python3 app/build.py --stamp <version number>")
        stamp(int(args[1]))
    text = joined()
    if args[:1] == ["--check"]:
        if read(APP) != text:
            sys.exit("docs/index.html doesn't match the sections in app/. "
                     "Edit the section, then run: python3 app/build.py "
                     "(or, if docs/index.html was changed directly: python3 app/build.py --split)")
        print(f"OK: docs/index.html matches the {len(parts())} sections")
        return
    write(APP, text)
    print(f"Built docs/index.html from {len(parts())} sections")


if __name__ == "__main__":
    main()
