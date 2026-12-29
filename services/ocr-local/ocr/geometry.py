"""2D document geometry: auto-orientation, keystone deskewing, column split & ruler filtering."""

from __future__ import annotations

import re
import statistics
from dataclasses import dataclass
from typing import Iterable, Sequence

import numpy as np

from .engine import RawOcrDetection
from .text_normalizer import fold_vn

_RULER_TICK_RE = re.compile(r"^(?:\d+(?:[.,]\d+)?|%|\(%\))$")
HEADER_ANCHOR_RE = re.compile(
    r"inbod[yv]|id\b|height|chieu\s*cao|test\s*date|ngay\s*kiem|\b1[4-9]\d\s*cm\b|\d{4}\.\s*\d{1,2}\.\s*\d{1,2}|\d{1,2}\.\s*\d{1,2}\.\s*\d{4}",
    re.IGNORECASE,
)


@dataclass
class SpatialBox:
    """Oriented OCR text box enriched with deskewed coordinates and accent-folded text."""

    idx: int
    poly: np.ndarray  # shape (4, 2)
    text: str
    folded: str
    conf: float
    x0: float
    y0: float
    x1: float
    y1: float
    deskew_cy: float = 0.0

    @property
    def cx(self) -> float:
        return 0.5 * (self.x0 + self.x1)

    @property
    def cy(self) -> float:
        return 0.5 * (self.y0 + self.y1)

    @property
    def width(self) -> float:
        return max(1.0, self.x1 - self.x0)

    @property
    def height(self) -> float:
        return max(1.0, self.y1 - self.y0)


def build_spatial_boxes(
    raw_detections: Sequence[tuple[Sequence[Sequence[float]], str, float]],
) -> list[SpatialBox]:
    """Convert raw RapidOCR triples into SpatialBox instances, filtering empty strings."""
    boxes: list[SpatialBox] = []
    for idx, (quad, raw_txt, conf) in enumerate(raw_detections):
        txt = str(raw_txt).strip()
        if not txt or len(quad) != 4:
            continue
        poly = np.asarray(quad, dtype=np.float32)
        xs, ys = poly[:, 0], poly[:, 1]
        boxes.append(
            SpatialBox(
                idx=idx,
                poly=poly,
                text=txt,
                folded=fold_vn(txt),
                conf=max(0.0, min(1.0, float(conf))),
                x0=float(xs.min()),
                y0=float(ys.min()),
                x1=float(xs.max()),
                y1=float(ys.max()),
            )
        )
    return boxes


def is_vertical_box_layout(boxes: Sequence[SpatialBox]) -> bool:
    """Return True when >= 35% of multi-character boxes are vertically tall (90°/270° rotated)."""
    multi_char = [b for b in boxes if len(b.text) >= 4]
    if not multi_char:
        return False
    vertical_ratio = sum(1 for b in multi_char if b.height > 1.25 * b.width) / len(multi_char)
    return vertical_ratio >= 0.35


def predict_upright_rot90_k(boxes: Sequence[SpatialBox], img_w: int) -> int:
    """Predict np.rot90 k (1 = 90° CCW to undo 90° CW; 3 = 90° CW to undo 270° CW)
    from whether header anchors lie on the right or left half of the sideways image."""
    anchor_xs = [b.cx for b in boxes if HEADER_ANCHOR_RE.search(b.folded)]
    if anchor_xs:
        med_anchor_x = float(statistics.median(anchor_xs))
        ref_mid_x = 0.5 * float(img_w) if img_w > 0 else float(statistics.median(b.cx for b in boxes))
        return 1 if med_anchor_x >= ref_mid_x else 3
    return 1


def rotate_raw_detections_90(
    raw_detections: Sequence[tuple[Sequence[Sequence[float]], str, float]],
    img_shape: tuple[int, ...],
    k: int,
) -> tuple[list[RawOcrDetection], tuple[int, ...]]:
    """Deterministically rotate 4-point polygon coordinates matching np.rot90(img, k=k)."""
    img_h, img_w = int(img_shape[0]), int(img_shape[1])
    k_mod = k % 4
    if k_mod == 0:
        coerced: list[RawOcrDetection] = [
            ([[float(p[0]), float(p[1])] for p in q], str(t), float(c))
            for q, t, c in raw_detections
        ]
        return coerced, img_shape

    rotated: list[RawOcrDetection] = []
    for quad, txt, conf in raw_detections:
        new_pts: list[list[float]] = []
        for pt in quad:
            x, y = float(pt[0]), float(pt[1])
            if k_mod == 1:
                nx, ny = y, max(0.0, float(img_w - 1) - x)
            elif k_mod == 2:
                nx, ny = max(0.0, float(img_w - 1) - x), max(0.0, float(img_h - 1) - y)
            else:
                nx, ny = max(0.0, float(img_h - 1) - y), x
            new_pts.append([nx, ny])
        rotated.append((new_pts, str(txt), float(conf)))

    new_shape = (img_w, img_h, *img_shape[2:]) if k_mod in (1, 3) else img_shape
    return rotated, new_shape


