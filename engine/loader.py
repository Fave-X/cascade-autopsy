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
    history_candle_count: int = 0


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


def _parse_liquidations(
    call_obj: dict[str, Any], captured_at: str, receipt_id: str
) -> dict[str, AssetLiquidation]:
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


def _extract_derivs_exchange_oi(response_obj: dict[str, Any] | None) -> dict[str, float]:
    exchanges = ((response_obj or {}).get("data") or {}).get("exchanges") or []
    oi_map: dict[str, float] = {}
    for ex in exchanges:
        q = (ex.get("quotes") or [{}])[0]
        oi = q.get("open_interest_usd") or q.get("open_interest")
        if oi is None:
            continue
        oi_val = float(oi)
        slug = str(ex.get("exchange_slug") or "").strip().lower()
        name = str(ex.get("exchange_name") or "").strip().lower()
        if slug:
            oi_map[slug] = oi_val
        if name:
            oi_map[name] = oi_val
    return oi_map


def _parse_exchange_liquidations(
    call_obj: dict[str, Any],
    captured_at: str,
    receipt_id: str,
    derivs_oi_map: dict[str, float],
) -> list[ExchangeLiquidation]:
    items = ((call_obj.get("response") or {}).get("data") or {}).get("exchanges") or []
    out: list[ExchangeLiquidation] = []
    for item in items:
        quotes = item.get("quotes") or []
        if not quotes:
            continue
        q = quotes[0]
        name = str(item.get("name") or "Unknown")
        slug = str(item.get("slug") or "")
        tot_24h = float(q.get("total_liquidations_24h") or 0.0)
        long_24h = float(q.get("long_liquidations_24h") or 0.0)
        short_24h = float(q.get("short_liquidations_24h") or 0.0)

        rep_oi = None
        if derivs_oi_map:
            rep_oi = derivs_oi_map.get(slug.lower())
            if rep_oi is None:
                rep_oi = derivs_oi_map.get(name.lower())

        anomaly = None
        if derivs_oi_map and tot_24h >= 50_000_000.0:
            if rep_oi is None:
                anomaly = (
                    f"FEED ANOMALY: Reports ${tot_24h / 1e6:,.0f}M 24h liquidations "
                    "while absent from CMC top-100 derivatives exchanges by OI"
                )
            elif rep_oi > 0 and (tot_24h / rep_oi) > 0.50:
                anomaly = (
                    f"FEED ANOMALY: 24h liquidations ({tot_24h / rep_oi * 100:.0f}%) "
                    "exceed 50% of venue reported OI"
                )

        out.append(
            ExchangeLiquidation(
                exchange_id=int(item.get("exchange_id") or 0),
                name=name,
                slug=slug,
                captured_at=captured_at,
                total_1h=float(q.get("total_liquidations_1h") or 0.0),
                long_1h=float(q.get("long_liquidations_1h") or 0.0),
                short_1h=float(q.get("short_liquidations_1h") or 0.0),
                total_4h=float(q.get("total_liquidations_4h") or 0.0),
                long_4h=float(q.get("long_liquidations_4h") or 0.0),
                short_4h=float(q.get("short_liquidations_4h") or 0.0),
                total_24h=tot_24h,
                long_24h=long_24h,
                short_24h=short_24h,
                receipt_id=receipt_id,
                reported_oi_usd=round(rep_oi, 2) if rep_oi is not None else None,
                anomaly_flag=anomaly,
            )
        )
    out.sort(key=lambda e: e.total_24h, reverse=True)
    return out


def _load_fallback_probe_oi(root: Path | None) -> dict[str, float]:
    if not root:
        return {}
    probe_dir = root / "evidence" / "probe"
    if not probe_dir.exists():
        return {}
    for p in sorted(probe_dir.glob("*/derivs_exchanges.json"), reverse=True):
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            oi_map = _extract_derivs_exchange_oi(raw.get("response"))
            if oi_map:
                return oi_map
        except Exception:
            continue
    return {}


