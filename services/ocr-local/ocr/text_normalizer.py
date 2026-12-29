"""Post-OCR lexical normalizer, Vietnamese accent folder, and date/numeric token parsers."""

from __future__ import annotations

import datetime
import re
import unicodedata

from .schemas import ConfidenceLevel

MIN_INBODY_UTC = datetime.datetime(2000, 1, 1, 0, 0, 0, tzinfo=datetime.timezone.utc)
FUTURE_TOLERANCE = datetime.timedelta(hours=24)

# Supports spaced ("2026.11.28. 21:03") and tight-kerning ("2026.11.28.21:03" / "2026.11.2821:03")
_DATE_270_EN_RE = re.compile(
    r"(?<!\d)(\d{4})\.\s*(\d{1,2})\.\s*(?:(\d{1,2})(?:\.\s*|\s+)(\d{1,2})|(\d{2})\.?\s*(\d{2}))\s*:\s*(\d{2})(?::(\d{2}))?(?!\d)"
)
# Supports spaced ("24. 12. 2025 07:42") and tight-kerning ("24.12.202507:42")
_DATE_270S_VI_RE = re.compile(
    r"(?<!\d)(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?\s*(\d{1,2})\s*:\s*(\d{2})(?::(\d{2}))?(?!\d)"
)

POST_OCR_FIXES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\(yg/m[2²?]\)", re.IGNORECASE), "(kg/m²)"),
    (re.compile(r"\(kg/m[2?]\)", re.IGNORECASE), "(kg/m²)"),
    (re.compile(r"\bkg/m2\b", re.IGNORECASE), "kg/m²"),
    (re.compile(r"\b(?:xeat|kcat|keal)\b", re.IGNORECASE), "kcal"),
    (re.compile(r"\(ke\)", re.IGNORECASE), "(kg)"),
    (
        re.compile(
            r"(?:Lượng|Luơng|Luong)\s*(?:calo|clo|lo)?\s*khuy[eếé]?n\s*ngh[iị]?\s*n[aạ]?p\s*v[àaáio]+",
            re.IGNORECASE,
        ),
        "Lượng calo khuyến nghị nạp vào",
    ),
    (
        re.compile(r"Ty\s*l\s*trao\s*đ[oổ]i\s*ch[tấ]\s*c[ơo]\s*ban", re.IGNORECASE),
        "Tỷ lệ trao đổi chất cơ bản",
    ),
    (re.compile(r"Kim\s+soát\s+cân\s+n(?:a|ă|ặ)?ng", re.IGNORECASE), "Kiểm soát cân nặng"),
    (re.compile(r"Kim\s+soát\s+lu(?:o|ơ|ợ)?ng\s+m[ōỡo]?", re.IGNORECASE), "Kiểm soát lượng mỡ"),
    (re.compile(r"Kim\s+soát\s+co\s+b[aăắ]?p", re.IGNORECASE), "Kiểm soát cơ bắp"),
    (re.compile(r"Trong\s+lu[oơ]ng\s+muc\s+tiêu", re.IGNORECASE), "Trọng lượng mục tiêu"),
    (re.compile(r"\bTrong\s+lu[oơ]ng\b", re.IGNORECASE), "Trọng lượng"),
    (re.compile(r"Đim\s+s[őốo]\s+InBody", re.IGNORECASE), "Điểm số InBody"),
    (re.compile(r"Tý\s+l\s+eo-hông", re.IGNORECASE), "Tỷ lệ eo-hông"),
    (re.compile(r"Mc\s+m\s+ni\s+tng", re.IGNORECASE), "Mức mỡ nội tạng"),
    (re.compile(r"\bMúrc\s+d\b", re.IGNORECASE), "Mức độ"),
    (re.compile(r"Thông\s+s\s+nghiên\s+cu", re.IGNORECASE), "Thông số nghiên cứu"),
    (re.compile(r"Lung\s+cơ\s+không\s+m\b", re.IGNORECASE), "Lượng cơ không mỡ"),
    (re.compile(r"\bKhi\s+lu[oơa]?ng\s+m[ōỡ]\b", re.IGNORECASE), "Khối lượng mỡ"),
    (re.compile(r"\bKhi\s+lu[oơa]?ng\b|\bKhi\s+lung\b", re.IGNORECASE), "Khối lượng"),
    (re.compile(r"co'xuong|coxuong", re.IGNORECASE), "cơ xương"),
    (re.compile(r"trong\s+co\s+the\b", re.IGNORECASE), "trong cơ thể"),
    (re.compile(r"Chi\s+só\s+khói\s+c[aơ]\s+th[éể]", re.IGNORECASE), "Chỉ số khối cơ thể"),
    (
        re.compile(r"Phán\s+tram\s+ch[äấ]t\s+béo\s+c[aơ]\s+th[éể]", re.IGNORECASE),
        "Phần trăm chất béo cơ thể",
    ),
    (re.compile(r"\bChiêu\s*cao\b", re.IGNORECASE), "Chiều cao"),
    (re.compile(r"\bTuitác\b", re.IGNORECASE), "Tuổi tác"),
    (re.compile(r"\bGiói\s*tính\b", re.IGNORECASE), "Giới tính"),
    (re.compile(r"\bNam\s*giói\b", re.IGNORECASE), "Nam giới"),
    (re.compile(r"Ngày\s+kim\s+tra\s*/\s*Thi\s+gian", re.IGNORECASE), "Ngày kiểm tra / Thời gian"),
    (re.compile(r"\bdi[èéê]m\b", re.IGNORECASE), "điểm"),
)


