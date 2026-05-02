"""Markdown -> PDF 변환 (한글 지원, Malgun Gothic).

사용법:
  python scripts/md-to-pdf.py docs/기획안.md docs/기획안.pdf
"""
import sys
import re
from pathlib import Path

import markdown
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
)
from reportlab.platypus.flowables import HRFlowable

FONT_REGULAR = "MalgunGothic"
FONT_BOLD = "MalgunGothicBold"
pdfmetrics.registerFont(TTFont(FONT_REGULAR, "C:/Windows/Fonts/malgun.ttf"))
pdfmetrics.registerFont(TTFont(FONT_BOLD, "C:/Windows/Fonts/malgunbd.ttf"))

from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily(FONT_REGULAR, normal=FONT_REGULAR, bold=FONT_BOLD,
                   italic=FONT_REGULAR, boldItalic=FONT_BOLD)


def make_styles():
    base = getSampleStyleSheet()
    styles = {}
    styles["title"] = ParagraphStyle("title", parent=base["Title"],
        fontName=FONT_BOLD, fontSize=20, leading=26, spaceAfter=12, textColor=colors.HexColor("#111827"))
    styles["h1"] = ParagraphStyle("h1", parent=base["Heading1"],
        fontName=FONT_BOLD, fontSize=16, leading=22, spaceBefore=14, spaceAfter=8,
        textColor=colors.HexColor("#111827"))
    styles["h2"] = ParagraphStyle("h2", parent=base["Heading2"],
        fontName=FONT_BOLD, fontSize=13, leading=18, spaceBefore=10, spaceAfter=6,
        textColor=colors.HexColor("#1f2937"))
    styles["h3"] = ParagraphStyle("h3", parent=base["Heading3"],
        fontName=FONT_BOLD, fontSize=11, leading=15, spaceBefore=8, spaceAfter=4,
        textColor=colors.HexColor("#374151"))
    styles["body"] = ParagraphStyle("body", parent=base["BodyText"],
        fontName=FONT_REGULAR, fontSize=9.5, leading=14, spaceAfter=4,
        textColor=colors.HexColor("#1f2937"))
    styles["quote"] = ParagraphStyle("quote", parent=base["BodyText"],
        fontName=FONT_REGULAR, fontSize=9, leading=13, leftIndent=10,
        textColor=colors.HexColor("#4b5563"), borderColor=colors.HexColor("#9ca3af"),
        borderPadding=4, backColor=colors.HexColor("#f3f4f6"), spaceAfter=6)
    styles["bullet"] = ParagraphStyle("bullet", parent=base["BodyText"],
        fontName=FONT_REGULAR, fontSize=9.5, leading=13, leftIndent=14,
        bulletIndent=2, spaceAfter=2)
    styles["code"] = ParagraphStyle("code", parent=base["Code"],
        fontName=FONT_REGULAR, fontSize=8.5, leading=11,
        backColor=colors.HexColor("#f3f4f6"), borderPadding=4,
        leftIndent=6, rightIndent=6, spaceAfter=6,
        textColor=colors.HexColor("#111827"))
    return styles


def inline_md(text):
    """**bold** -> <b>, `code` -> <font>, [text](url) -> <link>."""
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)", r"<i>\1</i>", text)
    text = re.sub(r"`([^`]+)`", r'<font name="' + FONT_REGULAR + r'" backColor="#f3f4f6">\1</font>', text)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)",
                  r'<link href="\2" color="#2563eb">\1</link>', text)
    return text


def parse_table(lines, idx):
    """파이프 표 파싱. (rows, next_idx) 반환."""
    rows = []
    while idx < len(lines) and "|" in lines[idx]:
        line = lines[idx].strip()
        if not line.startswith("|"):
            break
        cells = [c.strip() for c in line.strip("|").split("|")]
        rows.append(cells)
        idx += 1
    # 두 번째 행이 구분선이면 제거
    if len(rows) >= 2 and all(re.match(r"^:?-+:?$", c) for c in rows[1]):
        rows.pop(1)
    return rows, idx


def build_table(rows, styles):
    if not rows:
        return None
    body_style = ParagraphStyle("td", parent=styles["body"], fontSize=8.5, leading=11)
    head_style = ParagraphStyle("th", parent=body_style, fontName=FONT_BOLD,
                                textColor=colors.white)
    data = []
    for i, row in enumerate(rows):
        st = head_style if i == 0 else body_style
        data.append([Paragraph(inline_md(c), st) for c in row])
    n_cols = max(len(r) for r in rows)
    avail = A4[0] - 30 * mm
    col_w = [avail / n_cols] * n_cols
    t = Table(data, colWidths=col_w, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#374151")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d1d5db")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1),
         [colors.white, colors.HexColor("#f9fafb")]),
    ]))
    return t


