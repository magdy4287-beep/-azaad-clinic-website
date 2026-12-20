"""Allowlist for deterministic verification commands; shell execution is never used."""
from __future__ import annotations

import re
from pathlib import PurePosixPath

_SAFE_ARG = re.compile(r"^[A-Za-z0-9_./:=+-]+$")


def _safe_repo_path(value: str, suffixes: tuple[str, ...]) -> bool:
    path = PurePosixPath(value)
    return (
        not path.is_absolute()
        and ".." not in path.parts
        and value.startswith(("qa/", "server/", "api/", "scripts/", "docs/"))
        and value.endswith(suffixes)
    )


_SAFE_NODE_CHECK_EXACT = {"ai-operating-center.js"}


def validate_command(argv) -> dict:
    if not isinstance(argv, list) or not argv or not all(isinstance(item, str) for item in argv):
        return {"allowed": False, "reason": "argv_array_required"}
    if any(not _SAFE_ARG.fullmatch(item) for item in argv):
        return {"allowed": False, "reason": "unsafe_argument"}
    command = argv[0]

    if command == "node" and len(argv) >= 3 and argv[1] == "--test":
        if all(_safe_repo_path(item, (".test.js", ".spec.js")) for item in argv[2:]):
            return {"allowed": True, "reason": "allowlisted_node_tests"}

    if command == "node" and len(argv) >= 3 and argv[1] == "--check":
        if all(_safe_repo_path(item, (".js", ".mjs")) or item in _SAFE_NODE_CHECK_EXACT for item in argv[2:]):
            return {"allowed": True, "reason": "allowlisted_node_syntax_check"}

    if command == "python3" and len(argv) == 2 and _safe_repo_path(argv[1], (".py",)):
        return {"allowed": True, "reason": "allowlisted_python_check"}

    return {"allowed": False, "reason": "command_not_allowlisted"}
