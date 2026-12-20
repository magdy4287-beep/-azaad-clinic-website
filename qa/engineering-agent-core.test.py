import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "engineering-agent"))

from incident_fingerprint import build_fingerprint
from retry_policy import choose_next_attempt
from repair_policy import evaluate_repair
from verification import validate_command
from rollback_policy import evaluate_rollback
from diagnostics import classify_failure
from report import build_report
from patch_policy import validate_patch


class IncidentFingerprintTests(unittest.TestCase):
    def test_fingerprint_is_stable_and_does_not_embed_personal_or_secret_values(self):
        first = {
            "source": "github-actions",
            "workflow": "azaad-ai-gate",
            "test": "patient-portal-e2e",
            "error_type": "AssertionError",
            "error_message": "patient user@example.com token sk-live-abcdef phone +201001234567 failed",
        }
        second = {
            **first,
            "error_message": "patient other@example.org token sk-live-123456 phone +201009876543 failed",
        }
        one = build_fingerprint(first)
        two = build_fingerprint(second)
        self.assertEqual(one["fingerprint"], two["fingerprint"])
        self.assertNotIn("user@example.com", one["safe_summary"])
        self.assertNotIn("sk-live-abcdef", one["safe_summary"])
        self.assertNotIn("+201001234567", one["safe_summary"])


class RetryPolicyTests(unittest.TestCase):
    def test_selects_a_new_strategy_without_waiting_for_human_approval(self):
        decision = choose_next_attempt([], elapsed_seconds=5)
        self.assertEqual(decision["action"], "attempt")
        self.assertEqual(decision["strategy"], "minimal_patch")
        self.assertFalse(decision["human_approval_required"])

    def test_never_repeats_a_failed_strategy_blindly(self):
        attempts = [{"strategy": "minimal_patch", "hypothesis": "missing guard"}]
        decision = choose_next_attempt(attempts, elapsed_seconds=20, hypothesis="wrong route mapping")
        self.assertEqual(decision["action"], "attempt")
        self.assertNotEqual(decision["strategy"], "minimal_patch")

    def test_stops_after_three_strategies_or_time_budget(self):
        attempts = [
            {"strategy": "minimal_patch"},
            {"strategy": "alternate_implementation"},
            {"strategy": "contract_alignment"},
        ]
        exhausted = choose_next_attempt(attempts, elapsed_seconds=120)
        timed_out = choose_next_attempt([], elapsed_seconds=1800)
        self.assertEqual(exhausted["action"], "stop_and_report")
        self.assertEqual(timed_out["action"], "stop_and_report")
        self.assertFalse(exhausted["human_approval_required"])


class RepairPolicyTests(unittest.TestCase):
    def test_allows_reversible_code_fix_after_automated_checks(self):
        result = evaluate_repair({
            "change_type": "application_code",
            "isolated_branch": True,
            "reversible": True,
            "production_data_mutation": False,
            "permission_expansion": False,
            "required_tests_available": True,
        })
        self.assertEqual(result["decision"], "allow_autonomous_repair")
        self.assertFalse(result["human_approval_required"])

    def test_fails_safe_for_patient_data_or_production_migration_without_asking(self):
        for change_type in ("patient_data_mutation", "production_database_migration", "credential_change"):
            result = evaluate_repair({
                "change_type": change_type,
                "isolated_branch": True,
                "reversible": True,
                "production_data_mutation": change_type == "patient_data_mutation",
                "permission_expansion": False,
                "required_tests_available": True,
            })
            self.assertEqual(result["decision"], "safe_stop")
            self.assertFalse(result["human_approval_required"])
            self.assertEqual(result["next_action"], "preserve_evidence_and_report")


class VerificationPolicyTests(unittest.TestCase):
    def test_allows_only_known_non_shell_verification_commands(self):
        self.assertTrue(validate_command(["node", "--test", "qa/example.test.js"])["allowed"])
        self.assertTrue(validate_command(["python3", "qa/engineering-agent-core.test.py"])["allowed"])
        self.assertTrue(validate_command(["node", "--check", "ai-operating-center.js"])["allowed"])
        self.assertFalse(validate_command(["bash", "-c", "rm -rf ."])["allowed"])
        self.assertFalse(validate_command("node --test qa/example.test.js")["allowed"])


class RollbackPolicyTests(unittest.TestCase):
    def test_rolls_back_isolated_change_when_regression_is_detected(self):
        result = evaluate_rollback({
            "isolated_branch": True,
            "regression_detected": True,
            "production_data_touched": False,
        })
        self.assertEqual(result["action"], "rollback_isolated_change")

    def test_never_automatically_rewrites_production_data(self):
        result = evaluate_rollback({
            "isolated_branch": True,
            "regression_detected": True,
            "production_data_touched": True,
        })
        self.assertEqual(result["action"], "stop_and_preserve_production_data")



