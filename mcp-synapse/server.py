"""Synapse MCP server for the new server.

Read-only by default. Writes require MCP_ALLOW_WRITES=1.
Single source of truth: ../data/synapse-unified-registry.json (no siloed copies).
Test records: Persian name must contain the word for test and must not
contain the forbidden word. Print preview and SMS are never invoked.
"""
import hmac
import json
import os
from pathlib import Path

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings

_allowed_hosts = [h.strip() for h in os.environ.get("MCP_ALLOWED_HOSTS", "127.0.0.1:*,localhost:*").split(",") if h.strip()]
mcp = FastMCP(
    "synapse",
    host=os.environ.get("MCP_HOST", "127.0.0.1"),
    port=int(os.environ.get("MCP_PORT", "8765")),
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=_allowed_hosts,
        allowed_origins=[f"https://{h}" for h in _allowed_hosts],
    ),
)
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


# --- OAuth 2.1 authorization server (MCP authorization spec) ---
# Gemini (and other MCP clients) require standard OAuth: RFC 9728 protected
# resource metadata, RFC 8414 authorization server metadata, RFC 7591 dynamic
# client registration, authorization code + PKCE S256 (RFC 7636), RFC 8707
# resource parameter, refresh tokens. The resource owner approves access on
# the authorize page with the owner access key (MCP_OAUTH_OWNER_PASSWORD,
# falling back to MCP_BEARER_TOKEN); the key itself never leaves the server.
import asyncio
import base64
import hashlib
import html as _html
import secrets
import time
from urllib.parse import parse_qs, urlencode, urlparse

ISSUER = os.environ.get("MCP_ISSUER", "https://hssn.kdns.fr").rstrip("/")
RESOURCE = os.environ.get("MCP_RESOURCE", ISSUER + "/mcp").rstrip("/")
SCOPES = ["mcp:read", "offline_access"]
ACCESS_TTL = 3600
CODE_TTL = 600
STORE_PATH = Path(os.environ.get(
    "MCP_OAUTH_STORE",
    Path.home() / ".config" / "synapse-mcp" / "oauth.json"))


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class OAuthStore:
    def __init__(self):
        self.data = {"clients": {}, "codes": {}, "access": {}, "refresh": {}}
        try:
            loaded = json.loads(STORE_PATH.read_text(encoding="utf-8"))
            for key in self.data:
                if isinstance(loaded.get(key), dict):
                    self.data[key] = loaded[key]
        except Exception:
            pass

    def save(self):
        now = time.time()
        for section in ("codes", "access"):
            self.data[section] = {k: v for k, v in self.data[section].items()
                                  if v.get("exp", 0) > now}
        STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp = STORE_PATH.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data), encoding="utf-8")
        os.chmod(tmp, 0o600)
        tmp.replace(STORE_PATH)


_store = OAuthStore()


async def _send_json(send, status, obj, extra_headers=None):
    body = json.dumps(obj).encode()
    headers = [(b"content-type", b"application/json"),
               (b"content-length", str(len(body)).encode()),
               (b"cache-control", b"no-store"),
               (b"access-control-allow-origin", b"*")]
    for k, v in (extra_headers or []):
        headers.append((k.encode(), v.encode()))
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})


async def _send_html(send, status, text):
    body = text.encode("utf-8")
    await send({"type": "http.response.start", "status": status, "headers": [
        (b"content-type", b"text/html; charset=utf-8"),
        (b"content-length", str(len(body)).encode()),
        (b"cache-control", b"no-store"),
        (b"content-security-policy",
         b"default-src 'self'; style-src 'unsafe-inline'; form-action 'self' https://oauth-redirect.googleusercontent.com; frame-ancestors 'self'"),]})
    await send({"type": "http.response.body", "body": body})


async def _redirect(send, location):
    await send({"type": "http.response.start", "status": 302, "headers": [
        (b"location", location.encode()), (b"cache-control", b"no-store"),
        (b"content-security-policy",
         b"default-src 'self'; style-src 'unsafe-inline'; form-action 'self' https://oauth-redirect.googleusercontent.com; frame-ancestors 'self'"),
        (b"content-length", b"0")]})
    await send({"type": "http.response.body", "body": b""})


