import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "engineering-agent"))

from event_policy import evaluate_workflow_event, select_context_files, repair_branch_name
from gemini_repair import generate_patch
from runner import build_repair_plan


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



class FakeResponse:
    def __init__(self, payload):
        self.payload = payload
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False
    def read(self):
        import json
        return json.dumps(self.payload).encode("utf-8")


class GeminiRepairAdapterTests(unittest.TestCase):
    def enabled_env(self):
        return {
            "GEMINI_API_KEY": "fake-test-key",
            "GEMINI_AI_ENABLED": "true",
            "GEMINI_FREE_TIER_CONFIRMED": "true",
            "GEMINI_BILLING_DISABLED": "true",
        }

    def test_disabled_without_explicit_free_tier_guards(self):
        calls = []
        result = generate_patch(
            {"workflow": "Azaad AI Operating System Gate", "failed_step": "Validate Gemini provider privacy and free-tier boundary"},
            {"server/ai/provider-adapter.js": "export const x = 1;"},
            "minimal_patch",
            env={"GEMINI_API_KEY": "fake-test-key"},
            opener=lambda *args, **kwargs: calls.append(args),
        )
        self.assertEqual(result["status"], "disabled")
        self.assertEqual(calls, [])

    def test_sends_only_allowlisted_code_and_safe_incident_metadata(self):
        patch_text = "diff --git a/server/ai/provider-adapter.js b/server/ai/provider-adapter.js\n--- a/server/ai/provider-adapter.js\n+++ b/server/ai/provider-adapter.js\n@@ -1 +1 @@\n-old\n+new\n"
        payload = {"steps": [{"type": "model_output", "content": [{"type": "text", "text": __import__("json").dumps({"patch": patch_text, "summary": "Corrects a bounded provider response validation issue."})}]}]}
        captured = {}
        def opener(request, timeout):
            captured["url"] = request.full_url
            captured["headers"] = dict(request.header_items())
            captured["body"] = request.data.decode("utf-8")
            return FakeResponse(payload)
        result = generate_patch(
            {"workflow": "Azaad AI Operating System Gate", "failed_step": "Validate Gemini provider privacy and free-tier boundary", "error_message": "patient Jane Doe"},
            {"server/ai/provider-adapter.js": "export const safe = true;"},
            "minimal_patch",
            env=self.enabled_env(),
            opener=opener,
        )
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["patch"], patch_text)
        self.assertIn("generativelanguage.googleapis.com/v1beta/interactions", captured["url"])
        self.assertNotIn("patient Jane Doe", captured["body"])
        self.assertNotIn("error_message", captured["body"])
        self.assertIn("x-goog-api-key", {key.lower() for key in captured["headers"]})

    def test_rejects_unsafe_patch_and_provider_failures(self):
        unsafe_patch = "diff --git a/server/api/platform-ai-insights.js b/server/api/platform-ai-insights.js\n--- a/server/api/platform-ai-insights.js\n+++ b/server/api/platform-ai-insights.js\n@@ -1 +1 @@\n-old\n+new\n"
        payload = {"steps": [{"type": "model_output", "content": [{"type": "text", "text": __import__("json").dumps({"patch": unsafe_patch, "summary": "A bounded repair."})}]}]}
        result = generate_patch(
            {"workflow": "Azaad AI Operating System Gate", "failed_step": "Validate Gemini provider privacy and free-tier boundary"},
            {"server/ai/provider-adapter.js": "export const safe = true;"},
            "minimal_patch",
            env=self.enabled_env(),
            opener=lambda *args, **kwargs: FakeResponse(payload),
        )
        self.assertEqual(result["status"], "rejected")
        unprovided_context_patch = "diff --git a/ai-operating-center.js b/ai-operating-center.js\\n--- a/ai-operating-center.js\\n+++ b/ai-operating-center.js\\n@@ -1 +1 @@\\n-old\\n+new\\n"
        unprovided_payload = {"steps": [{"type": "model_output", "content": [{"type": "text", "text": __import__("json").dumps({"patch": unprovided_context_patch, "summary": "A bounded repair."})}]}]}
        unprovided = generate_patch(
            {"workflow": "Azaad AI Operating System Gate"},
            {"server/ai/provider-adapter.js": "export const safe = true;"},
            "minimal_patch",
            env=self.enabled_env(),
            opener=lambda *args, **kwargs: FakeResponse(unprovided_payload),
        )
        self.assertEqual(unprovided["status"], "rejected")
        self.assertEqual(unprovided["reason"], "patch_path_not_in_provided_context")
        failed = generate_patch(
            {"workflow": "Azaad AI Operating System Gate", "failed_step": "Validate Gemini provider privacy and free-tier boundary"},
            {"server/ai/provider-adapter.js": "export const safe = true;"},
            "minimal_patch",
            env=self.enabled_env(),
            opener=lambda *args, **kwargs: (_ for _ in ()).throw(OSError("provider offline")),
        )
        self.assertEqual(failed["status"], "unavailable")


class RepairPlanTests(unittest.TestCase):
    def test_plan_uses_only_allowlisted_step_metadata_and_safe_context(self):
        candidate = event()
        jobs = [{
            "job": "AI Operating System Gate",
            "step": "Validate Gemini provider privacy and free-tier boundary",
            "error_message": "patient Jane Doe should never be copied",
        }]
        plan = build_repair_plan(candidate, jobs, "magdy4287-beep/-azaad-clinic-website")
        self.assertEqual(plan["status"], "ready")
        self.assertEqual(plan["context_files"], ["server/ai/provider-adapter.js"])
        self.assertNotIn("error_message", plan["incident"])
        self.assertNotIn("Jane Doe", json.dumps(plan["incident"]))

if __name__ == "__main__":
    unittest.main()