def md_to_flowables(md_text, styles):
    lines = md_text.split("\n")
    flow = []
    i = 0
    in_code = False
    code_buf = []

    while i < len(lines):
        line = lines[i]

        # 코드 블록
        if line.strip().startswith("```"):
            if in_code:
                flow.append(Paragraph(
                    "<br/>".join(l.replace(" ", "&nbsp;") for l in code_buf), styles["code"]))
                code_buf = []
                in_code = False
            else:
                in_code = True
            i += 1
            continue
        if in_code:
            code_buf.append(line.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
            i += 1
            continue

        stripped = line.strip()

        # 빈 줄
        if not stripped:
            flow.append(Spacer(1, 4))
            i += 1
            continue

        # 수평선
        if stripped.startswith("---"):
            flow.append(Spacer(1, 4))
            flow.append(HRFlowable(width="100%", thickness=0.5,
                                   color=colors.HexColor("#d1d5db")))
            flow.append(Spacer(1, 4))
            i += 1
            continue

        # 헤더
        if stripped.startswith("# "):
            flow.append(Paragraph(inline_md(stripped[2:]), styles["title"]))
            i += 1
            continue
        if stripped.startswith("## "):
            flow.append(Paragraph(inline_md(stripped[3:]), styles["h1"]))
            i += 1
            continue
        if stripped.startswith("### "):
            flow.append(Paragraph(inline_md(stripped[4:]), styles["h2"]))
            i += 1
            continue
        if stripped.startswith("#### "):
            flow.append(Paragraph(inline_md(stripped[5:]), styles["h3"]))
            i += 1
            continue

        # 인용
        if stripped.startswith("> "):
            buf = []
            while i < len(lines) and lines[i].strip().startswith("> "):
                buf.append(lines[i].strip()[2:])
                i += 1
            flow.append(Paragraph(inline_md(" ".join(buf)), styles["quote"]))
            continue

        # 표
        if stripped.startswith("|") and stripped.endswith("|"):
            rows, i = parse_table(lines, i)
            t = build_table(rows, styles)
            if t:
                flow.append(KeepTogether([t, Spacer(1, 6)]))
            continue

        # 리스트
        if re.match(r"^[-*]\s", stripped) or re.match(r"^\d+\.\s", stripped):
            buf = []
            while i < len(lines):
                l = lines[i].strip()
                m1 = re.match(r"^[-*]\s+(.*)", l)
                m2 = re.match(r"^\d+\.\s+(.*)", l)
                if m1:
                    buf.append(("•", m1.group(1)))
                    i += 1
                elif m2:
                    buf.append(("•", m2.group(1)))
                    i += 1
                else:
                    break
            for marker, content in buf:
                flow.append(Paragraph(inline_md(content), styles["bullet"],
                                      bulletText=marker))
            continue

        # 일반 단락
        buf = [stripped]
        i += 1
        while i < len(lines):
            nxt = lines[i].strip()
            if not nxt:
                break
            if (nxt.startswith("#") or nxt.startswith("|") or
                nxt.startswith(">") or nxt.startswith("```") or
                nxt.startswith("---") or
                re.match(r"^[-*]\s", nxt) or re.match(r"^\d+\.\s", nxt)):
                break
            buf.append(nxt)
            i += 1
        flow.append(Paragraph(inline_md(" ".join(buf)), styles["body"]))

    return flow


def add_page_number(canvas, doc):
    canvas.saveState()
    canvas.setFont(FONT_REGULAR, 8)
    canvas.setFillColor(colors.HexColor("#6b7280"))
    canvas.drawRightString(A4[0] - 15 * mm, 10 * mm, f"- {doc.page} -")
    canvas.restoreState()


def convert(md_path, pdf_path):
    md_text = Path(md_path).read_text(encoding="utf-8")
    styles = make_styles()
    flow = md_to_flowables(md_text, styles)
    doc = SimpleDocTemplate(
        str(pdf_path), pagesize=A4,
        leftMargin=15 * mm, rightMargin=15 * mm,
        topMargin=15 * mm, bottomMargin=15 * mm,
        title=Path(md_path).stem,
    )
    doc.build(flow, onFirstPage=add_page_number, onLaterPages=add_page_number)
    print(f"OK -> {pdf_path}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: python md-to-pdf.py <input.md> <output.pdf>")
        sys.exit(1)
    convert(sys.argv[1], sys.argv[2])
