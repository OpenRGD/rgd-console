import copy
import subprocess
import json
import tempfile
import unittest
from pathlib import Path

import check_consumer_contracts as c


class ConsumerLock(unittest.TestCase):
    def setUp(self):
        self.lock = c.json_file(c.ROOT, c.LOCK)

    def test_exact_local_projection(self):
        c.check_local(self.lock)
        self.assertEqual(c.generated(self.lock), c.read_file(c.ROOT, c.GENERATED))

    def test_mismatch_and_unpinned_owner_rejected(self):
        for key, replacement in (("commit", "main"), ("artifacts", [])):
            bad = copy.deepcopy(self.lock)
            bad["owners"]["visual_director"][key] = replacement
            with self.assertRaises(ValueError):
                c.validate_lock(bad)
    def test_owner_checkout_and_worktree_byte_mismatch(self):
        # Local disposable Git repository, no network or private/owner files.
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            def git(*args):
                return subprocess.check_output(["git", "-C", str(root), *args], text=True, stderr=subprocess.STDOUT).strip()
            git("init", "-q")
            git("config", "user.name", "Synthetic test")
            git("config", "user.email", "fixture@example.invalid")
            data = b"fixture contract\n"
            (root / "contract.json").write_bytes(data)
            git("add", "contract.json")
            git("commit", "-qm", "synthetic fixture")
            head = git("rev-parse", "HEAD")
            blob = git("rev-parse", "HEAD:contract.json")
            fixture = copy.deepcopy(self.lock)
            fixture["owners"]["ri"]["commit"] = head
            fixture["owners"]["ri"]["artifacts"] = [{"path": "contract.json", "blob": blob}]
            c.check_owner(fixture, "ri", root)
            changed = copy.deepcopy(fixture)
            changed["owners"]["ri"]["commit"] = "0" * 40
            with self.assertRaisesRegex(ValueError, "owner revision mismatch"):
                c.check_owner(changed, "ri", root)
            changed = copy.deepcopy(fixture)
            changed["owners"]["ri"]["artifacts"][0]["blob"] = "0" * 40
            with self.assertRaisesRegex(ValueError, "owner blob drift"):
                c.check_owner(changed, "ri", root)
            (root / "contract.json").write_bytes(b"tampered")
            with self.assertRaisesRegex(ValueError, "owner blob drift"):
                c.check_owner(fixture, "ri", root)

    def test_local_copy_and_generated_pin_drift(self):
        bad = copy.deepcopy(self.lock)
        bad["owners"]["cal_schema"]["artifacts"][0]["blob"] = "0" * 40
        with self.assertRaisesRegex(ValueError, "local snapshot drift"):
            c.check_local(bad)
        bad = copy.deepcopy(self.lock)
        bad["owners"]["cal_candidate"]["commit"] = "1" * 40
        with self.assertRaisesRegex(ValueError, "generated consumer pins stale"):
            c.check_local(bad)

    def test_no_authority_or_voice_runtime_pin(self):
        for k in self.lock["boundaries"]:
            bad = copy.deepcopy(self.lock)
            bad["boundaries"][k] = True
            with self.assertRaises(ValueError):
                c.validate_lock(bad)
        bad = copy.deepcopy(self.lock)
        bad["consumers"]["voice"]["owner_runtime_pin"] = "1" * 40
        with self.assertRaises(ValueError):
            c.validate_lock(bad)

    def test_strict_json_and_paths(self):
        with self.assertRaises(ValueError):
            json.loads('{"version":1,"version":2}', object_pairs_hook=c.strict_pairs)
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "valid").write_bytes(b"fixture")
            self.assertEqual(c.read_file(root, "valid"), b"fixture")
            (root / "link").symlink_to(root / "valid")
            for path in ("../valid", "/valid", "link", "missing", "./valid"):
                with self.assertRaises(ValueError):
                    c.read_file(root, path)
