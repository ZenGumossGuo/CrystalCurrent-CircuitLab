import base64
import io
import math
import os
import re
from functools import partial

try:
    import arabic_reshaper
    from bidi.algorithm import get_display
except Exception:
    arabic_reshaper = None
    get_display = None

try:
    import qrcode
except Exception:
    qrcode = None

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as _pdfcanvas
from reportlab.platypus import (
    Flowable, Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)
from reportlab.platypus.flowables import HRFlowable

_FONT = "STSong-Light"
_FONT_BOLD = "STSong-Light"
_FONT_AR = None
_FONT_AR_BOLD = None
_FONT_FALLBACK = "ReportCJK"
_FONT_FALLBACK_BOLD = "ReportCJK"
_FONT_SERIF = None
_FONT_SERIF_BOLD = None
_FONT_KR = None
_FONT_KR_BOLD = None
_FONT_JP = None
_FONT_INTL = None
_MAIN_CMAP = None
_FB_CMAP = None
_LANG = "zh"
_RTL = False
_font_ready = False
_MARGIN_X = 18 * mm
_MARGIN_Y = 18 * mm
_TOP = 22 * mm

_AR_RE = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]")
_AR_RUN = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+")

_INK = colors.HexColor("#1b2430")
_MUTED = colors.HexColor("#6b7785")
_ACCENT = colors.HexColor("#2563a8")
_LINE = colors.HexColor("#d6dde5")
_SOFT = colors.HexColor("#f5f7fa")
_WARN_BG = colors.HexColor("#fff7e2")
_WARN_LINE = colors.HexColor("#d99a00")

_HERE = os.path.dirname(os.path.abspath(__file__))
_BUNDLED_REGULAR = os.path.join(_HERE, "fonts", "ReportCJK-Regular.ttf")
_BUNDLED_BOLD = os.path.join(_HERE, "fonts", "ReportCJK-Bold.ttf")
_BUNDLED_SERIF = os.path.join(_HERE, "fonts", "ReportFangSong-Regular.ttf")
_BUNDLED_SERIF_BOLD = os.path.join(_HERE, "fonts", "ReportFangSong-Bold.ttf")
_BUNDLED_KR = os.path.join(_HERE, "fonts", "ReportKR-Regular.ttf")
_BUNDLED_KR_BOLD = os.path.join(_HERE, "fonts", "ReportKR-Bold.ttf")
_BUNDLED_JP = os.path.join(_HERE, "fonts", "ReportJP-Regular.ttf")
_BUNDLED_INTL = os.path.join(_HERE, "fonts", "ReportIntl-Regular.ttf")
_BUNDLED_AR_REGULAR = os.path.join(_HERE, "fonts", "ReportAR-Regular.ttf")
_BUNDLED_AR_BOLD = os.path.join(_HERE, "fonts", "ReportAR-Bold.ttf")

_REGULAR_CANDIDATES = (
    (_BUNDLED_REGULAR, 0),
    (r"C:\Windows\Fonts\msyh.ttc", 0),
    (r"C:\Windows\Fonts\msyh.ttf", 0),
    (r"C:\Windows\Fonts\simhei.ttf", 0),
    (r"C:\Windows\Fonts\simsun.ttc", 0),
)
_BOLD_CANDIDATES = (
    (_BUNDLED_BOLD, 0),
    (r"C:\Windows\Fonts\msyhbd.ttc", 0),
    (r"C:\Windows\Fonts\msyhbd.ttf", 0),
    (r"C:\Windows\Fonts\simhei.ttf", 0),
)
_SERIF_CANDIDATES = (
    (_BUNDLED_SERIF, 0),
    (r"C:\Windows\Fonts\simfang.ttf", 0),
) + _REGULAR_CANDIDATES
_SERIF_BOLD_CANDIDATES = (
    (_BUNDLED_SERIF_BOLD, 0),
    (_BUNDLED_SERIF, 0),
) + _BOLD_CANDIDATES
_KR_REGULAR_CANDIDATES = (
    (_BUNDLED_KR, 0),
    (r"C:\Windows\Fonts\batang.ttc", 0),
    (r"C:\Windows\Fonts\malgun.ttf", 0),
)
_KR_BOLD_CANDIDATES = (
    (_BUNDLED_KR_BOLD, 0),
    (_BUNDLED_KR, 0),
    (r"C:\Windows\Fonts\batangbd.ttc", 0),
    (r"C:\Windows\Fonts\malgunbd.ttf", 0),
)
_AR_REGULAR_CANDIDATES = (
    (_BUNDLED_AR_REGULAR, 0),
    (r"C:\Windows\Fonts\arial.ttf", 0),
    (r"C:\Windows\Fonts\tahoma.ttf", 0),
    (r"C:\Windows\Fonts\segoeui.ttf", 0),
    (r"C:\Windows\Fonts\arialuni.ttf", 0),
    (r"C:\Windows\Fonts\seguisym.ttf", 0),
)
_AR_BOLD_CANDIDATES = (
    (_BUNDLED_AR_BOLD, 0),
    (r"C:\Windows\Fonts\arialbd.ttf", 0),
    (r"C:\Windows\Fonts\tahomabd.ttf", 0),
    (r"C:\Windows\Fonts\segoeuib.ttf", 0),
    (r"C:\Windows\Fonts\arialuni.ttf", 0),
)


_JP_REGULAR_CANDIDATES = (
    (_BUNDLED_JP, 0),
) + _REGULAR_CANDIDATES
_JP_BOLD_CANDIDATES = (
    (_BUNDLED_JP, 0),
) + _BOLD_CANDIDATES
_INTL_REGULAR_CANDIDATES = (
    (_BUNDLED_INTL, 0),
) + _REGULAR_CANDIDATES
_INTL_BOLD_CANDIDATES = (
    (_BUNDLED_INTL, 0),
) + _BOLD_CANDIDATES

_PROBE_CJK = "Aa0+-=%.()/Ω元"
_PROBE_ASCII = "Aa0+-=%.()"
_PROBE_KR = "Aa0+-=%.()한"
_PROBE_JA = "Aa0+-=%.()あ漢電"
_PROBE_INTL = "Aa0+-=%.()ΩДäö"


