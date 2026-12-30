"""Regional InBody section extractors (Header, Left Pane, Right Pane) & physiological checks."""

from __future__ import annotations

import re
import statistics
from typing import Any, Sequence

import numpy as np

from .geometry import SpatialBox, cluster_spatial_lines, find_bar_ruler_ids
from .schemas import ConfidenceLevel
from .text_normalizer import (
    normalize_inbody_date_string,
    parse_signed_float,
    score_to_confidence,
)

CORE_METRIC_KEYS: tuple[str, ...] = (
    "measuredAt",
    "weightKg",
    "skeletalMuscleMassKg",
    "bodyFatPercentage",
    "bodyFatMassKg",
    "visceralFatLevel",
    "bmrKcal",
    "inbodyScore",
)

EXTENDED_METRIC_KEYS: tuple[str, ...] = (
    "bmi",
    "waistHipRatio",
    "recommendedCalorieKcal",
    "fatControlKg",
    "muscleControlKg",
    "deviceModel",
)

INBODY_METRIC_KEYS: tuple[str, ...] = CORE_METRIC_KEYS + EXTENDED_METRIC_KEYS

PHYSIOLOGICAL_METRIC_KEYS: tuple[str, ...] = (
    "weightKg",
    "skeletalMuscleMassKg",
    "bodyFatPercentage",
    "bodyFatMassKg",
    "visceralFatLevel",
    "bmrKcal",
    "inbodyScore",
    "bmi",
    "waistHipRatio",
    "recommendedCalorieKcal",
    "fatControlKg",
    "muscleControlKg",
)

LBS_TO_KG = 0.45359237
IMPERIAL_LBS_RE = re.compile(
    r"(?:\(\s*lbs?\s*\)|(?<!\w)\d+(?:[.,]\d+)?\s*lbs?(?!\w))",
    re.IGNORECASE,
)
_PAREN_RANGE_RE = re.compile(r"[\(（][^\)）]*[~∼][^\)）]*[\)）]")


def pick_consensus(cands: Sequence[tuple[float, float]]) -> tuple[float | None, ConfidenceLevel]:
    """Vote across multi-section metric candidates within ±0.15 tolerance."""
    if not cands:
        return None, "low"
    best_cluster: list[tuple[float, float]] = []
    for v, _c in cands:
        cluster = [(v2, c2) for v2, c2 in cands if abs(v2 - v) <= 0.15]
        if len(cluster) > len(best_cluster):
            best_cluster = cluster
    chosen_val = round(float(statistics.median(v for v, _ in best_cluster)), 2)
    best_conf = max(c for _, c in best_cluster)
    return chosen_val, score_to_confidence(best_conf, corroborated=len(best_cluster) >= 2)


def parse_header_metadata(
    all_boxes: Sequence[SpatialBox],
    header_boxes: Sequence[SpatialBox],
    body_boxes: Sequence[SpatialBox],
    med_h: float,
    metrics: dict[str, Any],
    confidence: dict[str, ConfidenceLevel],
) -> float | None:
    """Extract deviceModel, measuredAt, and subject heightCm (returned for BMI physics check)."""
    for b in sorted(all_boxes, key=lambda item: item.y0)[:45]:
        m_dev = re.search(
            r"\[?\s*[Iil1|]nBod[yv]\s*([0-9O]{2,4}[A-Za-z5]?)\s*\]?",
            b.text,
            re.IGNORECASE,
        )
        if m_dev:
            raw_code = m_dev.group(1).upper()
            if len(raw_code) >= 3:
                prefix_digits = raw_code[:3].replace("O", "0")
                suffix = raw_code[3:]
                if suffix == "5" and prefix_digits in {"270", "370"}:
                    suffix = "S"
                raw_code = prefix_digits + suffix
            metrics["deviceModel"] = f"InBody {raw_code}"[:60]
            confidence["deviceModel"] = score_to_confidence(b.conf)
            break

    height_cm: float | None = None
    date_lines = cluster_spatial_lines(header_boxes, med_h, y_tol_ratio=0.58) + cluster_spatial_lines(
        body_boxes[:20], med_h, y_tol_ratio=0.58
    )
    for line in date_lines:
        line_str = " ".join(b.text for b in line)
        if height_cm is None:
            m_h = re.search(
                r"(?<!\d)(1[2-9]\d|2[0-2]\d)(?:[.,]\d+)?\s*cm\b",
                line_str,
                re.IGNORECASE,
            )
            if m_h:
                height_cm = float(m_h.group(1))
        if metrics["measuredAt"] is None:
            for b in line:
                iso = normalize_inbody_date_string(b.text)
                if iso:
                    metrics["measuredAt"] = iso
                    confidence["measuredAt"] = score_to_confidence(b.conf)
                    break
            if metrics["measuredAt"] is None:
                iso_line = normalize_inbody_date_string(line_str)
                if iso_line:
                    metrics["measuredAt"] = iso_line
                    confidence["measuredAt"] = score_to_confidence(
                        float(np.mean([b.conf for b in line]))
                    )
    return height_cm


