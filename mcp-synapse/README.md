# Synapse MCP for the new server

Prepared 2026-12-20. The old host hsssn.ir is intentionally untouched in this step.

## Purpose
Give Gemini (Chat/Task, Neon High) a stable MCP connector to the Synapse accreditation project so development can continue on the new server: read centers, axes, standards, measures and forms; compute Generation 6 coverage; create clearly-marked test records; and report progress after every change.

## Generation 6 baseline (verify against the full book PDF on the new server)
- 3 main axes
- 18 sub-axes
- 88 standards
- 394 measures (senjeh)

## Safety rules encoded in the server
- Test naming: Persian only, must contain the word "تست"; the word "میوز" is rejected.
- Never open print preview.
- Never send SMS.
- Read-only by default; writes require MCP_ALLOW_WRITES=1 and a backup note.
- No changes to other projects on the same server.
- Cycle: Muse tests, Gemini/Helium fix, Muse retests on server, push to GitHub only if retest passes.

## Run on the new server
1. Clone this repository.
2. `cd mcp-synapse && pip install -r requirements.txt`
3. Copy `.env.example` to `.env`; set `SYNAPSE_BASE_URL`, `SYNAPSE_API_TOKEN`, `GEN6_BASELINE_PATH=./gen6-baseline.json`.
4. Start: `python server.py` (streamable HTTP on MCP_HOST:MCP_PORT, default 127.0.0.1:8765).
5. In Gemini, add a custom connector pointing to `https://<new-server>/mcp` (or its tunnel URL), name it for Synapse, enable tools, and start a new chat so the tool list loads.

## Tools
- `synapse_health` - server and Synapse API reachability, low-pressure check.
- `synapse_list_axes` - main axes and sub-axes from the baseline.
- `synapse_list_measures` - measures with optional axis/standard filters.
- `synapse_coverage` - covered/total counts and percent vs the 88 standards / 394 measures baseline, plus remaining items.
- `synapse_create_test_record` - creates a test record only if the Persian name contains "تست" and does not contain "میوز".
- `synapse_backup_status` - reports last backup time/path from server config (read-only).

## Files
- `server.py` - MCP server (FastMCP).
- `gen6-baseline.json` - Generation 6 counts baseline; replace with the full book extraction on the new server.
- `requirements.txt`
- `.env.example`
