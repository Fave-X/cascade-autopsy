"""Load timestamped snapshots and historical OHLCV files into domain objects."""

from __future__ import annotations

import json
import statistics
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .models import (
    AssetDerivsSummary,
    AssetLiquidation,
    Candle,
    ExchangeLiquidation,
    Receipt,
    SnapshotRecord,
    VenuePairSummary,
)
from .receipts import make_receipt


@dataclass(frozen=True)
class LoadedDataset:
    snapshots: list[SnapshotRecord]
    candles_by_symbol: dict[str, list[Candle]]
    asset_ids: dict[str, int]
    receipts: dict[str, Receipt]
    candle_receipt_by_symbol: dict[str, str]
    total_credits: int


def parse_v5_candles(raw_rows: list[list[Any]]) -> list[Candle]:
    """Parse CMC v5 OHLCV rows: [o, h, l, c, volume, mcap, t_open, t_high, t_low, t_close]."""
    candles: list[Candle] = []
    for row in raw_rows or []:
        if not isinstance(row, list) or len(row) < 7:
            continue
        candles.append(
            Candle(
                open=float(row[0]),
                high=float(row[1]),
                low=float(row[2]),
                close=float(row[3]),
                volume_24h=float(row[4] or 0.0),
                market_cap=float(row[5] or 0.0),
                t_open=str(row[6]),
                t_high=str(row[7]) if len(row) > 7 else "",
                t_low=str(row[8]) if len(row) > 8 else "",
                t_close=str(row[9]) if len(row) > 9 else str(row[6]),
            )
        )
    candles.sort(key=lambda c: c.t_open)
    return candles


def _parse_liquidations(call_obj: dict[str, Any], captured_at: str, receipt_id: str) -> dict[str, AssetLiquidation]:
    out: dict[str, AssetLiquidation] = {}
    items = ((call_obj.get("response") or {}).get("data") or {}).get("cryptocurrencies") or []
    for item in items:
        sym = str(item.get("symbol") or "").upper()
        quotes = item.get("quotes") or []
        if not sym or not quotes:
            continue
        q = quotes[0]
        out[sym] = AssetLiquidation(
            crypto_id=int(item.get("crypto_id") or 0),
            symbol=sym,
            captured_at=captured_at,
            total_1h=float(q.get("total_liquidations_1h") or 0.0),
            long_1h=float(q.get("long_liquidations_1h") or 0.0),
            short_1h=float(q.get("short_liquidations_1h") or 0.0),
            total_4h=float(q.get("total_liquidations_4h") or 0.0),
            long_4h=float(q.get("long_liquidations_4h") or 0.0),
            short_4h=float(q.get("short_liquidations_4h") or 0.0),
            total_24h=float(q.get("total_liquidations_24h") or 0.0),
            long_24h=float(q.get("long_liquidations_24h") or 0.0),
            short_24h=float(q.get("short_liquidations_24h") or 0.0),
            receipt_id=receipt_id,
        )
    return out


