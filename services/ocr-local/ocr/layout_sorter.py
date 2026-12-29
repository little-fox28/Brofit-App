"""Pure (y, x) row-clustering reading-order sorter for diagnostic POST /ocr output."""

from __future__ import annotations

import re
import statistics
from dataclasses import dataclass, field
from typing import Any, Iterable, Sequence

from .schemas import OcrLine, OcrResponse

_RULER_TICK_RE = re.compile(r"^(?:\d+(?:\.\d+)?|%|\(%\))$")
_HEADER_HINT_RE = re.compile(r"inbody|ngay|gio|height|chieu|test\s*date|age|gender", re.IGNORECASE)


@dataclass
class _RowItem:
    idx: int
    text: str
    confidence: float
    box: list[list[float]]
    x_min: float
    x_max: float
    y_min: float
    y_max: float
    y_mid: float
    box_height: float

    @property
    def width(self) -> float:
        return self.x_max - self.x_min


@dataclass
class _RowCluster:
    items: list[_RowItem] = field(default_factory=list)
    avg_y_mid: float = 0.0

    def add(self, det: _RowItem) -> None:
        count = len(self.items)
        self.items.append(det)
        self.avg_y_mid = (self.avg_y_mid * count + det.y_mid) / (count + 1)


def _orient_detections_for_reading(detections: list[_RowItem]) -> None:
    multi_char = [d for d in detections if len(d.text) >= 4]
    if not multi_char:
        return
    vertical_ratio = sum(1 for d in multi_char if d.box_height > 1.25 * d.width) / len(multi_char)
    if vertical_ratio < 0.35:
        return

    all_x_mid = [0.5 * (d.x_min + d.x_max) for d in detections]
    med_x = float(statistics.median(all_x_mid))
    header_xs = [0.5 * (d.x_min + d.x_max) for d in detections if _HEADER_HINT_RE.search(d.text)]
    top_is_right = (float(statistics.median(header_xs)) > med_x) if header_xs else True

    for d in detections:
        xs = [pt[0] for pt in d.box]
        ys = [pt[1] for pt in d.box]
        if top_is_right:
            ux, uy = ys, [-x for x in xs]
        else:
            ux, uy = [-y for y in ys], xs
        d.x_min, d.x_max = min(ux), max(ux)
        d.y_min, d.y_max = min(uy), max(uy)
        d.y_mid = 0.5 * (d.y_min + d.y_max)
        d.box_height = max(1.0, d.y_max - d.y_min)


def _extract_row_items(raw_results: Iterable[Any] | None) -> list[_RowItem]:
    if not raw_results:
        return []
    detections: list[_RowItem] = []
    for idx, item in enumerate(raw_results):
        if isinstance(item, OcrLine):
            raw_box, raw_text, raw_conf = item.box, item.text, item.confidence
        elif isinstance(item, dict):
            raw_box, raw_text, raw_conf = item["box"], item["text"], item.get("confidence", 1.0)
        else:
            raw_box, raw_text, raw_conf = item[0], item[1], item[2]

        if raw_text is None:
            continue
        trimmed = str(raw_text).strip()
        if not trimmed:
            continue

        quad = [[float(pt[0]), float(pt[1])] for pt in raw_box]
        if len(quad) != 4:
            raise ValueError(f"Expected 4-point polygon box, got {len(quad)} points")

        xs = [pt[0] for pt in quad]
        ys = [pt[1] for pt in quad]
        x_min, x_max = min(xs), max(xs)
        y_min, y_max = min(ys), max(ys)

        detections.append(
            _RowItem(
                idx=idx,
                text=trimmed,
                confidence=max(0.0, min(1.0, float(raw_conf))),
                box=quad,
                x_min=x_min,
                x_max=x_max,
                y_min=y_min,
                y_max=y_max,
                y_mid=0.5 * (y_min + y_max),
                box_height=max(1.0, y_max - y_min),
            )
        )
    return detections


def find_ruler_tick_indices(row_clusters: Sequence[Sequence[_RowItem]]) -> set[int]:
    """Identify dense horizontal bar-chart ruler scale ticks for optional suppression."""
    ruler_ids: set[int] = set()
    for row in row_clusters:
        numeric_ticks = [
            det
            for det in row
            if _RULER_TICK_RE.match(det.text) and det.width < 80.0 and det.box_height < 34.0
        ]
        if len(numeric_ticks) >= 6:
            for det in numeric_ticks:
                if det.text not in {"(%)", "(kg)"}:
                    ruler_ids.add(det.idx)
    return ruler_ids


def sort_ocr_lines(
    raw_results: Iterable[Any] | None,
    *,
    suppress_ruler_ticks: bool = False,
) -> OcrResponse:
    """Cluster and sort OCR detections deterministically into (y, x) reading order."""
    detections = _extract_row_items(raw_results)
    if not detections:
        return OcrResponse(text="", lines=[])

    _orient_detections_for_reading(detections)

    median_height = float(statistics.median(det.box_height for det in detections))
    row_tolerance = max(8.0, 0.5 * median_height)
    detections.sort(key=lambda det: (det.y_mid, det.x_min))

    clusters: list[_RowCluster] = []
    for det in detections:
        if clusters and abs(det.y_mid - clusters[-1].avg_y_mid) <= row_tolerance:
            clusters[-1].add(det)
        else:
            cluster = _RowCluster()
            cluster.add(det)
            clusters.append(cluster)

    clusters.sort(key=lambda c: c.avg_y_mid)
    for cluster in clusters:
        cluster.items.sort(key=lambda det: det.x_min)

    excluded_ids = (
        find_ruler_tick_indices([c.items for c in clusters]) if suppress_ruler_ticks else set()
    )

    ordered_lines: list[OcrLine] = []
    row_texts: list[str] = []

    for cluster in clusters:
        kept = [det for det in cluster.items if det.idx not in excluded_ids]
        if not kept:
            continue
        row_tokens: list[str] = []
        for det in kept:
            ordered_lines.append(OcrLine(text=det.text, confidence=det.confidence, box=det.box))
            row_tokens.append(det.text)
        row_texts.append(" ".join(row_tokens))

    return OcrResponse(text="\n".join(row_texts), lines=ordered_lines)
