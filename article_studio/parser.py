"""Verbatim-preserving Markdown/Text <-> DAJAVATA 9-block JSON converter.

Converts user-authored articles (with inline WebP images, headings, lists,
tables, callouts, quotes, dividers) into the exact block schema rendered by
dajavata/dist/app.js `blocksToHtml()` and static SEO pages, without altering
the author's prose.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Tuple

ALLOWED_BLOCK_TYPES = {
    "heading",
    "paragraph",
    "bulleted_list_item",
    "numbered_list_item",
    "table",
    "image",
    "callout",
    "quote",
    "divider",
}

_IMG_RE = re.compile(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$")
_H2_RE = re.compile(r"^#{1,3}\s+(.+?)\s*$")
_BULLET_RE = re.compile(r"^(?:[-*•▪▸])\s+(.+?)\s*$")
_NUM_RE = re.compile(r"^(\d+)[.)]\s+(.+?)\s*$")
_DIVIDER_RE = re.compile(r"^(?:---|===|\*\*\*)\s*$")
_TABLE_SEP_RE = re.compile(r"^\|?[\s:|\-]+\|?$")
_XSS_RE = re.compile(r"(?:<\s*/?\s*script|<\s*/?\s*iframe|javascript:|on\w+\s*=)", re.IGNORECASE)


def parse_markdown_to_blocks(raw_text: str) -> List[Dict[str, Any]]:
    """Parse user text/markdown into DAJAVATA 9-block JSON verbatim."""
    lines = (raw_text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")
    blocks: List[Dict[str, Any]] = []
    i = 0
    n = len(lines)

    while i < n:
        line = lines[i].strip()
        if not line:
            i += 1
            continue

        # 1. Divider
        if _DIVIDER_RE.match(line):
            blocks.append({"type": "divider"})
            i += 1
            continue

        # 2. Image: ![caption](url)
        m_img = _IMG_RE.match(line)
        if m_img:
            cap = m_img.group(1).strip()
            url = m_img.group(2).strip()
            blocks.append({"type": "image", "url": url, "caption": cap})
            i += 1
            continue

        # 3. Heading: ## Title
        m_h = _H2_RE.match(line)
        if m_h:
            blocks.append({"type": "heading", "level": 2, "text": m_h.group(1).strip()})
            i += 1
            continue

        # 4. Callout: [핵심] ... or 💡 ... or > [!NOTE] ...
        if line.startswith("[핵심]") or line.startswith("💡 "):
            txt = re.sub(r"^(?:\[핵심\]|💡)\s*", "", line).strip()
            if txt:
                blocks.append({"type": "callout", "text": txt})
            i += 1
            continue
        if re.match(r"^>\s*\[!(?:NOTE|TIP|IMPORTANT)\]", line, re.IGNORECASE):
            parts = []
            rest = re.sub(r"^>\s*\[!(?:NOTE|TIP|IMPORTANT)\]\s*", "", line, flags=re.IGNORECASE).strip()
            if rest:
                parts.append(rest)
            i += 1
            while i < n and lines[i].strip().startswith(">"):
                parts.append(lines[i].strip().lstrip(">").strip())
                i += 1
            if parts:
                blocks.append({"type": "callout", "text": " ".join(parts)})
            continue

        # 5. Quote: > ...
        if line.startswith(">"):
            q_parts = []
            while i < n and lines[i].strip().startswith(">"):
                q_parts.append(lines[i].strip().lstrip(">").strip())
                i += 1
            q_txt = " ".join(p for p in q_parts if p)
            if q_txt:
                blocks.append({"type": "quote", "text": q_txt})
            continue

        # 6. Markdown Table: | col1 | col2 |
        if "|" in line and line.count("|") >= 2:
            tbl_lines = []
            j = i
            while j < n and "|" in lines[j].strip() and lines[j].strip().count("|") >= 2:
                tbl_lines.append(lines[j].strip())
                j += 1
            if len(tbl_lines) >= 2:
                rows: List[List[str]] = []
                for idx_t, tl in enumerate(tbl_lines):
                    if idx_t == 1 and _TABLE_SEP_RE.match(tl) and "-" in tl:
                        continue
                    cells = [c.strip() for c in tl.strip("|").split("|")]
                    if any(cells):
                        rows.append(cells)
                if len(rows) >= 2:
                    max_cols = max(len(r) for r in rows)
                    norm_rows = [r + [""] * (max_cols - len(r)) for r in rows]
                    blocks.append({"type": "table", "has_header": True, "rows": norm_rows})
                    i = j
                    continue

        # 7. Bulleted list item
        m_b = _BULLET_RE.match(line)
        if m_b:
            blocks.append({"type": "bulleted_list_item", "text": m_b.group(1).strip()})
            i += 1
            continue

        # 8. Numbered list item
        m_num = _NUM_RE.match(line)
        if m_num:
            blocks.append({"type": "numbered_list_item", "text": m_num.group(2).strip()})
            i += 1
            continue

        # 9. Paragraph (merge contiguous plain lines until blank line or block marker)
        para_lines = [line]
        i += 1
        while i < n:
            nxt = lines[i].strip()
            if (
                not nxt
                or _DIVIDER_RE.match(nxt)
                or _IMG_RE.match(nxt)
                or _H2_RE.match(nxt)
                or _BULLET_RE.match(nxt)
                or _NUM_RE.match(nxt)
                or nxt.startswith(">")
                or nxt.startswith("[핵심]")
                or nxt.startswith("💡 ")
                or ("|" in nxt and nxt.count("|") >= 2)
            ):
                break
            para_lines.append(nxt)
            i += 1
        blocks.append({"type": "paragraph", "text": "\n".join(para_lines)})

    return blocks


def blocks_to_markdown(blocks: List[Dict[str, Any]]) -> str:
    """Convert existing DAJAVATA blocks JSON back to editable Markdown for post editing."""
    out: List[str] = []
    num_idx = 0
    for blk in blocks or []:
        if not isinstance(blk, dict):
            continue
        bt = blk.get("type")
        if bt != "numbered_list_item":
            num_idx = 0
        if bt == "heading":
            out.append(f"## {blk.get('text', '').strip()}")
            out.append("")
        elif bt == "paragraph":
            out.append(str(blk.get("text", "")).strip())
            out.append("")
        elif bt == "bulleted_list_item":
            out.append(f"- {str(blk.get('text', '')).strip()}")
        elif bt == "numbered_list_item":
            num_idx += 1
            out.append(f"{num_idx}) {str(blk.get('text', '')).strip()}")
        elif bt == "callout":
            out.append(f"[핵심] {str(blk.get('text', '')).strip()}")
            out.append("")
        elif bt == "quote":
            out.append(f"> {str(blk.get('text', '')).strip()}")
            out.append("")
        elif bt == "divider":
            out.append("---")
            out.append("")
        elif bt == "image":
            cap = str(blk.get("caption", "")).strip()
            url = str(blk.get("url", "")).strip()
            out.append(f"![{cap}]({url})")
            out.append("")
        elif bt == "table":
            rows = blk.get("rows") or []
            if rows:
                out.append("| " + " | ".join(str(c) for c in rows[0]) + " |")
                out.append("| " + " | ".join("---" for _ in rows[0]) + " |")
                for r in rows[1:]:
                    out.append("| " + " | ".join(str(c) for c in r) + " |")
                out.append("")
    return "\n".join(out).strip()


def auto_promote_headings(raw_text: str) -> str:
    """Detect standalone numbered section titles (e.g. '1. 제목', '① 제목') and promote to '## '."""
    lines = (raw_text or "").replace("\r\n", "\n").split("\n")
    out: List[str] = []
    sec_re = re.compile(r"^(?:(?:\d+\.\s+)|(?:[①-⑩]\s+)|(?:\[\d+\]\s+))(.{2,65})$")
    for idx, raw in enumerate(lines):
        s = raw.strip()
        prev_blank = idx == 0 or not lines[idx - 1].strip()
        if (
            s
            and not s.startswith("#")
            and not s.startswith("![")
            and prev_blank
            and sec_re.match(s)
            and not s.endswith(("다.", "요.", "음.", "함."))
        ):
            out.append(f"## {s}")
        else:
            out.append(raw)
    return "\n".join(out)


def validate_post(post: Dict[str, Any]) -> Tuple[bool, List[str]]:
    """Validate post schema, XSS safety, and no base64 images."""
    errs: List[str] = []
    if not isinstance(post, dict):
        return False, ["게시글 객체가 올바르지 않습니다."]
    if "html" in post:
        errs.append("보안 정책상 raw html 필드는 허용되지 않습니다.")
    for k in ("id", "title", "date", "blocks"):
        if not post.get(k):
            errs.append(f"필수 항목 누락: {k}")
    if post.get("id"):
        pid_s = str(post["id"])
        if not re.match(r"^[A-Za-z0-9._-]+$", pid_s) or ".." in pid_s or pid_s.startswith(".") or pid_s.endswith("."):
            errs.append("게시글 ID는 영문·숫자·밑줄·하이픈만 허용됩니다(경로 이동 문자열 금지).")
    if _XSS_RE.search(str(post.get("title", ""))):
        errs.append("제목에 허용되지 않는 스크립트/태그 패턴이 포함되어 있습니다.")

    qs = post.get("quick_scan")
    if isinstance(qs, dict):
        for qk in ("highlight", "summary"):
            if _XSS_RE.search(str(qs.get(qk, ""))):
                errs.append(f"핵심 요약({qk})에 허용되지 않는 태그가 포함되어 있습니다.")

    blocks = post.get("blocks") or []
    if not isinstance(blocks, list) or not blocks:
        errs.append("본문 블록이 비어 있습니다.")
    else:
        for idx, b in enumerate(blocks):
            if not isinstance(b, dict):
                errs.append(f"블록 #{idx + 1} 형식 오류")
                continue
            bt = b.get("type")
            if bt not in ALLOWED_BLOCK_TYPES:
                errs.append(f"허용되지 않는 블록 타입: {bt}")
            if bt == "image":
                u = str(b.get("url") or "").strip()
                if u.startswith("data:image/"):
                    errs.append(f"블록 #{idx + 1}: base64 이미지는 금지됩니다. WebP 파일 업로드를 사용하세요.")
                elif re.match(r"^(?:javascript|vbscript|data)\s*:", u, re.IGNORECASE):
                    errs.append(f"블록 #{idx + 1}: 보안상 허용되지 않는 이미지 URL 스킴입니다.")
                if not u:
                    errs.append(f"블록 #{idx + 1}: 이미지 URL이 비어 있습니다.")
            txt = str(b.get("text") or b.get("caption") or "")
            if _XSS_RE.search(txt):
                errs.append(f"블록 #{idx + 1}: 보안상 금지된 HTML/스크립트 패턴 감지")
            if bt == "table":
                for row in b.get("rows") or []:
                    for cell in row:
                        if _XSS_RE.search(str(cell)):
                            errs.append(f"블록 #{idx + 1}: 표 셀에 금지된 태그 패턴 감지")
    return len(errs) == 0, errs
