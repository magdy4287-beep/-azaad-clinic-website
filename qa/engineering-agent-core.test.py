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

if __name__ == "__main__":
    unittest.main()
