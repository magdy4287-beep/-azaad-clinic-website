#!/usr/bin/env python3
"""Validate only Vercel function entrypoints declared in vercel.json.

Imported api/_*.js modules are bundled through includeFiles and are not
independent Vercel function entrypoints. Their contracts are covered by the
owning route/runtime gates, not by the Vercel handler-signature scan.
"""
from __future__ import annotations
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'vercel.json'
FAILURES = []
NODE_HANDLER_PATTERN = re.compile(
    r'export\s+default\s+async\s+function\s+\w*\s*\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)'
)
EDGE_HANDLER_PATTERN = re.compile(
    r'export\s+default\s+async\s+function\s+\w*\s*\(\s*request\s*\)'
)
EDGE_CONFIG_PATTERN = re.compile(r"runtime\s*:\s*['\"]edge['\"]")

entrypoints = []
if not CONFIG.is_file():
    FAILURES.append('vercel.json is missing')
else:
    try:
        config = json.loads(CONFIG.read_text(encoding='utf-8'))
        functions = config.get('functions')
        if not isinstance(functions, dict) or not functions:
            FAILURES.append('vercel.json must declare explicit function entrypoints')
        else:
            for pattern in functions:
                exact = ROOT / pattern
                matches = [exact] if exact.is_file() else sorted(ROOT.glob(pattern))
                if not matches:
                    FAILURES.append(f'vercel.json function entrypoint pattern has no files: {pattern}')
                entrypoints.extend(matches)
    except (json.JSONDecodeError, OSError) as error:
        FAILURES.append(f'vercel.json cannot be parsed: {error}')

if not entrypoints:
    FAILURES.append('no active Vercel function entrypoints resolved')

for path in entrypoints:
    if not path.is_file():
        FAILURES.append(f'configured function entrypoint is not a file: {path.relative_to(ROOT)}')
        continue
    text = path.read_text(encoding='utf-8', errors='replace')
    relative = path.relative_to(ROOT).as_posix()
    is_edge = bool(EDGE_CONFIG_PATTERN.search(text))
    if is_edge:
        if not EDGE_HANDLER_PATTERN.search(text):
            FAILURES.append(f'{relative}: Edge route missing Web Request handler signature')
        if re.search(r'\bnew\s+Request\s*\(', text):
            FAILURES.append(f'{relative}: unexpected nested Request constructor')
    else:
        if re.search(r'\bnew\s+Response\s*\(', text):
            FAILURES.append(f'{relative}: Web Response constructor in Node route')
        if re.search(r'\bnew\s+Request\s*\(', text):
            FAILURES.append(f'{relative}: Web Request constructor in Node route')
        if EDGE_HANDLER_PATTERN.search(text):
            FAILURES.append(f'{relative}: Vercel handler missing res parameter')
        if not NODE_HANDLER_PATTERN.search(text):
            FAILURES.append(f'{relative}: missing Vercel (req, res) handler signature')

print('AZAAD active Vercel API contract gate')
print(f'Configured Vercel function entrypoints scanned: {len(entrypoints)}')
for path in entrypoints:
    print(f'  - {path.relative_to(ROOT).as_posix()}')
if FAILURES:
    print('FAILURES:')
    for item in FAILURES:
        print(f'  - {item}')
    print(f'ACTIVE API CONTRACT FAILED: {len(FAILURES)} blocking finding(s)')
    sys.exit(1)
print('ACTIVE API CONTRACT PASSED')
