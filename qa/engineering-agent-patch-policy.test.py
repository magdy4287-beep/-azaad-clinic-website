import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "engineering-agent"))

from patch_policy import validate_patch


def patch(path, body="@@ -1 +1 @@\n-old\n+new\n", old_path=None, new_path=None):
    old_path = old_path or path
    new_path = new_path or path
    return (
        f"diff --git a/{old_path} b/{new_path}\n"
        f"--- a/{old_path}\n"
        f"+++ b/{new_path}\n"
        + body
    )


class PatchPolicyTests(unittest.TestCase):
    def test_allows_small_reversible_ai_and_qa_code_patches(self):
        result = validate_patch(patch("server/ai/provider-adapter.js") + patch("qa/provider.test.js"))
        self.assertTrue(result["allowed"])
        self.assertEqual(result["file_count"], 2)

    def test_rejects_auth_rbac_patient_and_production_data_paths(self):
        denied = [
            "migrations/20261220_patient.sql",
            "server/ai/capability-registry.js",
            "server/api/platform-patient-assistant.js",
            "api/_staff-admin.js",
            "server/auth/session.js",
            ".env.production",
        ]
        for path in denied:
            with self.subTest(path=path):
                self.assertFalse(validate_patch(patch(path))["allowed"])

    def test_rejects_path_traversal_and_mismatched_patch_paths(self):
        self.assertFalse(validate_patch(patch("../../etc/passwd"))["allowed"])
        self.assertFalse(validate_patch(patch("qa/a.py", old_path="qa/a.py", new_path="docs/b.md"))["allowed"])

    def test_rejects_deletions_renames_binary_and_secret_material(self):
        deletion = "diff --git a/qa/a.py b/qa/a.py\n--- a/qa/a.py\n+++ /dev/null\n@@ -1 +0,0 @@\n-secret\n"
        rename = "diff --git a/qa/a.py b/qa/b.py\nsimilarity index 100%\nrename from qa/a.py\nrename to qa/b.py\n"
        binary = "diff --git a/qa/a.bin b/qa/a.bin\nGIT binary patch\n"
        secret = patch("server/ai/provider-adapter.js", "@@ -1 +1 @@\n-old\n+AIza0123456789012345678901234567890123\n")
        for candidate in (deletion, rename, binary, secret):
            self.assertFalse(validate_patch(candidate)["allowed"])

    def test_rejects_more_than_five_files_or_oversized_patch(self):
        too_many = "".join(patch(f"qa/test-{i}.py") for i in range(6))
        too_large = patch("qa/test.py", "@@ -1 +1 @@\n-old\n+" + ("x" * 70000) + "\n")
        self.assertFalse(validate_patch(too_many)["allowed"])
        self.assertFalse(validate_patch(too_large)["allowed"])

    def test_rejects_empty_or_malformed_patch(self):
        self.assertFalse(validate_patch("")["allowed"])
        self.assertFalse(validate_patch("not a git diff")["allowed"])


if __name__ == "__main__":
    unittest.main()
