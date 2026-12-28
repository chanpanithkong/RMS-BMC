"""Report files: CSV, Excel and PDF, in English or Khmer (FR-RPT-023).

All three are laid out from the same report data (services/reports.run), so the figures are the ones on screen. Excel keeps
real numbers and dates. PDF is rendered by WeasyPrint, whose text engine joins Khmer letters correctly; its system
libraries and the Noto Khmer font are installed by the Dockerfile.
"""
import csv
import io
import re
import uuid
from datetime import date, datetime
from decimal import Decimal
from html import escape
from zoneinfo import ZoneInfo

from fastapi.encoders import jsonable_encoder
from sqlalchemy import select

from app.core.exceptions import AppError, BusinessRuleError
from app.i18n.km_reports import REPORT_WORDS
from app.models import Branch, Restaurant, User

MEDIA = {
    "csv": "text/csv; charset=utf-8",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
}
PDF_MAX_ROWS = 3000  # about 100 pages; Excel has no such limit

_MONEY = re.compile(r"sales|amount|total|cost|value|discount|refund|charge|tax|fee|price|expense|revenue|margin|paid|balance|base|commission|spend|net|gross", re.I)
_NOT_MONEY = re.compile(r"(?<!dis)count|qty|quantity|orders|tickets|items|minutes|hours|visits|_no$|currency|method|name", re.I)
_PCT = re.compile(r"pct|percent|share", re.I)


class _Words:
    def __init__(self, lang: str):
        self.km = lang == "km"

    def __call__(self, text: str) -> str:
        return REPORT_WORDS.get(text, text) if self.km else text


def label(key: str) -> str:
    text = str(key).replace("_", " ")
    return text[:1].upper() + text[1:]


def _kind(key: str, value) -> str:
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        return "text"
    if key == "rate" or _PCT.search(key):
        return "pct"
    if _MONEY.search(key) and not _NOT_MONEY.search(key):
        return "money"
    return "number"


class _Layout:
    """The report as titled blocks: (title, pairs) for summaries and (title, columns, rows) for tables."""

    def __init__(self, db, data: dict, lang: str, branch: Branch):
        self.w = _Words(lang)
        self.data, self.branch = data, branch
        self.tz = ZoneInfo(branch.timezone)
        self.restaurant = db.get(Restaurant, branch.restaurant_id)
        self.names = self._people(db, data)
        summary = data.get("summary") or {}
        scalars = {k: v for k, v in summary.items() if not isinstance(v, (dict, list)) and k not in ("note", "basis")}
        self.summaries = [(self.w("Summary"), scalars)] if scalars else []
        self.summaries += [(self.w(label(k)), v) for k, v in summary.items() if isinstance(v, dict) and v]
        lists = [(self.w(label(k)), v) for k, v in summary.items() if isinstance(v, list) and v and isinstance(v[0], dict)]
        self.tables = [(t, self._columns(rows), rows) for t, rows in ([(self.w("Details"), data["rows"])] if data["rows"] or not lists else []) + lists]
        self.notes = [str(x) for x in (data.get("note"), summary.get("basis"), summary.get("note")) if x]

    @staticmethod
    def _people(db, data: dict) -> dict:
        ids = {v for r in data["rows"] for k, v in r.items() if k.endswith("_by") and isinstance(v, uuid.UUID)}
        return dict(db.execute(select(User.id, User.full_name).where(User.id.in_(ids))).all()) if ids else {}

    @staticmethod
    def _columns(rows: list[dict]) -> list[str]:
        """Every column that appears; internal ids are left out, as on the screen."""
        return [k for k in dict.fromkeys(k for r in rows for k in r) if not (k.endswith("_id") or k == "id")]

    def title(self) -> str:
        return self.w(self.data["name"])

    def org(self) -> str:
        r = self.restaurant
        return (r.name_km if self.w.km and r.name_km else r.name_en) if r else ""

    def branch_name(self) -> str:
        return self.branch.name_km if self.w.km and self.branch.name_km else self.branch.name_en

    def period(self) -> str:
        a, b = self.data["from"], self.data["to"]
        return f"{a:%d/%m/%Y}" if a == b else f"{a:%d/%m/%Y} – {b:%d/%m/%Y}"

    def generated(self) -> str:
        return self.w("Generated {0} by {1}").replace("{0}", f"{self.data['generated_at'].astimezone(self.tz):%d/%m/%Y %H:%M}").replace("{1}", self.data["generated_by"])

    def text(self, key: str, v) -> str:
        """A value as people read it."""
        if v is None or v == "":
            return "—"
        if isinstance(v, bool):
            return self.w("Yes" if v else "No")
        if isinstance(v, uuid.UUID):
            return self.names.get(v, str(v)[:8])
        if isinstance(v, datetime):
            return f"{v.astimezone(self.tz) if v.tzinfo else v:%d/%m/%Y %H:%M}"
        if isinstance(v, date):
            return f"{v:%d/%m/%Y}"
        if isinstance(v, dict):
            return ", ".join(f"{self.w(label(k))}: {self.text(k, x)}" for k, x in v.items())
        if isinstance(v, (list, tuple)):
            return "; ".join(self.text(key, x) for x in v) or "—"
        kind = _kind(key, v)
        if kind == "money":
            digits = 4 if 0 < abs(v) < 0.01 else 2  # the cost of one gram is less than a cent
            return f"-${-v:,.{digits}f}" if v < 0 else f"${v:,.{digits}f}"
        if kind == "pct":
            return f"{v:,.2f}".rstrip("0").rstrip(".") + "%"
        if kind == "number":
            return f"{v:,.3f}".rstrip("0").rstrip(".") if isinstance(v, (float, Decimal)) else f"{v:,}"
        return self.w(str(v))


