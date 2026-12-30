#!/usr/bin/env python3
"""Preserve the local lesson-film assets and workflow without provider calls."""

from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "artifacts/lesson-concepts"
HANDOVER = ASSETS / "handover"
ARCHIVE = ROOT / "artifacts/lesson-video-handover.zip"
DOC = ROOT / "docs/concepts/lesson-video-handover.md"


def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            sha.update(chunk)
    return sha.hexdigest()


def record(path):
    return {
        "path": path.relative_to(ROOT).as_posix(),
        "bytes": path.stat().st_size,
        "sha256": digest(path),
    }


def save_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def main():
    if not ASSETS.is_dir() or not DOC.is_file():
        raise SystemExit("Missing lesson assets or canonical handover document.")
    HANDOVER.mkdir(exist_ok=True)
    (HANDOVER / "HANDOVER.md").write_bytes(DOC.read_bytes())
    inventory_path = HANDOVER / "asset-inventory.json"
    manifest_path = HANDOVER / "bundle-manifest.json"
    generated = sorted(
        p for p in ASSETS.rglob("*")
        if p.is_file() and p.name != ".DS_Store"
        and p not in {inventory_path, manifest_path}
    )
    # Fail closed for a link outside the asset tree or an accidentally placed secret file.
    for p in generated:
        if p.is_symlink() or p.name.startswith(".env"):
            raise SystemExit(f"Review unexpected file before packaging: {p.relative_to(ROOT)}")
    asset_records = [record(p) for p in generated]
    created = datetime.now(timezone.utc).isoformat()
    total_bytes = sum(r["bytes"] for r in asset_records)
    inventory = {
        "createdAt": created,
        "originalProjectRoot": str(ROOT),
        "pathBase": "project root",
        "fileCount": len(asset_records),
        "totalBytes": total_bytes,
        "byExtension": dict(sorted(Counter(p.suffix.lower() or "(none)" for p in generated).items())),
        "omitted": [".DS_Store", "this inventory and bundle-manifest.json (generated metadata)"],
        "files": asset_records,
    }
    save_json(inventory_path, inventory)
    workflow = sorted(p for p in (ROOT / "scripts/lesson-films").rglob("*")
                      if p.is_file() and p.suffix in {".mjs", ".py"})
    workflow += [DOC, ROOT / "docs/concepts/video-art-direction-2026-09-14.md", ROOT / ".gitignore"]
    files = sorted(set(generated + [inventory_path] + workflow))
    manifest = {
        "createdAt": created,
        "archive": str(ARCHIVE.relative_to(ROOT)),
        "archiveLayout": "project-relative paths; extract to temporary directory and merge into an existing project checkout",
        "assetCount": len(generated),
        "assetBytes": total_bytes,
        "archiveFileCount": len(files) + 1,
        "contains": "All local lesson-concepts assets, workflow scripts, canonical handover, decision history and ignore rules",
        "excludes": [".env and credentials", ".git", "node_modules", "full source-code checkout", ".DS_Store"],
        "workflowFiles": [record(p) for p in workflow],
        "assetInventory": str(inventory_path.relative_to(ROOT)),
    }
    save_json(manifest_path, manifest)
    files.append(manifest_path)
    fd, temporary = tempfile.mkstemp(prefix=".lesson-video-handover-", suffix=".zip", dir=ARCHIVE.parent)
    os.close(fd)
    try:
        # Most content is already compressed media. ZIP_STORED avoids a slow recompression.
        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as bundle:
            for p in files:
                bundle.write(p, p.relative_to(ROOT).as_posix())
        with zipfile.ZipFile(temporary) as bundle:
            bad = bundle.testzip()
            if bad:
                raise RuntimeError(f"Archive verification failed: {bad}")
            expected = {p.relative_to(ROOT).as_posix() for p in files}
            if set(bundle.namelist()) != expected or len(bundle.namelist()) != len(files):
                raise RuntimeError("Archive membership does not match the local inventory.")
        os.replace(temporary, ARCHIVE)
        checksum = digest(ARCHIVE)
        Path(str(ARCHIVE) + ".sha256").write_text(f"{checksum}  {ARCHIVE.name}\n")
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    print(json.dumps({
        "archive": str(ARCHIVE), "assetFiles": len(generated),
        "archiveFiles": len(files), "archiveBytes": ARCHIVE.stat().st_size,
        "crcAndMembershipVerified": True, "sha256": checksum,
    }, indent=2))


if __name__ == "__main__":
    main()