def _covers(fontname, probe):
    try:
        mapping = pdfmetrics.getFont(fontname).face.charToGlyph
    except Exception:
        return True
    return all(mapping.get(ord(ch), 0) != 0 for ch in probe)


def _cmap_of(fontname):
    try:
        return set(pdfmetrics.getFont(fontname).face.charToGlyph.keys())
    except Exception:
        return None


def _register(name, candidates, probe=_PROBE_ASCII):
    for path, idx in candidates:
        if not os.path.exists(path):
            continue
        try:
            pdfmetrics.registerFont(TTFont(name, path, subfontIndex=idx))
        except Exception:
            continue
        if _covers(name, probe):
            return True
    return False


def _ensure_font(lang=None):
    global _font_ready, _FONT, _FONT_BOLD, _FONT_AR, _FONT_AR_BOLD
    global _FONT_FALLBACK, _FONT_FALLBACK_BOLD, _FONT_SERIF, _FONT_SERIF_BOLD
    global _FONT_KR, _FONT_KR_BOLD, _FONT_JP, _FONT_INTL, _MAIN_CMAP, _FB_CMAP
    short = str(lang or _LANG or "zh").lower().replace("_", "-")[:2]
    if not _font_ready:
        if _register("ReportCJK", _REGULAR_CANDIDATES, _PROBE_CJK):
            _FONT_FALLBACK = "ReportCJK"
            if _register("ReportCJK-Bold", _BOLD_CANDIDATES, _PROBE_CJK):
                _FONT_FALLBACK_BOLD = "ReportCJK-Bold"
            else:
                _FONT_FALLBACK_BOLD = "ReportCJK"
            try:
                pdfmetrics.registerFontFamily(
                    "ReportCJK", normal="ReportCJK", bold=_FONT_FALLBACK_BOLD,
                    italic="ReportCJK", boldItalic=_FONT_FALLBACK_BOLD)
            except Exception:
                pass
        else:
            pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
            _FONT_FALLBACK = "STSong-Light"
            _FONT_FALLBACK_BOLD = "STSong-Light"
        if _register("ReportSerif", _SERIF_CANDIDATES, _PROBE_CJK):
            _FONT_SERIF = "ReportSerif"
            if _register("ReportSerif-Bold", _SERIF_BOLD_CANDIDATES, _PROBE_CJK):
                _FONT_SERIF_BOLD = "ReportSerif-Bold"
            else:
                _FONT_SERIF_BOLD = "ReportSerif"
            try:
                pdfmetrics.registerFontFamily(
                    "ReportSerif", normal="ReportSerif", bold=_FONT_SERIF_BOLD,
                    italic="ReportSerif", boldItalic=_FONT_SERIF_BOLD)
            except Exception:
                pass
        if _register("ReportKR", _KR_REGULAR_CANDIDATES, _PROBE_KR):
            _FONT_KR = "ReportKR"
            if _register("ReportKR-Bold", _KR_BOLD_CANDIDATES, _PROBE_KR):
                _FONT_KR_BOLD = "ReportKR-Bold"
            else:
                _FONT_KR_BOLD = "ReportKR"
            try:
                pdfmetrics.registerFontFamily(
                    "ReportKR", normal="ReportKR", bold=_FONT_KR_BOLD,
                    italic="ReportKR", boldItalic=_FONT_KR_BOLD)
            except Exception:
                pass
        else:
            try:
                pdfmetrics.registerFont(UnicodeCIDFont("HYSMyeongJo-Medium"))
                _FONT_KR = "HYSMyeongJo-Medium"
                _FONT_KR_BOLD = "HYSMyeongJo-Medium"
            except Exception:
                pass
        if _register("ReportAR", _AR_REGULAR_CANDIDATES):
            _FONT_AR = "ReportAR"
            _FONT_AR_BOLD = "ReportAR" if not _register("ReportAR-Bold", _AR_BOLD_CANDIDATES) else "ReportAR-Bold"
            try:
                pdfmetrics.registerFontFamily(
                    "ReportAR", normal=_FONT_AR, bold=_FONT_AR_BOLD,
                    italic=_FONT_AR, boldItalic=_FONT_AR_BOLD)
            except Exception:
                pass
        if _register("ReportJP", _JP_REGULAR_CANDIDATES, _PROBE_JA):
            _FONT_JP = "ReportJP"
            try:
                pdfmetrics.registerFontFamily(
                    "ReportJP", normal="ReportJP", bold="ReportJP",
                    italic="ReportJP", boldItalic="ReportJP")
            except Exception:
                pass
        if _register("ReportIntl", _INTL_REGULAR_CANDIDATES, _PROBE_INTL):
            _FONT_INTL = "ReportIntl"
            try:
                pdfmetrics.registerFontFamily(
                    "ReportIntl", normal="ReportIntl", bold="ReportIntl",
                    italic="ReportIntl", boldItalic="ReportIntl")
            except Exception:
                pass
        _font_ready = True
    if short == "ko" and _FONT_KR:
        _FONT = _FONT_KR
        _FONT_BOLD = _FONT_KR_BOLD or _FONT_KR
    elif short == "ja" and _FONT_JP:
        _FONT = _FONT_JP
        _FONT_BOLD = _FONT_JP
    elif short in ("en", "de", "fr", "ru", "es") and _FONT_INTL:
        _FONT = _FONT_INTL
        _FONT_BOLD = _FONT_INTL
    elif _FONT_SERIF:
        _FONT = _FONT_SERIF
        _FONT_BOLD = _FONT_SERIF_BOLD or _FONT_SERIF
    else:
        _FONT = _FONT_FALLBACK
        _FONT_BOLD = _FONT_FALLBACK_BOLD
    _MAIN_CMAP = _cmap_of(_FONT)
    _FB_CMAP = _cmap_of(_FONT_FALLBACK)


def _set_mode(rtl):
    global _RTL
    _RTL = bool(rtl)


def _ar_font(bold=False):
    if bold:
        return _FONT_AR_BOLD or _FONT_BOLD
    return _FONT_AR or _FONT


def _fb_font(bold=False):
    return _FONT_FALLBACK_BOLD if bold else _FONT_FALLBACK


