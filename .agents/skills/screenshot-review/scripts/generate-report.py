#!/usr/bin/env python3
"""Build a portable screenshot review using only local files."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import sys
import zlib

TEMPLATE = Path(__file__).resolve().parents[1] / "assets/template.html"
MODES = {"comparison", "multi-surface", "qa", "walkthrough", "gallery"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def image_type(data):
    """Check container signatures and reject common truncation errors."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        pos = 8
        seen = set()
        while pos + 12 <= len(data):
            end = pos + 8 + int.from_bytes(data[pos:pos+4], "big")
            tag = data[pos+4:pos+8]
            if (end + 4 > len(data) or zlib.crc32(data[pos+4:end]) !=
                    int.from_bytes(data[end:end+4], "big")):
                break
            seen.add(tag)
            if tag == b"IEND":
                if {b"IHDR", b"IDAT"} <= seen and data[12:16] == b"IHDR":
                    return "png"
                break
            pos = end + 4
    elif data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9") and b"\xff\xda" in data:
        return "jpeg"
    elif data[:6] in (b"GIF87a", b"GIF89a") and len(data) > 25 and data.endswith(b";"):
        return "gif"
    elif (data[:4] == b"RIFF" and data[8:16] in (b"WEBPVP8 ", b"WEBPVP8L", b"WEBPVP8X")
          and 20 < len(data) == 8 + int.from_bytes(data[4:8], "little")):
        return "webp"
    raise ValueError("invalid or unsupported image (expected PNG, JPEG, GIF or WebP)")


def strings(obj, required, optional=""):
    require(isinstance(obj, dict), "expected an object")
    result = {}
    for key in (required + " " + optional).split():
        if key in required.split() or key in obj:
            value = obj.get(key)
            require(isinstance(value, str) and value.strip(), f"missing or invalid {key}")
            result[key] = value.strip()
    return result


def items(obj, key):
    value = obj.get(key)
    require(isinstance(value, list) and value, f"expected nonempty {key} array")
    return value


def normalize(source, root):
    report = strings(source, "title", "project variantLabel defaultVariant evidence")
    assets, paths, ids, links = {}, {}, set(), set()
    report["sections"] = []

    def asset(name):
        path = (root / name).resolve()
        if path not in paths:
            require(path.is_file(), f"missing screenshot: {name}")
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            if digest not in assets:
                try:
                    kind = image_type(data)
                except ValueError as exc:
                    raise ValueError(f"{name}: {exc}") from exc
                assets[digest] = f"data:image/{kind};base64," + base64.b64encode(data).decode("ascii")
            paths[path] = digest
        return paths[path]

    for group in items(source, "sections"):
        section = strings(group, "title", "mode")
        rows = section["scenarios"] = []
        report["sections"].append(section)
        for entry in items(group, "scenarios"):
            row = strings(entry, "title id",
                          "mode status evidence description action expected observed changes details")
            rows.append(row)
            sid = row["id"]
            require(re.fullmatch(r"[\w-]+", sid, re.ASCII) and sid not in ids, f"bad or duplicate id: {sid}")
            ids.add(sid)
            require(row.get("status") in (None, "pass", "fail", "partial", "pending"), f"{sid}: bad status")
            for key in ("findings", "links"):
                values = entry.get(key, [])
                require(isinstance(values, list) and all(isinstance(x, str) and x.strip() for x in values),
                        f"{sid}: invalid {key}")
                row[key] = values
            links.update(row["links"])
            sets = {}
            shots = row["shots"] = []
            for raw in items(entry, "shots"):
                shot = strings(raw, "path", "label alt caption variant side")
                shot["asset"] = asset(shot.pop("path"))
                sets.setdefault(shot.get("variant", ""), []).append(shot)
                shots.append(shot)
            require("" not in sets or len(sets) == 1, f"{sid}: name every variant or none")
            first = next(iter(sets.values()))
            if any("side" in shot for shot in shots):
                inferred = "comparison"
            elif len(first) > 1 and all("label" in shot for shot in first):
                inferred = "multi-surface"
            elif "status" in row or row["findings"]:
                inferred = "qa"
            else:
                inferred = "walkthrough" if len(first) == 1 or "action" in row else "gallery"
            mode = row.setdefault("mode", section.get("mode", inferred))
            require(mode in MODES, f"{sid}: unknown mode {mode}")
            for group_shots in sets.values():
                if mode == "comparison":
                    require(sorted(s.get("side", "") for s in group_shots) == ["after", "before"],
                            f"{sid}: need one before and one after per variant")
                else:
                    require(all("side" not in s for s in group_shots), f"{sid}: sides require comparison")
                if mode == "multi-surface":
                    require(len(group_shots) >= 2 and all("label" in s for s in group_shots),
                            f"{sid}: need at least two labeled surfaces")
    require(links <= ids, "unknown links: " + ", ".join(sorted(links - ids)))
    report["assets"] = assets
    return report


def generate(manifest):
    source = json.loads(manifest.read_text(encoding="utf-8"))
    report = normalize(source, manifest.resolve().parent)
    # JSON is inert in the data block. Escape the HTML parser's end-tag delimiter.
    data = json.dumps(report, ensure_ascii=True, separators=(",", ":")).replace("<", r"\u003c")
    return TEMPLATE.read_text(encoding="utf-8").replace("%%REPORT_DATA%%", data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--replace", action="store_true", help="update an existing generated review")
    args = parser.parse_args()
    try:
        out = args.output
        require(out.suffix.lower() == ".html" and not out.is_symlink(), "expected an HTML file path")
        html = generate(args.manifest)
        out.parent.mkdir(parents=True, exist_ok=True)
        if out.exists():
            require(args.replace, "output exists, choose another name or use --replace")
            with out.open("rb") as handle:
                require(b'content="screenshot-review"' in handle.read(512), "refusing to replace unrelated file")
        with out.open("w" if args.replace else "x", encoding="utf-8", newline="\n") as handle:
            handle.write(html)
        print(out.resolve())
    except (ValueError, OSError, RuntimeError) as exc:
        sys.exit(f"Review generation failed: {exc}")


if __name__ == "__main__":
    main()