def _check_cross_section_disagreement(
    field_name: str,
    cands: Sequence[tuple[float, float]],
    chosen_val: float,
    conf: ConfidenceLevel,
    warnings: list[str] | None,
) -> ConfidenceLevel:
    """Downgrade confidence and emit a warning when cross-section candidates disagree by > 0.5."""
    if len(cands) < 2:
        return conf
    vals = [v for v, _ in cands]
    spread = max(vals) - min(vals)
    if spread <= 0.5:
        return conf

    distinct = sorted({round(v, 2) for v in vals})
    if warnings is not None:
        warnings.append(
            f"Discrepancy detected for {field_name}: cross-section OCR candidates {distinct} "
            f"disagree by {spread:.2f} (selected {chosen_val}). Please verify."
        )
    if conf == "high":
        return "medium"
    return conf


def parse_left_pane_metrics(
    left_boxes: Sequence[SpatialBox],
    med_h: float,
    mass_scale: float,
    height_cm: float | None,
    metrics: dict[str, Any],
    confidence: dict[str, ConfidenceLevel],
    warnings: list[str] | None = None,
) -> None:
    """Extract Weight, Skeletal Muscle Mass, Body Fat Mass, BMI, and PBF from Left Pane."""
    left_lines = cluster_spatial_lines(left_boxes, med_h)
    left_rulers = find_bar_ruler_ids(left_lines, med_h)

    weight_candidates: list[tuple[float, float]] = []
    bfm_candidates: list[tuple[float, float]] = []
    smm_candidates: list[tuple[float, float]] = []
    bmi_candidates: list[tuple[float, float, float]] = []
    pbf_candidates: list[tuple[float, float]] = []
    mfa_ordered_bars: list[tuple[float, float]] = []
    obesity_ordered_bars: list[tuple[float, float, float]] = []

    current_sec = ""
    pending_label = ""

    for line in left_lines:
        kept = [b for b in line if b.idx not in left_rulers]
        if not kept:
            continue
        folded_line = " ".join(b.folded for b in kept)

        if any(k in folded_line for k in ("phan tich thanh phan", "body composition", "bodycomposition")):
            current_sec, pending_label = "bca", ""
            continue
        if any(k in folded_line for k in ("phan tich mo", "phan tich moco", "muscle-fat", "muscle fat")):
            current_sec, pending_label = "mfa", ""
            continue
        if any(k in folded_line for k in ("phan tich beo", "obesity analysis", "obesityanalysis")):
            current_sec, pending_label = "obesity", ""
            continue
        if any(k in folded_line for k in ("phan tich phan", "doan mo", "doan chat beo", "segmental")):
            current_sec, pending_label = "segmental", ""
            continue
        if any(k in folded_line for k in ("lich su", "body composition history")):
            current_sec, pending_label = "history", ""
            continue

        if current_sec == "segmental":
            continue

        num_boxes: list[tuple[float, SpatialBox]] = []
        for b in kept:
            t = b.text.strip().replace(",", ".")
            if "~" in t or "∼" in t or ":" in t or re.search(r"\d+\.\d+\.\d+", t):
                continue
            if current_sec == "mfa" and t.endswith("%"):
                continue
            m_num = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(?:kg|lbs?|%|L|kg/m[2²])?", t, re.IGNORECASE)
            if m_num:
                if current_sec in {"mfa", "obesity"} and b.height < 0.85 * med_h and len(kept) >= 3:
                    continue
                num_boxes.append((float(m_num.group(1)), b))

        full_ctx = f"{pending_label} {folded_line}".strip()
        if not num_boxes:
            if any(
                k in folded_line
                for k in (
                    "khoi luong",
                    "khoiluong",
                    "co xuong",
                    "coxu",
                    "smm",
                    "skeletal",
                    "bmi",
                    "pbf",
                    "chi so khoi",
                    "percent body fat",
                    "percen body",
                )
            ):
                pending_label = f"{pending_label} {folded_line}".strip()
            continue

        max_h_line = max(pair[1].height for pair in num_boxes)
        prominent = [pair for pair in num_boxes if pair[1].height >= 0.90 * max_h_line]
        raw_val, vbox = max(prominent, key=lambda pair: (pair[1].x0, pair[1].height))
        pending_label = ""

        scaled_mass = round(raw_val * mass_scale, 2)
        if current_sec == "mfa" and 1.0 <= scaled_mass <= 300.0:
            mfa_ordered_bars.append((scaled_mass, vbox.conf))
        elif current_sec == "obesity" and 2.0 <= raw_val <= 80.0:
            obesity_ordered_bars.append((raw_val, vbox.conf, vbox.height))

        if (
            any(k in full_ctx for k in ("trong luong", "can nang", "weight", "sum of the above", "tong so"))
            and not any(excl in full_ctx for excl in ("muc tieu", "muctieu", "target", "control", "kiem soat"))
        ):
            if 20.0 <= scaled_mass <= 300.0:
                weight_candidates.append((scaled_mass, vbox.conf))
        elif any(k in full_ctx for k in ("co xuong", "coxu", "skeletal", "smm")):
            if 5.0 <= scaled_mass <= 120.0:
                smm_candidates.append((scaled_mass, vbox.conf))
        elif any(
            k in full_ctx
            for k in (
                "khoi luong mo",
                "khoiluongmd",
                "khoiluongm",
                "kh6iluongm",
                "luong mo trong",
                "luong mo co the",
                "body fat",
                "bodyfat",
            )
        ):
            if 1.0 <= scaled_mass <= 200.0:
                bfm_candidates.append((scaled_mass, vbox.conf))
        elif current_sec in {"obesity", ""} and any(
            k in full_ctx for k in ("bmi", "chi so khoi", "body mass index", "kg/m", "yg/m")
        ):
            if 10.0 <= raw_val <= 80.0:
                bmi_candidates.append((raw_val, vbox.conf, vbox.height))
        elif current_sec in {"obesity", "history", ""} and any(
            k in full_ctx for k in ("pbf", "phan tram", "phintanha", "percent body", "percen body")
        ):
            if 2.0 <= raw_val <= 70.0:
                pbf_candidates.append((raw_val, vbox.conf))

    if len(mfa_ordered_bars) == 3:
        (m_w, c_w), (m_smm, c_smm), (m_bfm, c_bfm) = mfa_ordered_bars
        if 20.0 <= m_w <= 300.0 and 5.0 <= m_smm < m_w and 1.0 <= m_bfm < m_w and (m_smm + m_bfm) <= m_w + 0.05:
            weight_candidates.append((m_w, c_w))
            smm_candidates.append((m_smm, c_smm))
            bfm_candidates.append((m_bfm, c_bfm))

    if len(obesity_ordered_bars) == 2:
        (o_bmi, c_bmi, h_bmi), (o_pbf, c_pbf, _h_pbf) = obesity_ordered_bars
        if 10.0 <= o_bmi <= 80.0 and 2.0 <= o_pbf <= 70.0:
            bmi_candidates.append((o_bmi, c_bmi, h_bmi))
            pbf_candidates.append((o_pbf, c_pbf))

    w_val, w_conf = pick_consensus(weight_candidates)
    if w_val is not None:
        w_conf = _check_cross_section_disagreement("weightKg", weight_candidates, w_val, w_conf, warnings)
        metrics["weightKg"], confidence["weightKg"] = w_val, w_conf

    bfm_valid = [(v, c) for v, c in bfm_candidates if w_val is None or v < w_val]
    bfm_val, bfm_conf = pick_consensus(bfm_valid)
    if bfm_val is not None:
        bfm_conf = _check_cross_section_disagreement("bodyFatMassKg", bfm_valid, bfm_val, bfm_conf, warnings)
        metrics["bodyFatMassKg"], confidence["bodyFatMassKg"] = bfm_val, bfm_conf

    smm_valid = [
        (v, c)
        for v, c in smm_candidates
        if (w_val is None or v < w_val)
        and (w_val is None or bfm_val is None or (v + bfm_val) <= w_val + 0.05)
    ]
    smm_val, smm_conf = pick_consensus(smm_valid)
    if smm_val is not None:
        smm_conf = _check_cross_section_disagreement("skeletalMuscleMassKg", smm_valid, smm_val, smm_conf, warnings)
        metrics["skeletalMuscleMassKg"], confidence["skeletalMuscleMassKg"] = smm_val, smm_conf

    if pbf_candidates:
        expected_pbf = (100.0 * bfm_val / w_val) if (w_val and bfm_val) else None
        if expected_pbf is not None:
            matching_pbf = [(v, c) for v, c in pbf_candidates if abs(v - expected_pbf) <= 1.5]
            if matching_pbf:
                p_val, _ = pick_consensus(matching_pbf)
                metrics["bodyFatPercentage"] = p_val
                confidence["bodyFatPercentage"] = score_to_confidence(
                    max(c for _, c in matching_pbf), corroborated=True
                )
        if metrics["bodyFatPercentage"] is None:
            metrics["bodyFatPercentage"], confidence["bodyFatPercentage"] = pick_consensus(pbf_candidates)
        if metrics["bodyFatPercentage"] is not None:
            confidence["bodyFatPercentage"] = _check_cross_section_disagreement(
                "bodyFatPercentage",
                pbf_candidates,
                float(metrics["bodyFatPercentage"]),
                confidence["bodyFatPercentage"],
                warnings,
            )

    if bmi_candidates:
        expected_bmi = (
            w_val / ((height_cm / 100.0) ** 2) if (w_val and height_cm and height_cm > 50.0) else None
        )
        if expected_bmi is not None:
            matching_bmi = [(v, c) for v, c, _ in bmi_candidates if abs(v - expected_bmi) <= 1.0]
            if matching_bmi:
                b_val, _ = pick_consensus(matching_bmi)
                metrics["bmi"] = b_val
                confidence["bmi"] = score_to_confidence(
                    max(c for _, c in matching_bmi), corroborated=True
                )
        if metrics["bmi"] is None:
            best_v, best_c, _ = max(bmi_candidates, key=lambda item: item[2])
            metrics["bmi"], confidence["bmi"] = round(best_v, 2), score_to_confidence(best_c)
        if metrics["bmi"] is not None:
            bmi_pairs = [(v, c) for v, c, _ in bmi_candidates]
            confidence["bmi"] = _check_cross_section_disagreement(
                "bmi",
                bmi_pairs,
                float(metrics["bmi"]),
                confidence["bmi"],
                warnings,
            )