def _split_ar(s):
    out = []
    last = 0
    for m in _AR_RUN.finditer(s):
        if m.start() > last:
            out.append(("main", s[last:m.start()]))
        out.append(("ar", m.group(0)))
        last = m.end()
    if last < len(s):
        out.append(("main", s[last:]))
    return out or [("main", s)]


def _split_fallback(seg):
    if not _MAIN_CMAP or not _FB_CMAP or _FONT_FALLBACK == _FONT:
        return [("main", seg)]
    out = []
    buf = []
    kind = "main"
    for ch in seg:
        cp = ord(ch)
        k = "main" if (cp in _MAIN_CMAP or cp not in _FB_CMAP) else "fallback"
        if k != kind and buf:
            out.append((kind, "".join(buf)))
            buf = []
        kind = k
        buf.append(ch)
    if buf:
        out.append((kind, "".join(buf)))
    return out


def _shape(text):
    s = "" if text is None else str(text)
    if not s or get_display is None or not _AR_RE.search(s):
        return s
    try:
        return get_display(arabic_reshaper.reshape(s))
    except Exception:
        return s


def _escape(s):
    return (s.replace("&", "&amp;")
             .replace("<", "&lt;")
             .replace(">", "&gt;"))


def _rich(text, bold=False):
    """把阿语片段包进 Ar 字体标签，缺字符回退到 CJK 字体。"""
    s = _escape(_shape(text))
    pieces = []
    for kind, seg in _split_ar(s):
        if kind == "ar":
            if _FONT_AR:
                pieces.append('<font name="%s">%s</font>' % (_ar_font(bold), seg))
            else:
                pieces.append(seg)
        else:
            for fk, fseg in _split_fallback(seg):
                if fk == "fallback":
                    pieces.append('<font name="%s">%s</font>' % (_fb_font(bold), fseg))
                else:
                    pieces.append(fseg)
    return "".join(pieces)


def _detect_rtl(payload):
    if isinstance(payload, dict) and payload.get("rtl") is not None:
        return bool(payload.get("rtl"))
    parts = []
    if isinstance(payload, dict):
        for key in ("title", "meta", "footer", "page_text", "header_left"):
            val = payload.get(key)
            if isinstance(val, str):
                parts.append(val)
        for ex in (payload.get("extras") or []):
            if isinstance(ex, dict) and isinstance(ex.get("title"), str):
                parts.append(ex.get("title"))
    return bool(_AR_RE.search(" ".join(parts)))


def _esc(text):
    return _rich(text)


def _image(b64, max_w, max_h):
    if not b64:
        return None
    try:
        raw = base64.b64decode(str(b64).split(",", 1)[-1])
        from PIL import Image as PILImage
        with PILImage.open(io.BytesIO(raw)) as im:
            pw, ph = im.size
        if not pw or not ph:
            return None
        # 显式按 96 DPI 将像素尺寸换算为 pt，避免依赖导出倍数的隐式抵消
        w_pt = pw * 72.0 / 96.0
        h_pt = ph * 72.0 / 96.0
        scale = min(max_w / w_pt, max_h / h_pt, 1.0)
        return Image(io.BytesIO(raw), width=w_pt * scale, height=h_pt * scale)
    except Exception:
        # 解码失败返回 None，由调用处输出可见提示，避免静默缺图
        return None


def _qr_image(text, size):
    if not text or qrcode is None:
        return None
    try:
        qr = qrcode.QRCode(border=1, box_size=8,
                           error_correction=qrcode.constants.ERROR_CORRECT_L)
        qr.add_data(str(text))
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        buf.seek(0)
        return Image(buf, width=size, height=size)
    except Exception:
        return None


def _cell_para(text, bold, color, align):
    st = ParagraphStyle("cell", fontName=_FONT_BOLD if bold else _FONT,
                        fontSize=8.9, leading=11.6, textColor=color,
                        alignment=align, spaceBefore=0, spaceAfter=0)
    return Paragraph(_rich("" if text is None else text, bold), st)


def _table(rows, widths, right_from=None, bold_from_row=None):
    if not rows:
        return None
    body_color = colors.HexColor("#333b45")
    ncols = len(rows[0])
    cells = []
    for ri, row in enumerate(rows):
        out = []
        for ci in range(ncols):
            val = row[ci] if ci < len(row) else ""
            is_head = ri == 0
            bold = is_head or (bold_from_row is not None and ri >= bold_from_row)
            right = _RTL or (right_from is not None and ci >= right_from)
            align = TA_RIGHT if right else TA_LEFT
            color = colors.white if is_head else body_color
            out.append(_cell_para(val, bold, color, align))
        cells.append(out)
    t = Table(cells, colWidths=widths, repeatRows=1, hAlign="LEFT")
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), _INK),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SOFT]),
        ("BOX", (0, 0), (-1, -1), 0.6, _LINE),
        ("LINEBELOW", (0, 0), (-1, -1), 0.35, _LINE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ]
    t.setStyle(TableStyle(style))
    return t


def _draw_rich(canv, x, y, text, size, right=False):
    s = _shape(text)
    parts = []
    for kind, seg in _split_ar(s):
        if kind == "ar":
            parts.append((_ar_font(False), seg))
        else:
            for fk, fseg in _split_fallback(seg):
                parts.append((_fb_font(False) if fk == "fallback" else _FONT, fseg))
    total = sum(pdfmetrics.stringWidth(seg, f, size) for f, seg in parts)
    cur = x - total if right else x
    for f, seg in parts:
        canv.setFont(f, size)
        canv.drawString(cur, y, seg)
        cur += pdfmetrics.stringWidth(seg, f, size)


