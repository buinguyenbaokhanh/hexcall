"""Keep a compressed SQLite research snapshot encrypted outside the runner.

Use a stable, random RESEARCH_ARCHIVE_KEY when possible. With the fallback,
opening old snapshots requires the original RIOT_API_KEY even after rotation.
Only the archive file belongs in caches or artifacts.
"""

import argparse
import gzip
import os
from pathlib import Path
import shutil
import sqlite3
from contextlib import closing
import tempfile
import zlib

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

MAGIC = b"HexCallResearch\x01"
CHUNK = 1024 * 1024


def _cipher(header, tag=None):
    secret = os.getenv("RESEARCH_ARCHIVE_KEY") or os.getenv("RIOT_API_KEY")
    if not secret:
        raise ValueError("Set RESEARCH_ARCHIVE_KEY or RIOT_API_KEY")
    salt, nonce = header[-28:-12], header[-12:]
    key = HKDF(hashes.SHA256(), 32, salt, b"hexcall/research/archive/v1").derive(secret.encode())
    cipher = Cipher(algorithms.AES(key), modes.GCM(nonce, tag))
    ctx = cipher.encryptor() if tag is None else cipher.decryptor()
    ctx.authenticate_additional_data(header)
    return ctx


def seal(db, archive):
    if archive.exists():
        with archive.open("rb") as old:
            if old.read(len(MAGIC)) != MAGIC:
                raise ValueError("Refusing to overwrite an unrelated file")
    header = MAGIC + os.urandom(16) + os.urandom(12)
    encrypt = _cipher(header)
    archive.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=archive.parent) as work:
        snapshot = Path(work) / "snapshot.db"
        sealed = Path(work) / "sealed"
        # Let SQLite recover a hot journal and include committed WAL pages.
        # mode=rw prevents silently creating an empty DB after a failed crawl.
        with closing(sqlite3.connect(db.resolve().as_uri() + "?mode=rw", uri=True)) as src, \
             closing(sqlite3.connect(snapshot)) as dst:
            if not src.execute("SELECT 1 FROM sqlite_master WHERE type='table'").fetchone():
                raise ValueError("Refusing to archive an uninitialised database")
            src.backup(dst)
            dst.execute("PRAGMA journal_mode=DELETE")
        compress = zlib.compressobj(level=3, wbits=31)  # gzip stream
        with snapshot.open("rb") as source, sealed.open("wb") as out:
            out.write(header + bytes(16))  # reserve space for the authentication tag
            while block := source.read(CHUNK):
                out.write(encrypt.update(compress.compress(block)))
            out.write(encrypt.update(compress.flush()))
            out.write(encrypt.finalize())
            out.seek(len(header))
            out.write(encrypt.tag)
        sealed.replace(archive)


def restore(db, archive):
    for suffix in ("", "-journal", "-wal", "-shm"):
        if os.path.lexists(str(db) + suffix):
            raise FileExistsError("Restore to a fresh database path without SQLite sidecars")
    db.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=db.parent) as work:
        snapshot = Path(work) / "snapshot.db"
        with archive.open("rb") as source, tempfile.TemporaryFile(dir=work) as compressed:
            header, tag = source.read(len(MAGIC) + 28), source.read(16)
            if not header.startswith(MAGIC) or len(tag) != 16:
                raise ValueError("Invalid research archive header")
            decrypt = _cipher(header, tag)
            while block := source.read(CHUNK):
                compressed.write(decrypt.update(block))
            compressed.write(decrypt.finalize())
            # Never feed unverified plaintext into gzip or SQLite.
            compressed.seek(0)
            with gzip.GzipFile(fileobj=compressed, mode="rb") as stream, snapshot.open("xb") as out:
                snapshot.chmod(0o600)
                shutil.copyfileobj(stream, out, CHUNK)
        os.link(snapshot, db)  # atomic and cannot replace a concurrent writer's DB


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["open", "seal"])
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--archive", type=Path, required=True)
    args = parser.parse_args()
    try:
        (seal if args.action == "seal" else restore)(args.db, args.archive)
    except InvalidTag:
        parser.error("Archive authentication failed. Check the archive key and file integrity.")
    except (ValueError, OSError, sqlite3.Error) as exc:
        parser.error(str(exc))
