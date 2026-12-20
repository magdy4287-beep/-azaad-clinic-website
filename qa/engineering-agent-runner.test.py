import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "engineering-agent"))

from event_policy import evaluate_workflow_event, select_context_files, repair_branch_name


def event(**overrides):
    workflow = {
        "name": "Azaad AI Operating System Gate",
        "conclusion": "failure",
        "event": "push",
        "head_branch": "main",
        "head_sha": "a" * 40,
        "run_id": 12345,
        "head_repository": {"full_name": "magdy4287-beep/-azaad-clinic-website"},
    }
    workflow.update(overrides)
    return {
        "repository": {"full_name": "magdy4287-beep/-azaad-clinic-website"},
        "workflow_run": workflow,
    }


class WorkflowEventPolicyTests(unittest.TestCase):
    def test_accepts_only_failed_allowlisted_main_repo_pushes(self):
        result = evaluate_workflow_event(event(), "magdy4287-beep/-azaad-clinic-website")
        self.assertTrue(result["eligible"])
        self.assertEqual(result["head_sha"], "a" * 40)

    def test_rejects_pull_request_fork_success_and_unknown_workflows(self):
        cases = [
            event(event="pull_request"),
            event(head_branch="feature/untrusted"),
            event(head_repository={"full_name": "attacker/fork"}),
            event(conclusion="success"),
            event(name="Unknown workflow"),
        ]
        for candidate in cases:
            with self.subTest(candidate=candidate):
                self.assertFalse(evaluate_workflow_event(candidate, "magdy4287-beep/-azaad-clinic-website")["eligible"])

    def test_maps_only_known_failure_steps_to_safe_source_files(self):
        result = select_context_files(
            "Azaad AI Operating System Gate",
            ["Validate AI operating contract", "Validate Gemini provider privacy and free-tier boundary"],
        )
        self.assertEqual(result["files"], [
            "docs/AZAAD_AI_OPERATING_SYSTEM_2026-08-15.md",
            "server/ai/provider-adapter.js",
        ])

    def test_unknown_or_sensitive_failure_steps_stop_without_context(self):
        result = select_context_files(
            "Azaad AI Operating System Gate",
            ["Validate patient assistant private-document boundary", "Run patient assistant privacy and API tests"],
        )
        self.assertEqual(result["files"], [])
        self.assertEqual(result["reason"], "no_safe_context_mapping")

    def test_repair_branch_name_is_stable_and_short(self):
        one = repair_branch_name("a" * 64)
        two = repair_branch_name("a" * 64)
        self.assertEqual(one, two)
        self.assertTrue(one.startswith("ai-repair/"))
        self.assertLessEqual(len(one), 40)


if __name__ == "__main__":
    unittest.main()