class _NumberedCanvas(_pdfcanvas.Canvas):
    def __init__(self, *args, **kwargs):
        self._footer_left = kwargs.pop("footer_left", "")
        self._footer_page = kwargs.pop("footer_page", "Page {n} / {m}")
        self._shape_fn = kwargs.pop("shape_fn", None)
        super().__init__(*args, **kwargs)
        self._pages = []

    def showPage(self):
        self._pages.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._pages)
        for state in self._pages:
            self.__dict__.update(state)
            self._draw_footer(total)
            super().showPage()
        super().save()

    def _draw_footer(self, total):
        self.saveState()
        self.setStrokeColor(_LINE)
        self.setLineWidth(0.6)
        self.line(_MARGIN_X, 12.5 * mm, A4[0] - _MARGIN_X, 12.5 * mm)
        self.setFont(_FONT, 7.6)
        self.setFillColor(_MUTED)
        if self._footer_left:
            _draw_rich(self, _MARGIN_X, 9 * mm, self._footer_left, 7.6)
        label = (self._footer_page or "").replace("{n}", str(self._pageNumber)).replace("{m}", str(total))
        if label:
            _draw_rich(self, A4[0] - _MARGIN_X, 9 * mm, label, 7.6, right=True)
        self.restoreState()


_CHART_COLORS = ["#2f81f7", "#f0883e", "#3fb950", "#db61a2", "#a371f7",
                 "#e3b341", "#39c5cf", "#f85149", "#8b949e", "#d29922"]


def _fmt_time(v):
    try:
        v = float(v)
    except Exception:
        return str(v)
    av = abs(v)
    if av == 0:
        return "0"
    if av < 1e-6:
        return ("%.3g" % (v * 1e9)) + " ns"
    if av < 1e-3:
        return ("%.3g" % (v * 1e6)) + " us"
    if av < 1:
        return ("%.3g" % (v * 1e3)) + " ms"
    return ("%.3g" % v) + " s"


def _fmt_num(v):
    try:
        v = float(v)
    except Exception:
        return "—" if v is None else str(v)
    if v != v or v in (float("inf"), float("-inf")):
        return "—"
    return "%.4g" % v


class _LineChart(Flowable):
    """多曲线折线图，使用矢量绘制。"""

    def __init__(self, t, series, width, height=70 * mm, title="", font=None):
        Flowable.__init__(self)
        self.t = list(t or [])
        self.series = list(series or [])
        self.width = float(width)
        self.height = float(height)
        self.title = title or ""
        self.font = font or _FONT

    def wrap(self, aw, ah):
        return (self.width, self.height + (12 if self.title else 0))

    def draw(self):
        c = self.canv
        w = self.width
        h = self.height
        if self.title:
            c.setFont(self.font, 8.4)
            c.setFillColor(_INK)
            c.drawString(0, h + 3, self.title)
        L = 36.0
        Rr = w - 10.0
        B = 20.0
        T = h - 8.0
        c.setFillColor(colors.white)
        c.setStrokeColor(_LINE)
        c.setLineWidth(0.6)
        c.rect(L, B, Rr - L, T - B, stroke=1, fill=1)
        if not self.series or len(self.t) < 2:
            c.setFont(self.font, 7)
            c.setFillColor(_MUTED)
            c.drawCentredString((L + Rr) / 2.0, (B + T) / 2.0, "-")
            return
        vmin = None
        vmax = None
        for s in self.series:
            for v in (s.get("values") or []):
                try:
                    v = float(v)
                except Exception:
                    continue
                vmin = v if vmin is None else min(vmin, v)
                vmax = v if vmax is None else max(vmax, v)
        if vmin is None:
            vmin, vmax = 0.0, 1.0
        if vmax <= vmin:
            pad0 = abs(vmax) * 0.5 or 1.0
            vmin -= pad0
            vmax += pad0
        pad = (vmax - vmin) * 0.08
        vlo = vmin - pad
        vhi = vmax + pad
        try:
            t0 = float(self.t[0])
            t1 = float(self.t[-1])
        except Exception:
            t0, t1 = 0.0, 1.0
        if t1 <= t0:
            t1 = t0 + 1.0

        def X(tv):
            return L + (float(tv) - t0) / (t1 - t0) * (Rr - L)

        def Y(vv):
            return B + (float(vv) - vlo) / (vhi - vlo) * (T - B)

        c.setFont(self.font, 6.4)
        for i in range(5):
            gv = vlo + (vhi - vlo) * i / 4.0
            gy = Y(gv)
            c.setStrokeColor(_LINE)
            c.setLineWidth(0.35)
            c.line(L, gy, Rr, gy)
            c.setFillColor(_MUTED)
            c.drawRightString(L - 3, gy - 2, ("%.4g" % gv))
        for i in range(3):
            tx = t0 + (t1 - t0) * i / 2.0
            xx = X(tx)
            c.setStrokeColor(_LINE)
            c.setLineWidth(0.35)
            c.line(xx, B, xx, B - 3)
            c.setFont(self.font, 6.2)
            c.setFillColor(_MUTED)
            c.drawCentredString(xx, B - 12, _fmt_time(tx))
        for idx, s in enumerate(self.series):
            col = s.get("color") or _CHART_COLORS[idx % len(_CHART_COLORS)]
            c.setStrokeColor(colors.HexColor(col))
            c.setLineWidth(1.3)
            path = c.beginPath()
            vals = s.get("values") or []
            n = min(len(self.t), len(vals))
            started = False
            for j in range(n):
                try:
                    xv = X(self.t[j])
                    yv = Y(vals[j])
                except Exception:
                    continue
                if not started:
                    path.moveTo(xv, yv)
                    started = True
                else:
                    path.lineTo(xv, yv)
            if started:
                c.drawPath(path, stroke=1, fill=0)
        if self.title:
            lx = Rr
            c.setFont(self.font, 6.6)
            for idx, s in enumerate(self.series):
                col = s.get("color") or _CHART_COLORS[idx % len(_CHART_COLORS)]
                label = str(s.get("name") or "")
                tw = c.stringWidth(label, self.font, 6.6)
                lx -= tw
                c.setFillColor(_INK)
                c.drawString(lx, h + 3, label)
                lx -= 10
                c.setFillColor(colors.HexColor(col))
                c.rect(lx, h + 3.5, 7, 6, stroke=0, fill=1)
                lx -= 8
                if lx < L:
                    break