def _parse_derivs_pairs(
    symbol: str,
    crypto_id: int,
    call_obj: dict[str, Any],
    captured_at: str,
    receipt_id: str,
) -> AssetDerivsSummary | None:
    data = (call_obj.get("response") or {}).get("data")
    if not isinstance(data, dict):
        return None
    pairs = data.get("market_pairs") or []
    if not pairs:
        return None

    total_oi = 0.0
    funding_num = 0.0
    funding_den = 0.0
    bases: list[float] = []
    top_venue: str | None = None
    top_venue_oi = -1.0
    venue_rows: list[VenuePairSummary] = []

    for p in pairs:
        rq = (p.get("exchange_reported_quotes") or [{}])[0]
        nq = (p.get("quotes") or [{}])[0]
        oi = float(nq.get("open_interest") or rq.get("open_interest") or 0.0)
        vol = float(nq.get("volume_24h") or rq.get("volume_24h_quote") or 0.0)
        total_oi += oi
        ex_name = str((p.get("exchange") or {}).get("exchange_name") or "Unknown")

        if oi > top_venue_oi:
            top_venue_oi = oi
            top_venue = ex_name

        fr = rq.get("funding_rate")
        if fr is not None:
            weight = oi if oi > 0 else max(vol, 1.0)
            funding_num += float(fr) * weight
            funding_den += weight

        ib = rq.get("index_basis")
        if ib is not None:
            bases.append(float(ib))

        venue_rows.append(
            VenuePairSummary(
                exchange_name=ex_name,
                market_pair_symbol=str(p.get("market_pair_symbol") or f"{symbol}/PERP"),
                open_interest=round(oi, 2),
                volume_24h=round(vol, 2),
                funding_rate=float(fr) if fr is not None else None,
                index_basis=float(ib) if ib is not None else None,
            )
        )

    venue_rows.sort(key=lambda v: v.open_interest, reverse=True)

    return AssetDerivsSummary(
        crypto_id=crypto_id,
        symbol=symbol,
        captured_at=captured_at,
        pair_count=len(pairs),
        total_open_interest=total_oi,
        volume_weighted_funding=(funding_num / funding_den) if funding_den > 0 else None,
        median_index_basis=statistics.median(bases) if bases else None,
        top_venue=top_venue,
        receipt_id=receipt_id,
        top_venues=venue_rows[:6],
    )


def _parse_exchange_liquidations(
    call_obj: dict[str, Any], captured_at: str, receipt_id: str
) -> list[ExchangeLiquidation]:
    items = ((call_obj.get("response") or {}).get("data") or {}).get("exchanges") or []
    out: list[ExchangeLiquidation] = []
    for item in items:
        quotes = item.get("quotes") or []
        if not quotes:
            continue
        q = quotes[0]
        out.append(
            ExchangeLiquidation(
                exchange_id=int(item.get("exchange_id") or 0),
                name=str(item.get("name") or "Unknown"),
                slug=str(item.get("slug") or ""),
                captured_at=captured_at,
                total_1h=float(q.get("total_liquidations_1h") or 0.0),
                long_1h=float(q.get("long_liquidations_1h") or 0.0),
                short_1h=float(q.get("short_liquidations_1h") or 0.0),
                total_4h=float(q.get("total_liquidations_4h") or 0.0),
                long_4h=float(q.get("long_liquidations_4h") or 0.0),
                short_4h=float(q.get("short_liquidations_4h") or 0.0),
                total_24h=float(q.get("total_liquidations_24h") or 0.0),
                long_24h=float(q.get("long_liquidations_24h") or 0.0),
                short_24h=float(q.get("short_liquidations_24h") or 0.0),
                receipt_id=receipt_id,
            )
        )
    out.sort(key=lambda e: e.total_24h, reverse=True)
    return out