def parse_right_pane_metrics(
    right_boxes: Sequence[SpatialBox],
    med_h: float,
    mass_scale: float,
    metrics: dict[str, Any],
    confidence: dict[str, ConfidenceLevel],
    warnings: list[str],
) -> None:
    """Extract InBody Score, Fat/Muscle Control, WHR, Visceral Fat Level, BMR & Recommended Calorie."""
    right_lines = cluster_spatial_lines(right_boxes, med_h)
    current_sec = ""

    for line in right_lines:
        raw_line_txt = " ".join(b.text.strip() for b in line)
        folded_line = " ".join(b.folded for b in line)

        if any(k in folded_line for k in ("diem so inbody", "diem s6inbody", "inbody score")):
            current_sec = "score"
        elif any(k in folded_line for k in ("goc pha", "phase angle")):
            current_sec = "phase"
        elif any(
            k in folded_line for k in ("kiem soat can nang", "kiem soatcan nang", "weight control")
        ) and not re.search(r"[-+]?\d+(?:[.,]\d+)?\s*(?:kg|lbs?)", folded_line):
            current_sec = "weight_control"
            continue
        elif any(k in folded_line for k in ("eo-hong", "eo hong", "waist-hip", "waist hip")):
            current_sec = "whr"
        elif any(k in folded_line for k in ("mo noi tang", "monoitang", "ni tng", "visceral fat")):
            current_sec = "vfl"
        elif any(k in folded_line for k in ("thong so nghien", "thong songhien", "research parameter")):
            current_sec = "research"
        elif any(k in folded_line for k in ("calories", "calorie expenditure")):
            current_sec = "exercise"
        elif any(k in folded_line for k in ("tro khang", "impedance")):
            current_sec = "impedance"

        if metrics["inbodyScore"] is None and current_sec in {"score", ""}:
            m_sc = re.search(r"(?<!\d)(\d{1,3})\s*/\s*100(?!\d)", raw_line_txt)
            if m_sc:
                sc_val = int(m_sc.group(1))
                if 30 <= sc_val <= 100:
                    metrics["inbodyScore"] = sc_val
                    confidence["inbodyScore"] = score_to_confidence(float(np.mean([b.conf for b in line])))
                elif 0 < sc_val < 30:
                    warnings.append("InBody Score digit appeared partially clipped; please verify on sheet.")

        if current_sec in {"weight_control", ""}:
            if re.search(r"kiem\s*soat\s*luong\s*m[o0da]?|fat\s*control", folded_line):
                for b in reversed(line):
                    raw_ctrl = parse_signed_float(b.text)
                    if raw_ctrl is not None:
                        scaled_ctrl = round(raw_ctrl * mass_scale, 2)
                        if -150.0 <= scaled_ctrl <= 150.0:
                            metrics["fatControlKg"] = 0.0 if scaled_ctrl == 0.0 else scaled_ctrl
                            confidence["fatControlKg"] = score_to_confidence(b.conf)
                            break
            elif re.search(r"kiem\s*soat\s*co\s*b[aap]*|muscle\s*control", folded_line):
                for b in reversed(line):
                    raw_ctrl = parse_signed_float(b.text)
                    if raw_ctrl is not None:
                        scaled_ctrl = round(raw_ctrl * mass_scale, 2)
                        if -50.0 <= scaled_ctrl <= 100.0:
                            metrics["muscleControlKg"] = 0.0 if scaled_ctrl == 0.0 else scaled_ctrl
                            confidence["muscleControlKg"] = score_to_confidence(b.conf)
                            break

        if current_sec == "whr" and metrics["waistHipRatio"] is None:
            for b in line:
                decs = re.findall(r"(?<!\d)(?:0|1)\.\d{2}(?!\d)", b.text.replace(",", "."))
                if len(decs) == 1 and not any(w in b.folded for w in ("thap", "cao", "low", "high")):
                    whr_val = float(decs[0])
                    if 0.5 <= whr_val <= 1.5:
                        metrics["waistHipRatio"] = whr_val
                        confidence["waistHipRatio"] = score_to_confidence(b.conf)
                        break

        if current_sec in {"vfl", "whr", ""} and metrics["visceralFatLevel"] is None:
            m_vfl = re.search(r"(?:m[uui][r]?c\s*d[o0]?|level)\s*(\d{1,2})(?!\d)", folded_line)
            if m_vfl:
                vfl_val = int(m_vfl.group(1))
                if 1 <= vfl_val <= 30:
                    metrics["visceralFatLevel"] = vfl_val
                    confidence["visceralFatLevel"] = score_to_confidence(float(np.mean([b.conf for b in line])))

        if current_sec in {"research", "vfl", ""}:
            if metrics["bmrKcal"] is None and re.search(
                r"trao\s*doi\s*chat|basal\s*metabolic|\bbmr\b", folded_line
            ):
                no_range = _PAREN_RANGE_RE.sub("", raw_line_txt)
                m_bmr = re.search(r"(?<!\d)(\d{3,4})\s*(?:kcal|kl|kcat|keal)?(?!\d)", no_range, re.IGNORECASE)
                if m_bmr and 500 <= int(m_bmr.group(1)) <= 5000:
                    metrics["bmrKcal"] = int(m_bmr.group(1))
                    confidence["bmrKcal"] = score_to_confidence(float(np.mean([b.conf for b in line])))

            if metrics["recommendedCalorieKcal"] is None and re.search(
                r"lu[o0u]?n?g\s*ca(?:lo)?|k?h?u?yen\s*n?gh?i|recommended\s*calo", folded_line
            ):
                no_range = _PAREN_RANGE_RE.sub("", raw_line_txt)
                m_rec = re.search(r"(?<!\d)(\d{3,4})\s*(?:kcal|kl|kcat|keal)?(?!\d)", no_range, re.IGNORECASE)
                if m_rec and 800 <= int(m_rec.group(1)) <= 6000:
                    metrics["recommendedCalorieKcal"] = int(m_rec.group(1))
                    confidence["recommendedCalorieKcal"] = score_to_confidence(
                        float(np.mean([b.conf for b in line]))
                    )


