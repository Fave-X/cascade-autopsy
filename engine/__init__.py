"""Cascade Autopsy deterministic crash-forensics engine."""

from .adjudicator import adjudicate
from .base_rate import compute_base_rate
from .config import DEFAULT_CONFIG, AdjudicationConfig
from .detector import detect_dumps
from .features import extract_features
from .loader import load_dataset

__all__ = [
    "AdjudicationConfig",
    "DEFAULT_CONFIG",
    "adjudicate",
    "compute_base_rate",
    "detect_dumps",
    "extract_features",
    "load_dataset",
]