class DiagnosticsAndReportTests(unittest.TestCase):
    def test_classifies_only_from_structured_failure_metadata(self):
        result = classify_failure({"error_type": "ModuleNotFoundError", "failure_code": "dependency_missing"})
        self.assertEqual(result["root_cause_code"], "dependency_failure")
        self.assertEqual(result["confidence"], "high")

    def test_report_excludes_raw_hypotheses_and_personal_data(self):
        report = build_report(
            {"fingerprint": "a" * 64, "source": "github-actions", "workflow": "ai-gate", "test": "qa/example.test.js"},
            {"root_cause_code": "contract_regression"},
            [{"strategy": "minimal_patch", "outcome": "failed", "hypothesis": "patient Jane Doe user@example.com"}],
            [{"check": "node-tests", "passed": True}],
            {"action": "rollback_isolated_change"},
            "fixed_and_verified",
        )
        serialized = str(report)
        self.assertNotIn("Jane Doe", serialized)
        self.assertNotIn("user@example.com", serialized)
        self.assertFalse(report["human_approval_required"])
        self.assertEqual(report["final_status"], "fixed_and_verified")


class PatchPolicyTests(unittest.TestCase):
    def patch(self, path, body="@@ -1 +1 @@\n-old\n+new\n", old_path=None, new_path=None):
        old_path = old_path or path
        new_path = new_path or path
        return f"diff --git a/{old_path} b/{new_path}\n--- a/{old_path}\n+++ b/{new_path}\n" + body

    def new_file_patch(self, path, body="@@ -0,0 +1 @@\n+new\n"):
        return f"diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n" + body

    def test_allows_small_reversible_ai_patch_and_exact_contract_document(self):
        result = validate_patch(self.patch("server/ai/provider-adapter.js") + self.patch("docs/AZAAD_AI_OPERATING_SYSTEM_2026-08-15.md"))
        self.assertTrue(result["allowed"])
        self.assertEqual(result["file_count"], 2)

    def test_rejects_all_qa_file_changes(self):
        self.assertFalse(validate_patch(self.patch("qa/existing.test.js"))["allowed"])
        self.assertFalse(validate_patch(self.new_file_patch("qa/new.test.py"))["allowed"])
        self.assertFalse(validate_patch(self.new_file_patch("qa/ai-operating-system-gate.py"))["allowed"])

    def test_rejects_auth_rbac_patient_and_production_data_paths(self):
        denied = ["migrations/20261220_patient.sql", "server/ai/capability-registry.js", "server/api/platform-patient-assistant.js", "api/_staff-admin.js", "server/auth/session.js", ".env.production"]
        for path in denied:
            with self.subTest(path=path):
                self.assertFalse(validate_patch(self.patch(path))["allowed"])

    def test_rejects_path_traversal_and_mismatched_patch_paths(self):
        self.assertFalse(validate_patch(self.patch("../../etc/passwd"))["allowed"])
        self.assertFalse(validate_patch(self.patch("qa/a.py", old_path="qa/a.py", new_path="docs/b.md"))["allowed"])

    def test_rejects_deletions_renames_binary_and_secret_material(self):
        deletion = "diff --git a/qa/a.py b/qa/a.py\n--- a/qa/a.py\n+++ /dev/null\n@@ -1 +0,0 @@\n-secret\n"
        rename = "diff --git a/qa/a.py b/qa/b.py\nsimilarity index 100%\nrename from qa/a.py\nrename to qa/b.py\n"
        binary = "diff --git a/qa/a.bin b/qa/a.bin\nGIT binary patch\n"
        secret = self.patch("server/ai/provider-adapter.js", "@@ -1 +1 @@\n-old\n+AIza0123456789012345678901234567890123\n")
        for candidate in (deletion, rename, binary, secret):
            self.assertFalse(validate_patch(candidate)["allowed"])

    def test_rejects_more_than_five_files_or_oversized_patch(self):
        too_many = "".join(self.new_file_patch(f"qa/test-{i}.py") for i in range(6))
        too_large = self.patch("server/ai/provider-adapter.js", "@@ -1 +1 @@\n-old\n+" + ("x" * 70000) + "\n")
        self.assertFalse(validate_patch(too_many)["allowed"])
        self.assertFalse(validate_patch(too_large)["allowed"])

    def test_rejects_empty_or_malformed_patch(self):
        self.assertFalse(validate_patch("")["allowed"])
        self.assertFalse(validate_patch("not a git diff")["allowed"])


if __name__ == "__main__":
    unittest.main()
