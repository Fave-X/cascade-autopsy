"""Verifiable API receipts with SHA-256 digests and key-free curl commands."""

from __future__ import annotations

import hashlib
import json
import urllib.parse
from typing import Any

from .models import Receipt

CMC_BASE = "https://pro-api.coinmarketcap.com"


def build_curl(endpoint: str, params: dict[str, Any]) -> str:
    """Build a runnable curl command using $CMC_API_KEY (never an embedded secret)."""
    query = urllib.parse.urlencode(params) if params else ""
    url = f"{CMC_BASE}{endpoint}" + (f"?{query}" if query else "")
    return f'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "{url}"'


def make_receipt(
    *,
    receipt_id: str,
    endpoint: str,
    params: dict[str, Any],
    captured_at: str,
    credit_count: int,
    raw_response: Any,
    source_file: str,
) -> Receipt:
    """Create a deterministic SHA-256 receipt for a raw CMC API response."""
    canonical = json.dumps(raw_response, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return Receipt(
        receipt_id=receipt_id,
        endpoint=endpoint,
        params=dict(params),
        captured_at=captured_at,
        credit_count=int(credit_count or 0),
        sha256=digest,
        source_file=source_file,
        curl=build_curl(endpoint, params),
    )