# ---------------------------------------------------------------- CSV
def to_csv(data: dict) -> bytes:
    data = jsonable_encoder(data)
    buf = io.StringIO()
    rows = data["rows"]
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(dict.fromkeys(k for r in rows for k in r)))
        w.writeheader()
        w.writerows(rows)
    buf.write(f"\n# {data['name']} {data['from']}..{data['to']} branch {data['branch']} generated {data['generated_at']} by {data['generated_by']}. {data['note']}\n")
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


# ---------------------------------------------------------------- Excel
def _to_xlsx(lay: _Layout) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = lay.data["id"]
    face = "Khmer OS Battambang" if lay.w.km else "Calibri"
    bold, plain = Font(name=face, bold=True), Font(name=face)
    head_font, head_fill = Font(name=face, bold=True, color="FFFFFF"), PatternFill("solid", start_color="1F2937")
    widths: dict[int, int] = {}
    formats = {"money": '"$"#,##0.00;[Red]-"$"#,##0.00', "pct": '0.0#"%"', "number": "#,##0.###"}

    def put(row: int, col: int, key: str, value, font=plain) -> None:
        cell = ws.cell(row=row, column=col)
        cell.font = font
        kind = _kind(key, value)
        if kind != "text":
            cell.value, cell.number_format = value, formats[kind]
            if kind == "number" and value == int(value):
                cell.number_format = "#,##0"
        elif isinstance(value, datetime):
            cell.value, cell.number_format = value.astimezone(lay.tz).replace(tzinfo=None) if value.tzinfo else value, "dd/mm/yyyy hh:mm"
        elif isinstance(value, date):
            cell.value, cell.number_format = value, "dd/mm/yyyy"
        else:
            cell.value = "" if value is None else lay.text(key, value)
            cell.data_type = "s"  # text stays text: a name that starts with "=" must never run as a formula
        widths[col] = max(widths.get(col, 0), len(lay.text(key, value)))

    for text, font in ((lay.org(), Font(name=face, bold=True, size=14)), (lay.title(), Font(name=face, bold=True, size=12)),
                       (f"{lay.w('Branch')}: {lay.branch_name()}", plain), (f"{lay.w('Period')}: {lay.period()}", plain), (lay.generated(), plain)):
        ws.append([text])
        ws.cell(row=ws.max_row, column=1).font = font
    row = ws.max_row + 2
    for title, pairs in lay.summaries:
        ws.cell(row=row, column=1, value=title).font = bold
        for k, v in pairs.items():
            row += 1
            put(row, 1, "", lay.w(label(k)))
            put(row, 2, k, v)
        row += 2
    for n, (title, columns, rows) in enumerate(lay.tables):
        ws.cell(row=row, column=1, value=title).font = bold
        row += 1
        if not rows:
            ws.cell(row=row, column=1, value=lay.w("No data for this period")).font = plain
            row += 2
            continue
        first = row
        for c, k in enumerate(columns, 1):
            cell = ws.cell(row=row, column=c, value=lay.w(label(k)))
            cell.font, cell.fill, cell.alignment = head_font, head_fill, Alignment(vertical="center", wrap_text=True)
            widths[c] = max(widths.get(c, 0), len(str(cell.value)))
        for r in rows:
            row += 1
            for c, k in enumerate(columns, 1):
                put(row, c, k, r.get(k))
        if n == 0:
            ws.auto_filter.ref = f"A{first}:{get_column_letter(len(columns))}{row}"
        row += 2
    for note in lay.notes:
        ws.cell(row=row, column=1, value=lay.w(note)).font = Font(name=face, italic=True, color="6B7280")
        row += 1
    for c, width in widths.items():
        ws.column_dimensions[get_column_letter(c)].width = min(max(width + 3, 10), 48)
    ws.page_setup.orientation, ws.page_setup.paperSize, ws.page_setup.fitToHeight = "landscape", ws.PAPERSIZE_A4, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


