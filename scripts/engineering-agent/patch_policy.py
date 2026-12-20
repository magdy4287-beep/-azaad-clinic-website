"""Strict allowlist for model-generated patches before they touch an isolated worktree."""
from __future__ import annotations

import re
from pathlib import PurePosixPath

MAX_PATCH_BYTES = 64 * 1024
MAX_FILES = 5
_ALLOWED_EXACT = {
    "ai-operating-center.js",
    "server/ai/provider-adapter.js",
    "server/ai/patient-assistant-public-answer.js",
}
_ALLOWED_PREFIXES = ("qa/", "docs/")
_ALLOWED_SUFFIXES = (".js", ".mjs", ".py", ".md")
_SECRET_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"(?i)Bearer\s+[A-Za-z0-9._~+/-]{16,}"),
)
_PRIVATE_DATA_MARKERS = (
    "patient_id",
    "patient_name",
    "medical_record",
    "invoice_id",
    "clinic_patients",
    "clinic_invoices",
    "clinic_payments",
    "clinic_clinical_visits",
)
_FORBIDDEN_OPERATIONS = re.compile(
    r"(?i)\b(?:DROP\s+TABLE|ALTER\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM|UPDATE\s+public\.clinic_)\b"
)


def _allowed_path(path_text: str) -> bool:
    if not path_text or "\\" in path_text or path_text.startswith("/"):
        return False
    path = PurePosixPath(path_text)
    if ".." in path.parts or "." in path.parts:
        return False
    if path_text in _ALLOWED_EXACT:
        return True
    if not path_text.endswith(_ALLOWED_SUFFIXES):
        return False
    return any(path_text.startswith(prefix) for prefix in _ALLOWED_PREFIXES)


def validate_patch(patch_text: str) -> dict:
    if not isinstance(patch_text, str) or not patch_text.strip():
        return {"allowed": False, "reason": "empty_patch", "paths": [], "file_count": 0, "bytes": 0}

    size = len(patch_text.encode("utf-8"))
    if size > MAX_PATCH_BYTES:
        return {"allowed": False, "reason": "patch_too_large", "paths": [], "file_count": 0, "bytes": size}

    if "GIT binary patch" in patch_text or "Binary files " in patch_text:
        return {"allowed": False, "reason": "binary_patch_not_allowed", "paths": [], "file_count": 0, "bytes": size}
    if re.search(r"(?m)^rename (?:from|to) ", patch_text):
        return {"allowed": False, "reason": "rename_not_allowed", "paths": [], "file_count": 0, "bytes": size}
    if re.search(r"(?m)^\+\+\+ /dev/null$", patch_text):
        return {"allowed": False, "reason": "deletion_not_allowed", "paths": [], "file_count": 0, "bytes": size}
    if any(pattern.search(patch_text) for pattern in _SECRET_PATTERNS):
        return {"allowed": False, "reason": "secret_material_detected", "paths": [], "file_count": 0, "bytes": size}
    if any(marker in patch_text.lower() for marker in _PRIVATE_DATA_MARKERS):
        return {"allowed": False, "reason": "private_patient_or_billing_data_marker", "paths": [], "file_count": 0, "bytes": size}
    if _FORBIDDEN_OPERATIONS.search(patch_text):
        return {"allowed": False, "reason": "production_data_operation_detected", "paths": [], "file_count": 0, "bytes": size}

    headers = re.findall(r"(?m)^diff --git a/(.+?) b/(.+?)$", patch_text)
    if not headers:
        return {"allowed": False, "reason": "malformed_unified_diff", "paths": [], "file_count": 0, "bytes": size}
    if len(headers) > MAX_FILES:
        return {"allowed": False, "reason": "too_many_files", "paths": [], "file_count": len(headers), "bytes": size}

    paths = []
    blocks = [block for block in re.split(r"(?m)(?=^diff --git )", patch_text) if block.strip()]
    for block, (old_path, new_path) in zip(blocks, headers):
        if old_path != new_path:
            return {"allowed": False, "reason": "rename_or_path_mismatch", "paths": paths, "file_count": len(headers), "bytes": size}
        if not _allowed_path(new_path):
            return {"allowed": False, "reason": "path_outside_repair_allowlist", "paths": paths + [new_path], "file_count": len(headers), "bytes": size}
        if new_path.startswith("qa/"):
            if not new_path.endswith((".test.js", ".test.py", ".spec.js")) or not re.search(r"(?m)^--- /dev/null$", block):
                return {"allowed": False, "reason": "only_new_test_files_may_be_added", "paths": paths + [new_path], "file_count": len(headers), "bytes": size}
        paths.append(new_path)

    return {
        "allowed": True,
        "reason": "allowlisted_isolated_code_patch",
        "paths": paths,
        "file_count": len(paths),
        "bytes": size,
    }
