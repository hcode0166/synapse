"""Synapse MCP server for the new server.

Read-only by default. Writes require MCP_ALLOW_WRITES=1.
Single source of truth: ../data/synapse-unified-registry.json (no siloed copies).
Test records: Persian name must contain the word for test and must not
contain the forbidden word. Print preview and SMS are never invoked.
"""
import json
import os
from pathlib import Path

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("synapse", host=os.environ.get("MCP_HOST", "127.0.0.1"), port=int(os.environ.get("MCP_PORT", "8765")))
BASE_URL = os.environ.get("SYNAPSE_BASE_URL", "").rstrip("/")
TOKEN = os.environ.get("SYNAPSE_API_TOKEN", "")
ALLOW_WRITES = os.environ.get("MCP_ALLOW_WRITES", "0") == "1"
BASELINE_PATH = Path(os.environ.get("GEN6_BASELINE_PATH", Path(__file__).with_name("gen6-baseline.json")))
REGISTRY_PATH = Path(os.environ.get("SYNAPSE_REGISTRY_PATH", Path(__file__).resolve().parent.parent / "data" / "synapse-unified-registry.json"))
TEST_WORD = "\u062a\u0633\u062a"
FORBIDDEN_WORD = "\u0645\u06cc\u0648\u0632"


def load_baseline() -> dict:
    return json.loads(BASELINE_PATH.read_text(encoding="utf-8"))


def load_registry() -> dict:
    return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))


@mcp.tool()
def synapse_health() -> dict:
    """Low-pressure reachability check for the Synapse API."""
    return {"base_url_configured": bool(BASE_URL), "token_configured": bool(TOKEN), "writes_enabled": ALLOW_WRITES, "registry_exists": REGISTRY_PATH.exists()}


@mcp.tool()
def synapse_registry_summary() -> dict:
    """Unified registry: totals definitions, roles, modules, phases, coverage."""
    data = load_registry()
    return {
        "totals_definitions": data.get("totals_definitions", []),
        "synapse_counts": data.get("synapse_counts", {}),
        "gen6_baseline": data.get("gen6_baseline", {}),
        "phases": data.get("phases", []),
        "coverage": data.get("coverage", {}),
    }


@mcp.tool()
def synapse_list_roles() -> list:
    """All 24 Synapse roles with QA verdicts, from the unified registry."""
    return load_registry().get("roles", [])


@mcp.tool()
def synapse_list_axes() -> dict:
    """Return Generation 6 main axes and sub-axes from the baseline file."""
    data = load_baseline()
    return {"axes": data.get("axes", []), "counts": data.get("counts", {})}


@mcp.tool()
def synapse_list_measures(axis_id: str = "", standard_id: str = "") -> list:
    """List measures, optionally filtered by axis or standard."""
    data = load_baseline()
    measures = data.get("measures", [])
    if axis_id:
        measures = [m for m in measures if m.get("axis_id") == axis_id]
    if standard_id:
        measures = [m for m in measures if m.get("standard_id") == standard_id]
    return measures


@mcp.tool()
def synapse_coverage(covered_measures: list[str] | None = None) -> dict:
    """Compute coverage vs the baseline (88 standards / 394 measures)."""
    data = load_baseline()
    counts = data.get("counts", {})
    total = int(counts.get("measures", 0))
    covered = len(set(covered_measures or []))
    remaining = [m.get("id") for m in data.get("measures", []) if m.get("id") not in set(covered_measures or [])]
    return {
        "total_measures": total,
        "covered_measures": covered,
        "coverage_percent": round(covered * 100 / total, 2) if total else 0,
        "remaining_measure_ids": remaining,
    }


@mcp.tool()
def synapse_create_test_record(name_fa: str, payload: dict | None = None) -> dict:
    """Create a test record. Persian name must contain the test word
    and must not contain the forbidden word. Disabled unless writes on."""
    if FORBIDDEN_WORD in name_fa:
        raise ValueError("Forbidden word in test name")
    if TEST_WORD not in name_fa:
        raise ValueError("Test name must contain the Persian test word")
    if not ALLOW_WRITES:
        return {"dry_run": True, "name_fa": name_fa, "payload_keys": list((payload or {}).keys())}
    # TODO on the new server: POST to {BASE_URL}/api/test-records with TOKEN.
    return {"created": False, "reason": "wire SYNAPSE_BASE_URL on the new server"}


@mcp.tool()
def synapse_backup_status() -> dict:
    """Read-only backup status from server configuration."""
    return {
        "backup_dir": os.environ.get("SYNAPSE_BACKUP_DIR", ""),
        "last_backup": os.environ.get("SYNAPSE_LAST_BACKUP", "not configured"),
    }


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