# ---------------------------------------------------------------- PDF
_CSS = """
@page { size: A4 %(orient)s; margin: 14mm 12mm 16mm;
  @bottom-left { content: "%(left)s"; font: 7.5pt 'Noto Sans', 'Noto Sans Khmer'; color: #6b7280 }
  @bottom-right { content: "%(page)s " counter(page) " / " counter(pages); font: 7.5pt 'Noto Sans', 'Noto Sans Khmer'; color: #6b7280 } }
body { font: 8.5pt/1.5 'Noto Sans', 'Noto Sans Khmer', sans-serif; color: #111827 }
h1 { font-size: 14pt; margin: 0 } .org { font-size: 10pt; font-weight: 600; color: #374151 } .meta { color: #4b5563; margin: 1mm 0 5mm }
h2 { font-size: 10pt; margin: 5mm 0 1.5mm; break-after: avoid }
table { width: 100%%; border-collapse: collapse } thead { display: table-header-group } tr { break-inside: avoid }
th { background: #1f2937; color: #fff; text-align: left; font-weight: 600; vertical-align: bottom } th, td { padding: 1.3mm 1.8mm }
td { border-bottom: .2mm solid #e5e7eb; overflow-wrap: anywhere; vertical-align: top } .n { text-align: right; white-space: nowrap }
.kv { width: auto; min-width: 50%% } .kv td:first-child { color: #4b5563; padding-right: 8mm } .note { color: #6b7280; margin-top: 4mm; font-size: 7.5pt }
"""


def html_to_pdf(html: str) -> bytes:
    try:
        from weasyprint import HTML
    except (ImportError, OSError) as e:  # OSError: Pango isn't installed (a computer without the Docker image)
        raise AppError("PDF_NOT_AVAILABLE", "PDF files can't be made on this server. Use Excel, or run the server with Docker.", 501) from e

    def no_fetch(url, *args, **kwargs):  # report text must never make the server open files or addresses
        raise ValueError("External content is not allowed in reports.")

    return HTML(string=html, url_fetcher=no_fetch).write_pdf()


def _css_text(s: str) -> str:
    return s.replace("\\", "\\\\").replace('"', '\\"').replace("<", "").replace("\n", " ")


def report_html(lay: _Layout) -> str:
    wide = any(len(c) > 7 for _, c, _ in lay.tables)
    css = _CSS % {"orient": "landscape" if wide else "portrait", "left": _css_text(f"{lay.org()} · {lay.title()} · {lay.period()}"), "page": lay.w("Page")}
    out = [f"<html lang='{'km' if lay.w.km else 'en'}'><head><meta charset='utf-8'><title>{escape(lay.title())}</title><style>{css}</style></head><body>",
           f"<div class='org'>{escape(lay.org())}</div><h1>{escape(lay.title())}</h1>",
           f"<div class='meta'>{escape(lay.w('Branch'))}: {escape(lay.branch_name())} &nbsp;·&nbsp; {escape(lay.w('Period'))}: {lay.period()} &nbsp;·&nbsp; {escape(lay.generated())}</div>"]
    for title, pairs in lay.summaries:
        out.append(f"<h2>{escape(title)}</h2><table class='kv'>")
        out += [f"<tr><td>{escape(lay.w(label(k)))}</td><td class='n'>{escape(lay.text(k, v))}</td></tr>" for k, v in pairs.items()]
        out.append("</table>")
    for title, columns, rows in lay.tables:
        out.append(f"<h2>{escape(title)}</h2>")
        if not rows:
            out.append(f"<p>{escape(lay.w('No data for this period'))}</p>")
            continue
        right = {k for k in columns if any(_kind(k, r.get(k)) != "text" for r in rows)}
        cls = {k: " class='n'" if k in right else "" for k in columns}
        out.append("<table><thead><tr>" + "".join(f"<th{' style=text-align:right' if k in right else ''}>{escape(lay.w(label(k)))}</th>" for k in columns) + "</tr></thead><tbody>")
        out += ["<tr>" + "".join(f"<td{cls[k]}>{escape(lay.text(k, r.get(k)))}</td>" for k in columns) + "</tr>" for r in rows]
        out.append("</tbody></table>")
    out += [f"<p class='note'>{escape(lay.w(n))}</p>" for n in lay.notes]
    return "".join(out) + "</body></html>"


def render(db, data: dict, fmt: str, lang: str, branch: Branch) -> bytes:
    if fmt == "csv":
        return to_csv(data)
    if fmt not in MEDIA:
        raise BusinessRuleError("FORMAT_NOT_AVAILABLE", "Choose csv, xlsx or pdf.")
    lay = _Layout(db, data, lang, branch)
    if fmt == "xlsx":
        return _to_xlsx(lay)
    if sum(len(rows) for _, _, rows in lay.tables) > PDF_MAX_ROWS:
        raise BusinessRuleError("REPORT_TOO_LONG", "This report is too long for PDF. Choose a shorter period, or use Excel.")
    return html_to_pdf(report_html(lay))