def load_snapshot_file(
    path: Path, root: Path | None = None, fallback_oi: dict[str, float] | None = None
) -> SnapshotRecord:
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

    derivs_oi_map = (
        _extract_derivs_exchange_oi(calls["derivs_exchanges"].get("response"))
        if "derivs_exchanges" in calls and isinstance(calls["derivs_exchanges"], dict)
        else {}
    ) or dict(fallback_oi or {})

    liq_rid = f"{stamp}:liquidations_crypto"
    liquidations = (
        _parse_liquidations(calls["liquidations_crypto"], captured_at, liq_rid)
        if liq_rid in receipts
        else {}
    )
    ex_rid = f"{stamp}:liquidations_exchange"
    exchange_liquidations = (
        _parse_exchange_liquidations(
            calls["liquidations_exchange"], captured_at, ex_rid, derivs_oi_map
        )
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
        derivs_exchange_oi=derivs_oi_map,
    )


STABLE_SYMBOLS = {
    "USDT", "USDC", "DAI", "FDUSD", "USDE", "TUSD", "PYUSD", "USDS", "USD1",
    "EURC", "FRAX", "CRVUSD", "GHO", "USDD", "RLUSD", "USDG", "U", "USD0", "USDF", "BFUSD",
}


def load_dataset(data_dir: Path, root: Path | None = None) -> LoadedDataset:
    """Load all snapshots and Startup historical OHLCV files into merged domain series."""
    fallback_oi = _load_fallback_probe_oi(root)
    snap_dir = data_dir / "snapshots"
    snapshots: list[SnapshotRecord] = []
    if snap_dir.exists():
        for p in sorted(snap_dir.glob("*.json")):
            snapshots.append(load_snapshot_file(p, root=root, fallback_oi=fallback_oi))
    snapshots.sort(key=lambda s: s.captured_at)

    merged_candles: dict[str, dict[str, Candle]] = {}
    candle_receipt: dict[str, str] = {}
    asset_ids: dict[str, int] = {}
    all_receipts: dict[str, Receipt] = {}
    total_credits = 0
    history_candle_count = 0

    # Load 30-day Startup backfill history first (live snapshots overwrite latest overlap)
    hist_dir = data_dir / "history"
    if hist_dir.exists():
        for p in sorted(hist_dir.glob("*.json")):
            raw = json.loads(p.read_text(encoding="utf-8"))
            sym = str(raw.get("symbol") or p.stem).upper()
            if raw.get("crypto_id"):
                asset_ids[sym] = int(raw["crypto_id"])
            rows = raw.get("candles") or (raw.get("response") or {}).get("data") or []
            parsed = parse_v5_candles(rows)
            history_candle_count += len(parsed)
            bucket = merged_candles.setdefault(sym, {})
            for c in parsed:
                bucket[c.t_open] = c

            req_meta = raw.get("request") or {}
            cr = int(raw.get("credit_count") or 0)
            total_credits += cr
            rel = str(p.relative_to(root)) if root and p.is_relative_to(root) else p.name
            rid = f"history:{sym}"
            all_receipts[rid] = make_receipt(
                receipt_id=rid,
                endpoint=str(req_meta.get("endpoint") or "/v5/cryptocurrency/ohlcv/historical"),
                params=dict(req_meta.get("params") or {"id": str(raw.get("crypto_id", "")), "interval": "1h"}),
                captured_at=str(raw.get("fetched_at") or ""),
                credit_count=cr,
                raw_response={"symbol": sym, "candle_count": len(rows), "first": rows[0] if rows else None, "last": rows[-1] if rows else None},
                source_file=rel.replace("\\", "/"),
            )
            candle_receipt[sym] = rid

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
            candle_receipt.setdefault(sym, f"{stamp}:ohlcv_1h_{sym}")

    final_candles = {
        sym: sorted(by_time.values(), key=lambda c: c.t_open)
        for sym, by_time in merged_candles.items()
        if sym not in STABLE_SYMBOLS
    }
    return LoadedDataset(
        snapshots=snapshots,
        candles_by_symbol=final_candles,
        asset_ids=asset_ids,
        receipts=all_receipts,
        candle_receipt_by_symbol=candle_receipt,
        total_credits=total_credits,
        history_candle_count=history_candle_count,
    )
