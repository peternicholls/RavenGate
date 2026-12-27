"""Tests for package path, integrity and extraction boundaries."""

import hashlib
import io
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import beta_package as package


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ravengate-package-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def sidecar(self, archive):
        checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
        archive.with_name(archive.name + ".sha256").write_text(f"{checksum}  {archive.name}\n")

    def archive(self, entries):
        archive = self.root / "test.tar.gz"
        with tarfile.open(archive, "w:gz") as bundle:
            for name, kind, content in entries:
                item = tarfile.TarInfo(name)
                item.type = kind
                if kind == tarfile.REGTYPE:
                    item.size = len(content)
                    bundle.addfile(item, io.BytesIO(content))
                else:
                    item.linkname = content.decode()
                    bundle.addfile(item)
        self.sidecar(archive)
        return archive

    def test_safe_names(self):
        for name in ("", "../a", "/absolute", "a/../b", "a//b", "a\\b", "C:/a", "a\nb", "a\0b"):
            self.assertFalse(package.valid_name(name), name)
        self.assertTrue(package.valid_name("backend/vendor/a.php"))

    def test_rejects_traversal_links_and_portable_collisions(self):
        cases = [
            [("../outside", tarfile.REGTYPE, b"x")],
            [("/absolute", tarfile.REGTYPE, b"x")],
            [("link", tarfile.SYMTYPE, b"../outside")],
            [("link", tarfile.LNKTYPE, b"../outside")],
            [("A", tarfile.REGTYPE, b"x"), ("a", tarfile.REGTYPE, b"y")],
            [("same", tarfile.REGTYPE, b"x"), ("same", tarfile.REGTYPE, b"y")],
        ]
        for i, entries in enumerate(cases):
            with self.subTest(entries=entries):
                archive = self.archive(entries)
                with self.assertRaises((ValueError, OSError)):
                    package.extract_archive(archive, self.root / f"out-{i}")
        self.assertFalse((self.root / "outside").exists())

    def test_rejects_invalid_sidecar_and_truncated_gzip(self):
        archive = self.archive([("file", tarfile.REGTYPE, b"contents")])
        archive.write_bytes(archive.read_bytes()[:-5])
        with self.assertRaisesRegex(ValueError, "SHA256 mismatch"):
            package.extract_archive(archive, self.root / "out1")
        self.sidecar(archive)
        with self.assertRaises((EOFError, OSError, tarfile.TarError)):
            package.extract_archive(archive, self.root / "out2")

    def test_round_trip_detects_changed_or_extra_files(self):
        stage = self.root / "stage"
        stage.mkdir()
        (stage / "file").write_text("original")
        archive = self.root / "roundtrip.tar.gz"
        with patch.object(package, "REQUIRED", ()):
            package.write_archive(stage, archive)
            self.sidecar(archive)
            out = self.root / "out"
            package.extract_archive(archive, out)
            (out / "file").write_text("changed")
            with self.assertRaisesRegex(ValueError, "integrity failure"):
                package.verify_manifest(out)
            (out / "file").write_text("original")
            (out / "extra").write_text("unexpected")
            with self.assertRaisesRegex(ValueError, "inventory"):
                package.verify_manifest(out)

    def test_refuses_nonempty_or_link_destination(self):
        archive = self.archive([("file", tarfile.REGTYPE, b"x")])
        out = self.root / "out"
        out.mkdir()
        (out / "existing").write_text("keep")
        with self.assertRaisesRegex(ValueError, "destination"):
            package.extract_archive(archive, out)
        link = self.root / "link"
        link.symlink_to(out, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "destination"):
            package.extract_archive(archive, link)
        self.assertEqual((out / "existing").read_text(), "keep")


if __name__ == "__main__":
    unittest.main()
