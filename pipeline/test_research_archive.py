import os
from contextlib import closing
from pathlib import Path
import secrets
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from cryptography.exceptions import InvalidTag

import research_archive as archive


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "original.db"
        self.file = self.db.with_suffix(".enc")
        self.output = self.db.with_name("restored.db")
        env = patch.dict(os.environ, {"RIOT_API_KEY": secrets.token_hex(32), "RESEARCH_ARCHIVE_KEY": ""})
        env.start()
        self.addCleanup(env.stop)
        self.conn = sqlite3.connect(self.db)
        self.addCleanup(self.conn.close)
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.execute("CREATE TABLE matches(id TEXT)")
        self.conn.execute("INSERT INTO matches VALUES ('private-record')")
        self.conn.commit()

    @patch("research_archive.CHUNK", 37)
    def test_committed_wal_pages_and_dedicated_key_survive_rotation(self):
        os.environ["RESEARCH_ARCHIVE_KEY"] = secrets.token_hex(32)
        self.conn.execute("INSERT INTO matches VALUES ('pending')")
        archive.seal(self.db, self.file)
        first = self.file.read_bytes()
        self.assertNotIn(b"private-record", first)
        archive.seal(self.db, self.file)
        self.assertNotEqual(first, self.file.read_bytes())
        os.environ["RIOT_API_KEY"] = secrets.token_hex(32)
        archive.restore(self.output, self.file)
        with closing(sqlite3.connect(self.output)) as db:
            self.assertEqual(db.execute("SELECT id FROM matches").fetchall(), [("private-record",)])

    def test_authenticate_before_decompressing_or_exposing_output(self):
        archive.seal(self.db, self.file)
        raw = self.file.read_bytes()
        with patch("research_archive.gzip.GzipFile") as decompress:
            with patch.dict(os.environ, {"RIOT_API_KEY": secrets.token_hex(32)}):
                with self.assertRaises(InvalidTag):
                    archive.restore(self.output, self.file)
            for damaged in (raw[:-1], raw[:16], raw[:-1] + bytes([raw[-1] ^ 1])):
                self.file.write_bytes(damaged)
                with self.assertRaises((InvalidTag, ValueError)):
                    archive.restore(self.output, self.file)
                self.assertFalse(self.output.exists())
            decompress.assert_not_called()

    def test_restore_preserves_existing_database_and_sidecars(self):
        archive.seal(self.db, self.file)
        for suffix in ("", "-wal", "-shm", "-journal"):
            existing = Path(str(self.output) + suffix)
            existing.write_bytes(b"keep")
            with self.assertRaises(FileExistsError):
                archive.restore(self.output, self.file)
            self.assertEqual(existing.read_bytes(), b"keep")
            existing.unlink()
        archive.restore(self.output, self.file)

    def test_failed_seal_keeps_last_good_archive(self):
        archive.seal(self.db, self.file)
        original = self.file.read_bytes()
        with self.assertRaises(sqlite3.OperationalError):
            archive.seal(self.output, self.file)
        self.assertFalse(self.output.exists())
        with patch("research_archive.zlib.compressobj", side_effect=OSError("no space")):
            with self.assertRaises(OSError):
                archive.seal(self.db, self.file)
        self.assertEqual(self.file.read_bytes(), original)
        with self.assertRaises(ValueError):
            archive.seal(self.db, self.db)

    def test_cli_recovers_interrupted_writer(self):
        self.conn.close()
        subprocess.run([sys.executable, "-c", """
import os, sqlite3, sys
db = sqlite3.connect(sys.argv[1])
db.execute("PRAGMA journal_mode=DELETE")
db.execute("PRAGMA cache_size=2")
db.execute("INSERT INTO matches VALUES (zeroblob(400000))")
os._exit(0)
""", str(self.db)], check=True)
        self.assertTrue(Path(str(self.db) + "-journal").exists())
        for action, path in (("seal", self.db), ("open", self.output)):
            result = subprocess.run([sys.executable, archive.__file__, action, "--db", str(path),
                                     "--archive", str(self.file)], capture_output=True, check=True)
            self.assertEqual(result.stdout, b"")
            self.assertNotIn(os.environ["RIOT_API_KEY"].encode(), result.stderr)
        with closing(sqlite3.connect(self.output)) as db:
            self.assertEqual(db.execute("SELECT id FROM matches").fetchall(), [("private-record",)])