def apply_keystone_deskew(boxes: list[SpatialBox], img_w: int) -> float:
    """Fit 1D vertical keystone slope(y) = a*y + b across horizontal text polygons,
    populate box.deskew_cy in place, and return median box height med_h."""
    ys_sample: list[float] = []
    slopes_sample: list[float] = []
    for b in boxes:
        dx = float(b.poly[1, 0] - b.poly[0, 0])
        dy = float(b.poly[1, 1] - b.poly[0, 1])
        edge_h = float(np.linalg.norm(b.poly[3] - b.poly[0]))
        if abs(dx) > 2.2 * max(edge_h, 1.0):
            slope = dy / dx
            if abs(slope) < 0.16:
                ys_sample.append(b.cy)
                slopes_sample.append(slope)

    if len(slopes_sample) >= 6:
        a_coef, b_coef = np.polyfit(np.asarray(ys_sample), np.asarray(slopes_sample), 1)
        slope_fn = lambda y: float(a_coef * y + b_coef)
    else:
        med_slope = float(statistics.median(slopes_sample)) if slopes_sample else 0.0
        slope_fn = lambda _y: med_slope

    ref_x = 0.5 * float(img_w)
    for b in boxes:
        b.deskew_cy = b.cy - (b.cx - ref_x) * slope_fn(b.cy)

    return float(statistics.median(b.height for b in boxes))


def cluster_spatial_lines(
    boxes: Iterable[SpatialBox],
    med_h: float,
    y_tol_ratio: float = 0.54,
) -> list[list[SpatialBox]]:
    """Cluster SpatialBox items into horizontal reading lines using deskewed Y centers."""
    sorted_boxes = sorted(boxes, key=lambda b: (b.deskew_cy, b.x0))
    if not sorted_boxes:
        return []

    y_tol = max(6.0, med_h * y_tol_ratio)
    lines: list[list[SpatialBox]] = []

    for box in sorted_boxes:
        placed = False
        for line in reversed(lines[-4:]):
            line_y = float(np.mean([b.deskew_cy for b in line]))
            if abs(box.deskew_cy - line_y) <= y_tol:
                line.append(box)
                placed = True
                break
        if not placed:
            lines.append([box])

    for line in lines:
        line.sort(key=lambda b: b.x0)
    lines.sort(key=lambda line: float(np.mean([b.deskew_cy for b in line])))
    return lines


def find_bar_ruler_ids(lines: Sequence[Sequence[SpatialBox]], med_h: float) -> set[int]:
    """Suppress dense horizontal bar-chart ruler ticks using resolution-independent med_h ratios."""
    ruler_ids: set[int] = set()
    max_w = 4.5 * med_h
    max_h = 1.35 * med_h
    for line in lines:
        ticks = [
            b
            for b in line
            if _RULER_TICK_RE.match(b.text) and b.width < max_w and b.height < max_h
        ]
        if len(ticks) >= 5:
            ruler_y = float(statistics.median(b.deskew_cy for b in ticks))
            for b in ticks:
                if b.text not in {"(%)", "(kg)"} and (b.deskew_cy - ruler_y) <= 0.45 * med_h:
                    ruler_ids.add(b.idx)
    return ruler_ids


def detect_column_split(boxes: Sequence[SpatialBox], img_w: int, img_h: int) -> float | None:
    """XY-cut vertical whitespace projection locating the main gutter between Left and Right panes."""
    if img_w < 120 or img_h < 120:
        return None
    body_boxes = [
        b for b in boxes if 0.14 * img_h <= b.cy <= 0.92 * img_h and b.width < 0.70 * img_w
    ]
    if len(body_boxes) < 4:
        return None

    x_min = max(0, int(0.38 * img_w))
    x_max = min(img_w, int(0.72 * img_w))
    if x_max <= x_min + 10:
        return None

    hist = np.zeros(img_w, dtype=np.int32)
    for b in body_boxes:
        c0 = max(0, int(b.x0))
        c1 = min(img_w, int(b.x1))
        if c1 > c0:
            hist[c0:c1] += 1

    window = hist[x_min:x_max]
    min_val = int(window.min())
    max_val = int(window.max())
    # Accept a vertical gutter when it has very few crossings relative to column density
    # (allows slight overhang from a caption or footnote, while rejecting single-column layouts).
    if min_val > max(3, int(0.15 * max_val)):
        return None
    candidates = np.where(window == min_val)[0] + x_min
    return float(np.median(candidates))