def load_snapshot_file(path: Path, root: Path | None = None) -> SnapshotRecord:
    raw = json.loads(path.read_text(encoding="utf-8"))
    captured_at = str(raw["captured_at"])
    rel = str(path.relative_to(root)) if root and path.is_relative_to(root) else path.name
    stamp = path.stem
    calls = raw.get("calls") or {}
    receipts: dict[str, Receipt] = {}

    for call_name, call_obj in calls.items():
        if not isinstance(call_obj, dict) or call_obj.get("http") != 200:
            continue
        req = call_obj.get("request") or {}
        rid = f"{stamp}:{call_name}"
        receipts[rid] = make_receipt(
            receipt_id=rid,
            endpoint=str(req.get("endpoint") or ""),
            params=dict(req.get("params") or {}),
            captured_at=captured_at,
            credit_count=int(call_obj.get("credit_count") or 0),
            raw_response=call_obj.get("response"),
            source_file=rel.replace("\\", "/"),
        )

    liq_rid = f"{stamp}:liquidations_crypto"
    liquidations = (
        _parse_liquidations(calls["liquidations_crypto"], captured_at, liq_rid)
        if liq_rid in receipts
        else {}
    )
    ex_rid = f"{stamp}:liquidations_exchange"
    exchange_liquidations = (
        _parse_exchange_liquidations(calls["liquidations_exchange"], captured_at, ex_rid)
        if ex_rid in receipts
        else []
    )

    asset_map = {str(a["symbol"]).upper(): int(a["id"]) for a in (raw.get("assets") or [])}
    derivs: dict[str, AssetDerivsSummary] = {}
    candles_by_symbol: dict[str, list[Candle]] = {}

    for sym, cid in asset_map.items():
        dp_key = f"derivs_pairs_{sym}"
        dp_rid = f"{stamp}:{dp_key}"
        if dp_rid in receipts:
            summary = _parse_derivs_pairs(sym, cid, calls[dp_key], captured_at, dp_rid)
            if summary is not None:
                derivs[sym] = summary

        oh_key = f"ohlcv_1h_{sym}"
        oh_rid = f"{stamp}:{oh_key}"
        if oh_rid in receipts:
            rows = (calls[oh_key].get("response") or {}).get("data") or []
            parsed = parse_v5_candles(rows)
            if parsed:
                candles_by_symbol[sym] = parsed

    return SnapshotRecord(
        captured_at=captured_at,
        source_file=rel.replace("\\", "/"),
        credits_used=int(raw.get("credits_used") or 0),
        liquidations=liquidations,
        derivs=derivs,
        candles_by_symbol=candles_by_symbol,
        receipts=receipts,
        exchange_liquidations=exchange_liquidations,
    )


def load_dataset(data_dir: Path, root: Path | None = None) -> LoadedDataset:
    """Load all snapshots (and optional history/) into merged OHLCV + snapshot list."""
    snap_dir = data_dir / "snapshots"
    snapshots: list[SnapshotRecord] = []
    if snap_dir.exists():
        for p in sorted(snap_dir.glob("*.json")):
            snapshots.append(load_snapshot_file(p, root=root))
    snapshots.sort(key=lambda s: s.captured_at)

    merged_candles: dict[str, dict[str, Candle]] = {}
    candle_receipt: dict[str, str] = {}
    asset_ids: dict[str, int] = {}
    all_receipts: dict[str, Receipt] = {}
    total_credits = 0

    for snap in snapshots:
        total_credits += snap.credits_used
        all_receipts.update(snap.receipts)
        stamp = Path(snap.source_file).stem
        for sym, liq in snap.liquidations.items():
            if liq.crypto_id:
                asset_ids.setdefault(sym, liq.crypto_id)
        for sym, d in snap.derivs.items():
            if d.crypto_id:
                asset_ids.setdefault(sym, d.crypto_id)
        for sym, clist in snap.candles_by_symbol.items():
            bucket = merged_candles.setdefault(sym, {})
            for c in clist:
                bucket[c.t_open] = c
            candle_receipt[sym] = f"{stamp}:ohlcv_1h_{sym}"

    hist_dir = data_dir / "history"
    if hist_dir.exists():
        for p in sorted(hist_dir.glob("*.json")):
            raw = json.loads(p.read_text(encoding="utf-8"))
            sym = str(raw.get("symbol") or p.stem).upper()
            if raw.get("crypto_id"):
                asset_ids[sym] = int(raw["crypto_id"])
            rows = raw.get("candles") or (raw.get("response") or {}).get("data") or []
            bucket = merged_candles.setdefault(sym, {})
            for c in parse_v5_candles(rows):
                bucket.setdefault(c.t_open, c)

    final_candles = {
        sym: sorted(by_time.values(), key=lambda c: c.t_open)
        for sym, by_time in merged_candles.items()
    }
    return LoadedDataset(
        snapshots=snapshots,
        candles_by_symbol=final_candles,
        asset_ids=asset_ids,
        receipts=all_receipts,
        candle_receipt_by_symbol=candle_receipt,
        total_credits=total_credits,
    )