class _PhasorPlot(Flowable):
    """相量图（复平面），使用矢量绘制。"""

    def __init__(self, vectors, width, height=76 * mm, font=None):
        Flowable.__init__(self)
        self.vectors = list(vectors or [])
        self.width = float(width)
        self.height = float(height)
        self.font = font or _FONT

    def wrap(self, aw, ah):
        return (self.width, self.height)

    def draw(self):
        c = self.canv
        w = self.width
        h = self.height
        cx = w / 2.0
        cy = h / 2.0
        rad = min(w, h) * 0.38
        c.setFillColor(colors.white)
        c.setStrokeColor(_LINE)
        c.setLineWidth(0.6)
        c.rect(0, 0, w, h, stroke=1, fill=1)
        c.setStrokeColor(_LINE)
        c.setLineWidth(0.35)
        for k in range(1, 5):
            c.circle(cx, cy, rad * k / 4.0, stroke=1, fill=0)
        c.setStrokeColor(_MUTED)
        c.setLineWidth(0.6)
        c.line(cx - rad - 6, cy, cx + rad + 6, cy)
        c.line(cx, cy - rad - 6, cx, cy + rad + 6)
        c.setFont(self.font, 6.2)
        c.setFillColor(_MUTED)
        c.drawString(cx + rad + 8, cy + 2, "Re")
        c.drawString(cx + 3, cy + rad + 8, "Im")
        mags = []
        for v in self.vectors:
            try:
                mags.append(abs(float(v.get("mag") or 0)))
            except Exception:
                continue
        max_mag = max(mags) if mags else 1.0
        if max_mag <= 0:
            max_mag = 1.0
        for v in self.vectors:
            try:
                mag = abs(float(v.get("mag") or 0))
                deg = float(v.get("phase") or 0)
            except Exception:
                continue
            th = math.radians(deg)
            rr = mag / max_mag * rad
            x = cx + rr * math.cos(th)
            y = cy + rr * math.sin(th)
            col = colors.HexColor("#F2A93B" if v.get("kind") == "I" else "#5B9CF8")
            c.setStrokeColor(col)
            c.setFillColor(col)
            c.setLineWidth(1.4)
            c.line(cx, cy, x, y)
            ux, uy = x - cx, y - cy
            n = math.hypot(ux, uy) or 1.0
            ux, uy = ux / n, uy / n
            tipx, tipy = x + ux * 5, y + uy * 5
            bx, by = x - ux * 2, y - uy * 2
            px, py = -uy * 3.0, ux * 3.0
            pth = c.beginPath()
            pth.moveTo(tipx, tipy)
            pth.lineTo(bx + px, by + py)
            pth.lineTo(bx - px, by - py)
            pth.close()
            c.drawPath(pth, stroke=0, fill=1)
            label = str(v.get("label") or "")
            if label:
                c.setFont(self.font, 6.2)
                c.setFillColor(_INK)
                c.drawString(x + ux * 7 + 1, y + uy * 7 - 2, label)