def enforce_physiological_sanity(
    metrics: dict[str, Any],
    confidence: dict[str, ConfidenceLevel],
    warnings: list[str],
    height_cm: float | None = None,
) -> None:
    """Enforce BFM < Weight, SMM < Weight, SMM + BFM <= Weight, physics warnings, and low confidence for nulls."""
    w_num = metrics["weightKg"]
    smm_num = metrics["skeletalMuscleMassKg"]
    bfm_num = metrics["bodyFatMassKg"]

    if isinstance(w_num, (int, float)) and w_num > 0:
        if isinstance(bfm_num, (int, float)) and bfm_num >= w_num:
            warnings.append(
                f"Discarded bodyFatMassKg ({bfm_num}) >= weightKg ({w_num}) during physiological check."
            )
            metrics["bodyFatMassKg"] = None
            confidence["bodyFatMassKg"] = "low"
            bfm_num = None

        if isinstance(smm_num, (int, float)) and smm_num >= w_num:
            warnings.append(
                f"Discarded skeletalMuscleMassKg ({smm_num}) >= weightKg ({w_num}) during physiological check."
            )
            metrics["skeletalMuscleMassKg"] = None
            confidence["skeletalMuscleMassKg"] = "low"
            smm_num = None

        if isinstance(smm_num, (int, float)) and isinstance(bfm_num, (int, float)):
            if (smm_num + bfm_num) > w_num + 0.05:
                warnings.append(
                    f"Discarded skeletalMuscleMassKg ({smm_num}) because SMM + BFM ({bfm_num}) exceeded weightKg ({w_num})."
                )
                metrics["skeletalMuscleMassKg"] = None
                confidence["skeletalMuscleMassKg"] = "low"
            elif (smm_num + bfm_num) > w_num:
                metrics["skeletalMuscleMassKg"] = round(float(w_num) - float(bfm_num), 2)

        # Physics contradiction checks (applies even when only a single candidate exists)
        pbf_num = metrics["bodyFatPercentage"]
        if isinstance(bfm_num, (int, float)) and isinstance(pbf_num, (int, float)):
            expected_pbf = 100.0 * float(bfm_num) / float(w_num)
            if abs(float(pbf_num) - expected_pbf) > 2.5:
                confidence["bodyFatPercentage"] = "low"
                warnings.append(
                    f"PBF / body fat percentage ({pbf_num}%) contradicts 100 * BFM / weight ({expected_pbf:.1f}%). Please verify."
                )

        bmi_num = metrics["bmi"]
        if (
            height_cm is not None
            and height_cm > 50.0
            and isinstance(bmi_num, (int, float))
        ):
            height_m = height_cm / 100.0
            expected_bmi = float(w_num) / (height_m ** 2)
            if abs(float(bmi_num) - expected_bmi) > 1.5:
                confidence["bmi"] = "low"
                warnings.append(
                    f"BMI ({bmi_num}) contradicts weight / height² ({expected_bmi:.1f}). Please verify."
                )

    for key in INBODY_METRIC_KEYS:
        if metrics[key] is None:
            confidence[key] = "low"