async def _read_body(receive):
    chunks = []
    while True:
        msg = await receive()
        if msg["type"] == "http.request":
            chunks.append(msg.get("body", b""))
            if not msg.get("more_body"):
                break
        elif msg["type"] == "http.disconnect":
            break
    return b"".join(chunks)


def _valid_redirect(uri: str) -> bool:
    try:
        u = urlparse(uri)
    except Exception:
        return False
    if u.fragment:
        return False
    if u.scheme == "https" and u.hostname:
        return True
    return u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1", "::1")


def _resource_ok(value: str) -> bool:
    return not value or value.rstrip("/") in (RESOURCE, ISSUER)


class OAuthMiddleware:
    """OAuth endpoints + Bearer check (OAuth access token or legacy key)."""

    def __init__(self, app):
        self.app = app
        self.legacy = os.environ.get("MCP_BEARER_TOKEN", "")
        self.owner_key = os.environ.get("MCP_OAUTH_OWNER_PASSWORD", "") or self.legacy

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if len(path) > 1:
            path = path.rstrip("/")
        if path in ("/.well-known/oauth-authorization-server/mcp",
                    "/.well-known/openid-configuration/mcp"):
            path = "/.well-known/oauth-authorization-server"
        method = scope.get("method", "GET")
        if method == "OPTIONS" and (path.startswith("/oauth/") or path.startswith("/.well-known/")):
            await send({"type": "http.response.start", "status": 204, "headers": [
                (b"access-control-allow-origin", b"*"),
                (b"access-control-allow-methods", b"GET, POST, OPTIONS"),
                (b"access-control-allow-headers", b"authorization, content-type"),
                (b"content-length", b"0")]})
            await send({"type": "http.response.body", "body": b""})
            return
        if path in ("/.well-known/oauth-protected-resource",
                    "/.well-known/oauth-protected-resource/mcp"):
            await _send_json(send, 200, {
                "resource": RESOURCE,
                "authorization_servers": [ISSUER],
                "scopes_supported": SCOPES,
                "bearer_methods_supported": ["header"],
                "resource_name": "Synapse MCP",
            })
            return
        if path in ("/.well-known/oauth-authorization-server",
                    "/.well-known/openid-configuration"):
            await _send_json(send, 200, {
                "issuer": ISSUER,
                "authorization_endpoint": ISSUER + "/oauth/authorize",
                "token_endpoint": ISSUER + "/oauth/token",
                "registration_endpoint": ISSUER + "/oauth/register",
                "response_types_supported": ["code"],
                "grant_types_supported": ["authorization_code", "refresh_token"],
                "code_challenge_methods_supported": ["S256"],
                "token_endpoint_auth_methods_supported":
                    ["none", "client_secret_post", "client_secret_basic"],
                "scopes_supported": SCOPES,
                "authorization_response_iss_parameter_supported": True,
            })
            return
        if path == "/oauth/register" and method == "POST":
            await self._register(receive, send)
            return
        if path == "/oauth/authorize" and method in ("GET", "POST"):
            await self._authorize(scope, receive, send, method)
            return
        if path == "/oauth/token" and method == "POST":
            await self._token(scope, receive, send)
            return
        if path == "/mcp" or path.startswith("/mcp/"):
            if self._authorized(scope):
                await self.app(scope, receive, send)
            else:
                await _send_json(send, 401, {"error": "unauthorized"}, [
                    ("www-authenticate",
                     'Bearer resource_metadata="%s/.well-known/oauth-protected-resource/mcp", scope="mcp:read"' % ISSUER)])
            return
        await self.app(scope, receive, send)

    def _authorized(self, scope) -> bool:
        headers = dict(scope.get("headers") or [])
        provided = headers.get(b"authorization", b"").decode("latin-1")
        if not provided.startswith("Bearer "):
            return False
        token = provided[7:].strip()
        if self.legacy and hmac.compare_digest(token, self.legacy):
            return True
        record = _store.data["access"].get(_hash(token))
        return bool(record and record.get("exp", 0) > time.time())

    async def _register(self, receive, send):
        try:
            req = json.loads((await _read_body(receive)) or b"{}")
        except Exception:
            await _send_json(send, 400, {"error": "invalid_client_metadata"})
            return
        redirect_uris = req.get("redirect_uris") or []
        if not redirect_uris or not all(isinstance(u, str) and _valid_redirect(u)
                                        for u in redirect_uris):
            await _send_json(send, 400, {"error": "invalid_redirect_uri"})
            return
        auth_method = req.get("token_endpoint_auth_method") or "none"
        if auth_method not in ("none", "client_secret_post", "client_secret_basic"):
            auth_method = "none"
        client_id = secrets.token_urlsafe(24)
        client = {
            "redirect_uris": redirect_uris,
            "client_name": str(req.get("client_name") or "MCP client")[:120],
            "token_endpoint_auth_method": auth_method,
            "created": int(time.time()),
        }
        secret = ""
        if auth_method != "none":
            secret = secrets.token_urlsafe(32)
            client["secret_hash"] = _hash(secret)
        _store.data["clients"][client_id] = client
        _store.save()
        resp = {
            "client_id": client_id,
            "client_id_issued_at": client["created"],
            "redirect_uris": redirect_uris,
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": auth_method,
            "client_name": client["client_name"],
            "scope": " ".join(SCOPES),
        }
        if secret:
            resp["client_secret"] = secret
            resp["client_secret_expires_at"] = 0
        await _send_json(send, 201, resp)

    def _authorize_params(self, params):
        client_id = params.get("client_id", "")
        client = _store.data["clients"].get(client_id)
        redirect_uri = params.get("redirect_uri", "")
        if not client:
            return None, "unknown client"
        if redirect_uri not in client["redirect_uris"]:
            return None, "redirect_uri mismatch"
        if params.get("response_type", "code") != "code":
            return None, "response_type must be code"
        if not params.get("code_challenge") or \
                params.get("code_challenge_method", "S256") != "S256":
            return None, "PKCE S256 required"
        if not _resource_ok(params.get("resource", "")):
            return None, "invalid resource"
        return client, ""

    async def _authorize(self, scope, receive, send, method):
        if method == "GET":
            qs = parse_qs(scope.get("query_string", b"").decode())
            params = {k: v[0] for k, v in qs.items()}
            client, err = self._authorize_params(params)
            if err:
                await _send_html(send, 400, "<h1>OAuth error</h1><p>%s</p>" % _html.escape(err))
                return
            hidden = "".join(
                '<input type="hidden" name="%s" value="%s">' % (_html.escape(k, quote=True),
                                                                _html.escape(v, quote=True))
                for k, v in params.items())
            page = """<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>اتصال سیناپس</title></head>
<body style="font-family:sans-serif;max-width:420px;margin:8vh auto;padding:24px">
<h2>اتصال به MCP سیناپس</h2>
<p>برنامه «%s» می‌خواهد به سیناپس وصل شود. برای تأیید، کلید دسترسی مالک را وارد کنید.</p>
<form method="post" action="/oauth/authorize">%s
<input type="password" name="owner_key" autocomplete="current-password" required
 style="width:100%%;padding:12px;margin:12px 0;box-sizing:border-box" placeholder="کلید دسترسی">
<button type="submit" style="width:100%%;padding:12px">تأیید اتصال</button>
</form></body></html>""" % (_html.escape(client["client_name"]), hidden)
            await _send_html(send, 200, page)
            return
        body = (await _read_body(receive)).decode("utf-8", "replace")
        params = {k: v[0] for k, v in parse_qs(body).items()}
        client, err = self._authorize_params(params)
        if err:
            await _send_html(send, 400, "<h1>OAuth error</h1><p>%s</p>" % _html.escape(err))
            return
        if not self.owner_key or not hmac.compare_digest(params.get("owner_key", ""), self.owner_key):
            await asyncio.sleep(1)
            await _send_html(send, 401, "<h1>کلید نادرست است</h1><p>دوباره تلاش کنید.</p>")
            return
        code = secrets.token_urlsafe(32)
        _store.data["codes"][_hash(code)] = {
            "client_id": params["client_id"],
            "redirect_uri": params["redirect_uri"],
            "code_challenge": params["code_challenge"],
            "scope": " ".join(SCOPES),
            "resource": params.get("resource", RESOURCE),
            "exp": time.time() + CODE_TTL,
        }
        _store.save()
        query = {"code": code, "iss": ISSUER}
        if params.get("state"):
            query["state"] = params["state"]
        sep = "&" if "?" in params["redirect_uri"] else "?"
        await _redirect(send, params["redirect_uri"] + sep + urlencode(query))

    def _client_auth(self, scope, params):
        headers = dict(scope.get("headers") or [])
        auth = headers.get(b"authorization", b"").decode("latin-1")
        client_id = params.get("client_id", "")
        secret = params.get("client_secret", "")
        if auth.startswith("Basic "):
            try:
                decoded = base64.b64decode(auth[6:]).decode()
                client_id, _, secret = decoded.partition(":")
            except Exception:
                return None
        client = _store.data["clients"].get(client_id)
        if not client:
            return None
        if client.get("secret_hash"):
            if not secret or not hmac.compare_digest(_hash(secret), client["secret_hash"]):
                return None
        return client_id, client

    def _issue_tokens(self, client_id, scope_value, refresh_token=None):
        access = secrets.token_urlsafe(32)
        _store.data["access"][_hash(access)] = {
            "client_id": client_id, "scope": scope_value,
            "exp": time.time() + ACCESS_TTL}
        if refresh_token is None:
            refresh_token = secrets.token_urlsafe(32)
            _store.data["refresh"][_hash(refresh_token)] = {
                "client_id": client_id, "scope": scope_value,
                "created": int(time.time())}
        _store.save()
        return {"access_token": access, "token_type": "Bearer",
                "expires_in": ACCESS_TTL, "refresh_token": refresh_token,
                "scope": scope_value}

    async def _token(self, scope, receive, send):
        body = (await _read_body(receive)).decode("utf-8", "replace")
        params = {k: v[0] for k, v in parse_qs(body).items()}
        auth = self._client_auth(scope, params)
        if not auth:
            await _send_json(send, 401, {"error": "invalid_client"})
            return
        client_id, _client = auth
        grant = params.get("grant_type", "")
        if not _resource_ok(params.get("resource", "")):
            await _send_json(send, 400, {"error": "invalid_target"})
            return
        if grant == "authorization_code":
            record = _store.data["codes"].pop(_hash(params.get("code", "")), None)
            _store.save()
            if not record or record["exp"] < time.time() or record["client_id"] != client_id:
                await _send_json(send, 400, {"error": "invalid_grant"})
                return
            if params.get("redirect_uri", "") != record["redirect_uri"]:
                await _send_json(send, 400, {"error": "invalid_grant"})
                return
            verifier = params.get("code_verifier", "")
            challenge = base64.urlsafe_b64encode(
                hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
            if not verifier or not hmac.compare_digest(challenge, record["code_challenge"]):
                await _send_json(send, 400, {"error": "invalid_grant"})
                return
            await _send_json(send, 200, self._issue_tokens(client_id, record["scope"]))
            return
        if grant == "refresh_token":
            presented = params.get("refresh_token", "")
            record = _store.data["refresh"].get(_hash(presented))
            if not record or record["client_id"] != client_id:
                await _send_json(send, 400, {"error": "invalid_grant"})
                return
            # Non-rotating refresh token (Gemini/Google requirement).
            await _send_json(send, 200, self._issue_tokens(
                client_id, record["scope"], refresh_token=presented))
            return
        await _send_json(send, 400, {"error": "unsupported_grant_type"})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        OAuthMiddleware(mcp.streamable_http_app()),
        host=os.environ.get("MCP_HOST", "127.0.0.1"),
        port=int(os.environ.get("MCP_PORT", "8765")),
        log_level="info",
    )