def build_report_pdf(payload):
    p = payload if isinstance(payload, dict) else {}
    _ensure_font(p.get("lang") or p.get("locale"))
    _set_mode(_detect_rtl(p))
    sec = p.get("sections") or {}

    def want(key):
        v = sec.get(key, True)
        if isinstance(v, str):
            return v.strip().lower() not in ("0", "false", "off", "")
        return bool(v)

    avail_w = A4[0] - 2 * _MARGIN_X
    story = []

    align = TA_RIGHT if _RTL else TA_LEFT
    st_title = ParagraphStyle("t", fontName=_FONT_BOLD, fontSize=21, leading=29,
                              spaceAfter=3, textColor=_INK, alignment=align)
    st_meta = ParagraphStyle("m", fontName=_FONT, fontSize=8.8, leading=13.5,
                             textColor=_MUTED, alignment=align)
    st_section = ParagraphStyle("h", fontName=_FONT_BOLD, fontSize=11.5, leading=16,
                                textColor=_INK, alignment=align)
    st_body = ParagraphStyle("b", fontName=_FONT, fontSize=8.9, leading=14.5,
                             textColor=colors.HexColor("#333b45"), alignment=align)
    st_caption = ParagraphStyle("c", fontName=_FONT, fontSize=8.4, leading=13,
                                alignment=TA_CENTER, textColor=_MUTED,
                                spaceBefore=4)
    st_kpi_label = ParagraphStyle("kl", fontName=_FONT, fontSize=7.6, leading=11,
                                  textColor=_MUTED, alignment=align)
    st_kpi_value = ParagraphStyle("kv", fontName=_FONT_BOLD, fontSize=12.5, leading=17,
                                  textColor=_INK, alignment=align)
    st_sub = ParagraphStyle("su", fontName=_FONT_BOLD, fontSize=9.4, leading=14,
                            textColor=_ACCENT, alignment=align)
    st_note = ParagraphStyle("no", fontName=_FONT, fontSize=8.6, leading=14,
                             textColor=_MUTED, alignment=align)

    counter = [0]

    # ===== 封面页 =====
    st_cover = ParagraphStyle("ct", fontName=_FONT_BOLD, fontSize=26, leading=36,
                              textColor=_INK, alignment=TA_CENTER)
    st_csub = ParagraphStyle("cs", fontName=_FONT, fontSize=11, leading=17,
                             textColor=_MUTED, alignment=TA_CENTER)
    st_clbl = ParagraphStyle("cl", fontName=_FONT_BOLD, fontSize=10.5, leading=16,
                             textColor=_INK, alignment=TA_LEFT)
    st_cval = ParagraphStyle("cv", fontName=_FONT, fontSize=10.5, leading=16,
                             textColor=_INK, alignment=TA_LEFT)

    story.append(Spacer(1, 46))
    story.append(Paragraph(_rich(p.get("title") or "电路分析报告", True), st_cover))
    if p.get("cover_sub"):
        story.append(Spacer(1, 6))
        story.append(Paragraph(_esc(p.get("cover_sub")), st_csub))
    story.append(Spacer(1, 30))

    big_qr = _qr_image(p.get("qr_text") or "", 88 * mm)
    if big_qr is not None:
        big_qr.hAlign = "CENTER"
        story.append(big_qr)
        story.append(Spacer(1, 10))
        story.append(Paragraph(_esc(p.get("qr_hint") or "扫码可在 App 中打开本电路"), st_csub))
    elif p.get("qr_text"):
        story.append(Paragraph(_esc(p.get("qr_missing") or "二维码未能生成"), st_csub))
        story.append(Spacer(1, 10))
    story.append(Spacer(1, 34))

    info_body = []
    for lbl, val in (
        (p.get("cover_name") or "名称", ""),
        (p.get("cover_date") or "日期", p.get("report_date") or ""),
        (p.get("cover_client") or "客户端", p.get("report_client") or ""),
        (p.get("cover_no") or "编号", p.get("report_no") or ""),
    ):
        info_body.append([Paragraph(_rich(lbl, True), st_clbl),
                          Paragraph(_esc(val) if val else "&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;&#160;", st_cval)])
    info = Table(info_body, colWidths=[30 * mm, avail_w - 44 * mm], hAlign="CENTER")
    info.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LINEBELOW", (1, 0), (1, -1), 0.7, _LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 10),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(info)
    story.append(PageBreak())

    # ===== 目录页 =====
    story.append(Spacer(1, 10))
    story.append(Paragraph(_rich(p.get("toc_head") or "本报告包含内容", True), st_section))
    story.append(Spacer(1, 12))
    toc_items = []
    if want("meta"):
        toc_items.append(p.get("meta_head") or "基本信息")
    if want("figure"):
        toc_items.append(p.get("figure_head") or "电路原理图")
    if want("nodes"):
        toc_items.append(p.get("nodes_head") or "结点电压")
    if want("components"):
        toc_items.append(p.get("comps_head") or "元件物理量")
    if want("targets"):
        toc_items.append(p.get("targets_head") or "目标量")
    if want("power"):
        toc_items.append(p.get("power_label") or "功率平衡")
    if want("warnings"):
        toc_items.append(p.get("warn_head") or "自检提示")
    if want("trgen"):
        toc_items.append(p.get("trgen_head") or "时域暂态")
    if want("second_order") and isinstance(p.get("second_order"), dict):
        toc_items.append(p.get("second_order", {}).get("title") or "二阶动态电路")
    if want("phasor") and isinstance(p.get("phasor"), dict):
        toc_items.append(p.get("phasor", {}).get("title") or "相量法与功率")
    for idx, item in enumerate(toc_items, 1):
        story.append(Paragraph("%02d&nbsp;&nbsp;%s" % (idx, _rich(item, False)), st_body))
        story.append(Spacer(1, 8))
    story.append(PageBreak())

    def sec_head(text):
        counter[0] += 1
        label = Paragraph("%02d&nbsp;&nbsp;%s" % (counter[0], _rich(text, True)), st_section)
        bar = Table([["", label]], colWidths=[2.6, avail_w - 2.6], hAlign="LEFT")
        bar.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, 0), _ACCENT),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ("LEFTPADDING", (1, 0), (1, 0), 8),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ]))
        return [Spacer(1, 12), bar, Spacer(1, 7)]

    def _kv_table(rows):
        body = []
        body_color = colors.HexColor("#333b45")
        for row in rows:
            vals = ["" if v is None else v for v in row]
            if len(vals) < 2:
                vals += [""] * (2 - len(vals))
            align = TA_RIGHT if _RTL else TA_LEFT
            body.append([_cell_para(vals[0], True, body_color, align),
                         _cell_para(vals[1], False, body_color, align)])
        t = Table(body, colWidths=[avail_w * 0.34, avail_w * 0.66], hAlign="LEFT")
        kv_style = [
            ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, _SOFT]),
            ("BOX", (0, 0), (-1, -1), 0.6, _LINE),
            ("LINEBELOW", (0, 0), (-1, -1), 0.35, _LINE),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]
        t.setStyle(TableStyle(kv_style))
        return t

    def kpi_row(items):
        n = len(items)
        if n == 0:
            return None
        unit = avail_w / n
        cells = [[Paragraph(_esc(str(l)), st_kpi_label) for l, _ in items],
                 [Paragraph(_rich(str(v), True), st_kpi_value) for _, v in items]]
        t = Table(cells, colWidths=[unit] * n, hAlign="LEFT")
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), _SOFT),
            ("BOX", (0, 0), (-1, -1), 0.6, _LINE),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, _LINE),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, 0), 8),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 1),
            ("TOPPADDING", (0, 1), (-1, 1), 0),
            ("BOTTOMPADDING", (0, 1), (-1, 1), 9),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        return t

    story.append(Spacer(1, 2))
    if p.get("body_title"):
        story.append(Paragraph(_esc(p.get("body_title")), st_meta))
        story.append(Spacer(1, 6))

    if want("meta"):
        kpis = p.get("kpis") or []
        cards = None
        if kpis:
            items = []
            for item in kpis:
                if isinstance(item, dict):
                    items.append((item.get("label") or "", item.get("value") or ""))
                elif isinstance(item, (list, tuple)) and len(item) >= 2:
                    items.append((item[0], item[1]))
            cards = kpi_row(items)
        if cards is not None:
            story.append(Spacer(1, 8))
            story.append(cards)
        elif p.get("meta"):
            story.append(Paragraph(_esc(p.get("meta")), st_meta))

    story.append(Spacer(1, 9))
    story.append(HRFlowable(width="100%", thickness=1.8, color=_ACCENT,
                            spaceBefore=0, spaceAfter=2))

    if want("figure"):
        img = _image(p.get("image"), avail_w - 26, 92 * mm)
        if img is not None:
            box = Table([[img]], colWidths=[avail_w], hAlign="LEFT")
            box.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                ("BOX", (0, 0), (-1, -1), 0.7, _LINE),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 12),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
            ]))
            story.extend(sec_head(p.get("figure_head") or "电路原理图"))
            story.append(KeepTogether([
                box,
                Paragraph(_esc(p.get("figure_caption") or "图 1　电路原理图"), st_caption),
            ]))
        elif p.get("image"):
            story.extend(sec_head(p.get("figure_head") or "电路原理图"))
            story.append(Paragraph(_esc(p.get("figure_missing") or "电路图未能插入（图像数据无效）"), st_note))

    nodes = p.get("nodes") or []
    if want("nodes") and nodes:
        story.extend(sec_head(p.get("nodes_head") or "结点电压"))
        tbl = _table([[p.get("col_node") or "结点", p.get("col_u") or "电压 U"]] + nodes,
                     [avail_w * 0.34, avail_w * 0.66], right_from=1)
        if tbl is not None:
            story.append(tbl)

    comps = p.get("components") or []
    if want("components") and comps:
        story.extend(sec_head(p.get("comps_head") or "元件物理量"))
        heads = [p.get("col_comp") or "元件", p.get("col_type") or "类型",
                 "I (A)", "U (V)", "P (W)"]
        tbl = _table([heads] + comps,
                     [avail_w * 0.20, avail_w * 0.14, avail_w * 0.22,
                      avail_w * 0.22, avail_w * 0.22], right_from=2)
        if tbl is not None:
            story.append(tbl)

    targets = p.get("targets") or []
    if want("targets") and targets:
        story.extend(sec_head(p.get("targets_head") or "目标量"))
        tbl = _table([[p.get("col_target") or "目标", p.get("col_value") or "数值",
                       p.get("col_src") or "来源"]] + targets,
                     [avail_w * 0.50, avail_w * 0.28, avail_w * 0.22], right_from=1,
                     bold_from_row=1)
        if tbl is not None:
            story.append(tbl)

    total = p.get("total_power")
    if want("power") and total is not None:
        story.extend(sec_head(p.get("power_label") or "功率平衡"))
        ok = p.get("power_ok")
        tint = _ACCENT if ok else _WARN_LINE
        state_text = p.get("power_state") or "—"
        value_text = (p.get("total_power_text") or str(total)) + " W"
        card = Table([[
            Paragraph(_esc("ΣP"), st_kpi_label),
            Paragraph(_esc(value_text), st_kpi_value),
            Paragraph(_esc(state_text), st_body),
        ]], colWidths=[avail_w * 0.30, avail_w * 0.30, avail_w * 0.40], hAlign="LEFT")
        card.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), _SOFT),
            ("BOX", (0, 0), (-1, -1), 0.6, tint),
            ("LINEBEFORE", (0, 0), (0, -1), 2.6, tint),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 9),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ]))
        story.append(card)

    warnings = p.get("warnings") or []
    if want("warnings") and warnings:
        story.extend(sec_head(p.get("warn_head") or "自检提示"))
        rows = [[Paragraph("·&nbsp;" + _esc(w), st_body)] for w in warnings]
        box = Table(rows, colWidths=[avail_w], hAlign="LEFT")
        box.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), _WARN_BG),
            ("BOX", (0, 0), (-1, -1), 0.6, _WARN_LINE),
            ("LINEBEFORE", (0, 0), (0, -1), 2.6, _WARN_LINE),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ]))
        story.append(box)

    trgen = p.get("transient_gen")
    if want("trgen") and isinstance(trgen, dict):
        charts = trgen.get("charts") or []
        if charts:
            story.extend(sec_head(trgen.get("title") or p.get("trgen_head") or "时域暂态"))
            params = trgen.get("params") or []
            if params:
                story.append(_kv_table(params))
                story.append(Spacer(1, 6))
            for ch in charts:
                series = ch.get("series") or []
                if not series:
                    continue
                story.append(_LineChart(trgen.get("t") or [], series, avail_w,
                                        title=ch.get("title") or "", font=_FONT))
                story.append(Spacer(1, 8))
            kt = trgen.get("keypoint") or {}
            kcols = kt.get("cols") or []
            krows = kt.get("rows") or []
            if kcols and krows:
                if kt.get("head"):
                    story.append(Paragraph(_rich(kt.get("head"), True), st_sub))
                    story.append(Spacer(1, 3))
                ncol = len(kcols)
                tbl = _table([kcols] + krows, [avail_w / ncol] * ncol, right_from=1)
                if tbl is not None:
                    story.append(tbl)
            if trgen.get("note"):
                story.append(Spacer(1, 4))
                story.append(Paragraph(_esc(trgen.get("note")), st_note))

    so = p.get("second_order")
    if want("second_order") and isinstance(so, dict) and so.get("ok", True):
        story.extend(sec_head(so.get("title") or p.get("so_head") or "二阶动态电路"))
        dmp = so.get("damping") or {}
        zeta = dmp.get("zeta")
        cards = kpi_row([
            (p.get("so_kpi_order") or "阶数", str(so.get("order") or "2")),
            (p.get("so_kpi_alpha") or "α", _fmt_num(dmp.get("alpha"))),
            (p.get("so_kpi_omega0") or "ω₀", _fmt_num(dmp.get("omega0"))),
            (p.get("so_kpi_zeta") or "ζ", "—" if zeta is None else _fmt_num(zeta)),
        ])
        if cards is not None:
            story.append(cards)
            story.append(Spacer(1, 8))
        params = so.get("params") or []
        if params:
            story.append(_kv_table(params))
            story.append(Spacer(1, 8))
        for ch in (so.get("charts") or []):
            series = ch.get("series") or []
            if not series:
                continue
            story.append(_LineChart(so.get("t") or [], series, avail_w,
                                    title=ch.get("title") or "", font=_FONT))
            story.append(Spacer(1, 8))
        kp = so.get("keypoint") or {}
        kcols = kp.get("cols") or []
        krows = kp.get("rows") or []
        if kcols and krows:
            if kp.get("head"):
                story.append(Paragraph(_rich(kp.get("head"), True), st_sub))
                story.append(Spacer(1, 3))
            ncol = len(kcols)
            tbl = _table([kcols] + krows, [avail_w / ncol] * ncol, right_from=1)
            if tbl is not None:
                story.append(tbl)
                story.append(Spacer(1, 6))
        exprs = so.get("expressions") or []
        if exprs:
            story.append(Paragraph(_rich(p.get("so_expr_head") or "解析表达式", True), st_sub))
            story.append(Spacer(1, 3))
            for e in exprs:
                story.append(Paragraph(_esc(e), st_body))
                story.append(Spacer(1, 2))
        if so.get("note"):
            story.append(Spacer(1, 4))
            story.append(Paragraph(_esc(so.get("note")), st_note))

    ph = p.get("phasor")
    if want("phasor") and isinstance(ph, dict):
        labels = ph.get("labels") or {}
        story.extend(sec_head(ph.get("title") or p.get("ph_head") or "相量法与功率"))
        vectors = ph.get("vectors") or []
        if vectors:
            story.append(Paragraph(_rich(labels.get("diagram") or "相量图", True), st_sub))
            story.append(Spacer(1, 3))
            story.append(_PhasorPlot(vectors, avail_w, font=_FONT))
            legend = (labels.get("voltage") or "电压") + " / " + (labels.get("current") or "电流")
            story.append(Paragraph(_esc(legend), st_caption))
            story.append(Spacer(1, 8))
        z = ph.get("z") or {}
        if z:
            story.append(Paragraph(_rich(labels.get("imp") or "阻抗与导纳", True), st_sub))
            story.append(Spacer(1, 3))
            zrows = [
                ["R", _fmt_num(z.get("R")) + " Ω"],
                ["X", _fmt_num(z.get("X")) + " Ω"],
                ["|Z|", _fmt_num(z.get("mag")) + " Ω ∠" + _fmt_num(z.get("phase")) + "°"],
                ["G", _fmt_num(z.get("G")) + " S"],
                ["B", _fmt_num(z.get("B")) + " S"],
            ]
            story.append(_kv_table(zrows))
            story.append(Spacer(1, 8))
        pw = ph.get("power") or {}
        if pw:
            story.append(Paragraph(_rich(labels.get("power") or "功率三角形", True), st_sub))
            story.append(Spacer(1, 3))
            nature = pw.get("nature") or "resistive"
            ntext = labels.get("natural") or nature
            prow = [
                ["P", _fmt_num(pw.get("P")) + " W"],
                ["Q", _fmt_num(pw.get("Q")) + " var"],
                ["S", _fmt_num(pw.get("S")) + " VA"],
                ["pf", _fmt_num(pw.get("pf")) + "（" + str(ntext) + "）"],
            ]
            story.append(_kv_table(prow))
            story.append(Spacer(1, 8))
        corr = ph.get("pf_correction") or {}
        if corr:
            story.append(Paragraph(_rich(labels.get("pfcorr") or "功率因数补偿", True), st_sub))
            story.append(Spacer(1, 3))
            crow = [
                [labels.get("target_pf") or "目标 pf", _fmt_num(corr.get("target_pf"))],
                [labels.get("before") or "补偿前", _fmt_num(corr.get("pf1"))],
                [labels.get("after") or "补偿后", _fmt_num(corr.get("pf2"))],
                [labels.get("capacitor") or "补偿电容 C", _fmt_num(corr.get("C")) + " F"],
                ["Qc", _fmt_num(corr.get("Qc")) + " var"],
            ]
            story.append(_kv_table(crow))
            story.append(Spacer(1, 8))
        mt = ph.get("max_power") or {}
        if mt:
            story.append(Paragraph(_rich(labels.get("maxpow") or "最大功率传输", True), st_sub))
            story.append(Spacer(1, 3))
            mrows = [
                ["Uoc(rms)", _fmt_num(mt.get("Uoc")) + " V"],
                ["Zi", _fmt_num(mt.get("ZiR")) + " + j" + _fmt_num(mt.get("ZiX")) + " Ω"],
            ]
            if mt.get("RL") is not None:
                mrows.append([labels.get("conjugate") or "共轭匹配",
                              "ZL=" + _fmt_num(mt.get("RL")) + " + j" + _fmt_num(mt.get("XL")) + " Ω"])
            if mt.get("Pmax") is not None:
                mrows.append(["Pmax", _fmt_num(mt.get("Pmax")) + " W"])
            if mt.get("modRL") is not None:
                mrows.append([labels.get("modmatch") or "模匹配",
                              "RL=" + _fmt_num(mt.get("modRL")) + " Ω, P=" + _fmt_num(mt.get("modP")) + " W"])
            story.append(_kv_table(mrows))
            story.append(Spacer(1, 8))

    extras = p.get("extras") or []
    for ex in extras:
        if not isinstance(ex, dict):
            continue
        groups = ex.get("groups") or []
        note = ex.get("note") or ""
        if not groups and not note:
            continue
        story.extend(sec_head(ex.get("title") or ex.get("key") or ""))
        for g in groups:
            if not isinstance(g, dict):
                continue
            cols = g.get("cols") or []
            rows = g.get("rows") or []
            if not rows:
                continue
            if g.get("head"):
                story.append(Paragraph(_rich(g.get("head"), True), st_sub))
                story.append(Spacer(1, 3))
            if cols:
                head = [str(c) for c in cols]
                n = len(head)
                body = []
                for row in rows:
                    vals = [("" if v is None else str(v)) for v in row]
                    if len(vals) < n:
                        vals += [""] * (n - len(vals))
                    body.append(vals[:n])
                tbl = _table([head] + body, [avail_w / n] * n,
                             right_from=1 if n > 1 else None)
            else:
                tbl = _kv_table(rows)
            if tbl is not None:
                story.append(tbl)
                story.append(Spacer(1, 5))
        if note:
            story.append(Paragraph(_esc(note), st_note))

    def _on_later(canv, doc):
        canv.saveState()
        canv.setFillColor(_MUTED)
        head_left = p.get("header_left") or p.get("title") or "电路分析报告"
        _draw_rich(canv, _MARGIN_X, A4[1] - 12.5 * mm, head_left, 7.6)
        canv.setStrokeColor(_LINE)
        canv.setLineWidth(0.6)
        canv.line(_MARGIN_X, A4[1] - 14.5 * mm, A4[0] - _MARGIN_X, A4[1] - 14.5 * mm)
        canv.restoreState()

    canvasmaker = partial(_NumberedCanvas,
                          footer_left=str(p.get("footer") or "莹川六号 · 电路分析系统"),
                          footer_page=p.get("page_text") or "Page {n} / {m}",
                          shape_fn=_shape)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4,
                            leftMargin=_MARGIN_X, rightMargin=_MARGIN_X,
                            topMargin=_TOP, bottomMargin=_MARGIN_Y,
                            title=str(p.get("title") or "电路分析报告"),
                            author="Crystal Current VI")
    doc.build(story, onFirstPage=lambda c, d: None, onLaterPages=_on_later,
              canvasmaker=canvasmaker)
    return buf.getvalue()