def normalize_inbody_ocr_text(text: str) -> str:
    """Clean deterministic OCR lexical artifacts while keeping numbers and units intact."""
    out = text.strip()
    if not out:
        return ""
    for pattern, replacement in POST_OCR_FIXES:
        out = pattern.sub(replacement, out)
    out = re.sub(r"(\d)(kcal|kg/m²)\b", r"\1 \2", out)
    out = re.sub(r"\s{2,}", " ", out)
    return out.strip()


def fold_vn(text: str) -> str:
    """Fold Vietnamese and Unicode diacritics into a lowercase ASCII skeleton."""
    replaced = text.replace("đ", "d").replace("Đ", "D")
    stripped = "".join(
        ch for ch in unicodedata.normalize("NFD", replaced) if unicodedata.category(ch) != "Mn"
    )
    return re.sub(r"\s+", " ", stripped).strip().lower()


def normalize_inbody_date_string(
    raw: str,
    now_utc: datetime.datetime | None = None,
) -> str | None:
    """Normalize InBody 270 / 270S timestamps (including tight-kerning 1280px OCR) to UTC ISO 8601."""
    s = raw.strip()
    if not s:
        return None
    now_dt = now_utc or datetime.datetime.now(datetime.timezone.utc)

    year = month = day = hour = minute = second = -1
    m_en = _DATE_270_EN_RE.search(s)
    if m_en:
        year = int(m_en.group(1))
        month = int(m_en.group(2))
        if m_en.group(3) is not None and m_en.group(4) is not None:
            day, hour = int(m_en.group(3)), int(m_en.group(4))
        else:
            day, hour = int(m_en.group(5)), int(m_en.group(6))
        minute = int(m_en.group(7))
        second = int(m_en.group(8)) if m_en.group(8) else 0
    else:
        m_vi = _DATE_270S_VI_RE.search(s)
        if m_vi:
            day, month, year = int(m_vi.group(1)), int(m_vi.group(2)), int(m_vi.group(3))
            hour, minute = int(m_vi.group(4)), int(m_vi.group(5))
            second = int(m_vi.group(6)) if m_vi.group(6) else 0
        else:
            return None

    try:
        dt = datetime.datetime(year, month, day, hour, minute, second, tzinfo=datetime.timezone.utc)
    except ValueError:
        return None

    if dt < MIN_INBODY_UTC or dt > now_dt + FUTURE_TOLERANCE:
        return None
    return dt.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def score_to_confidence(score: float, corroborated: bool = False) -> ConfidenceLevel:
    """Map raw ONNX recognition score + multi-section corroboration into contract enum."""
    if corroborated and score >= 0.78:
        return "high"
    if score >= 0.90:
        return "high"
    if score >= 0.72:
        return "medium"
    return "low"


def parse_signed_float(text: str) -> float | None:
    """Extract a signed decimal number supporting Vietnamese comma decimals and Unicode minus."""
    normalized = (
        text.replace("−", "-")
        .replace("–", "-")
        .replace("—", "-")
        .replace(",", ".")
    )
    m = re.search(r"([-+]?\d+(?:\.\d+)?)", normalized)
    if not m:
        return None
    val = float(m.group(1))
    return 0.0 if val == 0.0 else val
