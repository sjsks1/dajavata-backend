"""Safe GitHub-only publisher with dirty-tree guard, 6-path atomic sync, self-hosted images, and sitemap.xml sync.

Rules enforced:
- Never modifies any homepage JS/HTML/CSS/main.py source code.
- Only touches: 3x company_db.json, 2x company_images/ dirs, and dajavata/dist/sitemap.xml.
- Aborts safely (no stash/rebase) if deploy repo has any uncommitted changes outside those allowed paths.
- Handles hourly GitHub Actions (update-data.yml) push races via pull --rebase + up to 2 retries.
- Syncs all updated data/image/sitemap files to both deploy clone and local vibcoding workspace.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from xml.sax.saxutils import escape as xml_escape

import config
import git_utils
import static_page_gen
import validator

logger = config.setup_logger("posting_bot.publisher")

KST = timezone(timedelta(hours=9))
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"

ALLOWED_DIRTY_EXACT = {p.as_posix() for p in config.COMPANY_DB_REL_PATHS} | {
    config.SITEMAP_REL_PATH.as_posix(),
    config.LLMS_TXT_REL_PATH.as_posix(),
    config.LLMS_FULL_REL_PATH.as_posix(),
    config.RSS_REL_PATH.as_posix(),
    "dajavata/dist/index.html",
}
ALLOWED_DIRTY_PREFIXES = tuple(
    d.as_posix().rstrip("/") + "/"
    for d in (*config.COMPANY_IMAGES_REL_DIRS, config.COMPANY_STATIC_REL_DIR)
)


class DirtyWorkingTreeError(RuntimeError):
    """Raised when the deploy git repo has unrelated uncommitted changes."""


def _is_allowed_repo_path(rel_path: str) -> bool:
    norm = rel_path.replace("\\", "/").lstrip("./")
    if norm in ALLOWED_DIRTY_EXACT:
        return True
    if any(norm.startswith(pref) for pref in ALLOWED_DIRTY_PREFIXES):
        return True
    return False


def assert_clean_deploy_repo(deploy_repo: Path, git_exe: Optional[str] = None) -> None:
    """Abort safely if any uncommitted file exists outside allowed data/image/sitemap paths."""
    dirty = git_utils.get_status_porcelain(deploy_repo, git_exe=git_exe)
    unrelated = [(st, p) for st, p in dirty if not _is_allowed_repo_path(p)]
    if unrelated:
        lines = "\n".join(f"  - [{st.strip() or '??'}] {p}" for st, p in unrelated)
        raise DirtyWorkingTreeError(
            "배포 저장소에 커밋되지 않은 다른 작업 파일이 감지되어 안전하게 중단합니다.\n"
            f"대상 경로: {deploy_repo}\n"
            f"감지된 파일:\n{lines}\n"
            "수동 홈페이지 작업을 먼저 커밋하거나 정리한 뒤 다시 실행해 주세요. "
            "(자동 stash/강제 rebase는 수행하지 않습니다.)"
        )


def _atomic_write_text(target_path: Path, text: str) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=str(target_path.parent),
        prefix=f".{target_path.name}.",
        suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_name, target_path)
    except Exception:
        if os.path.exists(tmp_name):
            try:
                os.remove(tmp_name)
            except OSError:
                pass
        raise


def atomic_write_json(target_path: Path, data: Dict[str, Any]) -> None:
    """Write JSON atomically via temp file + parse verification + os.replace."""
    serialized = json.dumps(data, ensure_ascii=False, indent=2)
    json.loads(serialized)
    _atomic_write_text(target_path, serialized)


def load_company_db(db_path: Path) -> Dict[str, Any]:
    if not db_path.is_file():
        return {"posts": [], "updated_at": ""}
    with open(db_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict) or not isinstance(data.get("posts"), list):
        raise ValueError(f"company_db.json 구조가 손상되었습니다: {db_path}")
    return data


def merge_post_into_db(
    existing_db: Dict[str, Any],
    new_post: Dict[str, Any],
    check_quality: bool = True,
) -> Tuple[Dict[str, Any], str]:
    """Insert new_post at index 0 (or update in-place if same id exists). Returns (merged_db, action)."""
    validator.validate_post(new_post, check_quality=check_quality)

    old_posts: List[Dict[str, Any]] = list(existing_db.get("posts", []))
    new_id = new_post["id"]

    updated_posts: List[Dict[str, Any]] = []
    found = False
    for p in old_posts:
        if isinstance(p, dict) and p.get("id") == new_id:
            updated_posts.append(new_post)
            found = True
        else:
            updated_posts.append(p)

    if not found:
        updated_posts.insert(0, new_post)
        action = "inserted"
    else:
        action = "updated"

    validator.validate_merge(old_posts, updated_posts, new_id)

    merged_db = {
        "posts": updated_posts,
        "updated_at": datetime.now(KST).isoformat(timespec="seconds"),
    }
    return merged_db, action


def update_sitemap_xml(
    sitemap_path: Path,
    posts: List[Dict[str, Any]],
    site_base_url: str = config.SITE_BASE_URL,
) -> bool:
    """Preserve all existing URLs and upsert ?view=company + every company-detail post URL."""
    if not sitemap_path.is_file():
        logger.warning("sitemap.xml 파일이 없어 갱신을 건너뜁니다: %s", sitemap_path)
        return False

    tree = ET.parse(sitemap_path)
    root = tree.getroot()

    entries: List[Dict[str, str]] = []
    index_by_loc: Dict[str, int] = {}

    for url_el in root.findall(f"{{{SITEMAP_NS}}}url") or root.findall("url"):
        loc_el = url_el.find(f"{{{SITEMAP_NS}}}loc")
        if loc_el is None:
            loc_el = url_el.find("loc")
        if loc_el is None or not (loc_el.text or "").strip():
            continue
        loc = (loc_el.text or "").strip()
        # Drop legacy SPA company query URLs, stale /company/* URLs (rebuilt strictly from current posts),
        # and empty/thin SPA tool query URLs that trigger GSC "Crawled - currently not indexed".
        if (
            "?view=company" in loc
            or "/company/" in loc
            or loc.endswith(("?view=insights", "?view=watchlist", "?view=trader", "?view=screener", "?view=community"))
        ):
            continue
        if loc in index_by_loc:
            continue

        def _get_child(tag: str) -> str:
            el = url_el.find(f"{{{SITEMAP_NS}}}{tag}")
            if el is None:
                el = url_el.find(tag)
            return (el.text or "").strip() if el is not None else ""

        index_by_loc[loc] = len(entries)
        entries.append(
            {
                "loc": loc,
                "lastmod": _get_child("lastmod"),
                "changefreq": _get_child("changefreq"),
                "priority": _get_child("priority"),
            }
        )

    def _upsert(loc: str, lastmod: str, changefreq: str, priority: str) -> None:
        if loc in index_by_loc:
            idx = index_by_loc[loc]
            if lastmod:
                entries[idx]["lastmod"] = lastmod
            if not entries[idx]["changefreq"] and changefreq:
                entries[idx]["changefreq"] = changefreq
            if not entries[idx]["priority"] and priority:
                entries[idx]["priority"] = priority
        else:
            index_by_loc[loc] = len(entries)
            entries.append(
                {
                    "loc": loc,
                    "lastmod": lastmod,
                    "changefreq": changefreq,
                    "priority": priority,
                }
            )

    base = site_base_url.rstrip("/")
    latest_date = ""
    for p in posts:
        d = str(p.get("date", "")).strip()
        if d > latest_date:
            latest_date = d
    if not latest_date:
        latest_date = datetime.now(KST).strftime("%Y-%m-%d")

    # Upsert static trust/policy pages (Cloudflare Pages Pretty URLs without .html to avoid 308 redirects)
    # [v241 V30] Preserve existing <lastmod> on unchanged trust/policy pages to avoid artificial crawl churn
    dist_dir = sitemap_path.parent
    for static_page, freq, prio in (
        ("about.html", "monthly", "0.7"),
        ("privacy.html", "yearly", "0.4"),
        ("terms.html", "yearly", "0.4"),
        ("contact.html", "monthly", "0.5"),
    ):
        sp_file = dist_dir / static_page
        if sp_file.is_file():
            slug = static_page[:-5]
            slug_loc = f"{base}/{slug}"
            if slug_loc not in index_by_loc:
                mtime_ymd = datetime.fromtimestamp(sp_file.stat().st_mtime, tz=KST).strftime("%Y-%m-%d")
                _upsert(slug_loc, mtime_ymd, freq, prio)

    # Upsert static SEO company archive page (/company/)
    _upsert(f"{base}/company/", latest_date, "daily", "0.95")

    # Upsert every company_db post static SEO Pretty URL (/company/{id})
    for p in posts:
        if not isinstance(p, dict):
            continue
        pid = str(p.get("id", "")).strip()
        pdate = str(p.get("date", "")).strip() or latest_date
        if not pid:
            continue
        try:
            safe_pid = static_page_gen.safe_post_id(pid)
        except ValueError:
            continue
        _upsert(f"{base}/company/{safe_pid}", pdate, "monthly", "0.9")

    # Render clean, well-formatted UTF-8 XML matching existing sitemap.xml style
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<urlset xmlns="{SITEMAP_NS}">',
    ]
    for e in entries:
        lines.append("  <url>")
        lines.append(f"    <loc>{xml_escape(e['loc'])}</loc>")
        if e.get("lastmod"):
            lines.append(f"    <lastmod>{xml_escape(e['lastmod'])}</lastmod>")
        if e.get("changefreq"):
            lines.append(f"    <changefreq>{xml_escape(e['changefreq'])}</changefreq>")
        if e.get("priority"):
            lines.append(f"    <priority>{xml_escape(e['priority'])}</priority>")
        lines.append("  </url>")
    lines.append("</urlset>\n")

    xml_str = "\n".join(lines)
    # Verify XML parses cleanly before atomic replace
    ET.fromstring(xml_str)
    _atomic_write_text(sitemap_path, xml_str)
    return True


def _write_root_assets(
    root_dir: Path,
    merged_db: Dict[str, Any],
    chart_srcs: List[Path],
    create_missing_dbs: bool = False,
) -> List[Path]:
    written: List[Path] = []
    for rel in config.COMPANY_DB_REL_PATHS:
        target = root_dir / rel
        if target.exists() or create_missing_dbs:
            atomic_write_json(target, merged_db)
            written.append(target)
        else:
            logger.warning("동기화 대상 파일이 없어 건너뜁니다: %s", target)

    for chart_src in chart_srcs:
        if not chart_src.is_file():
            continue
        chart_filename = chart_src.name
        for img_dir_rel in config.COMPANY_IMAGES_REL_DIRS:
            img_dest = root_dir / img_dir_rel / chart_filename
            img_dest.parent.mkdir(parents=True, exist_ok=True)
            if chart_src.resolve() != img_dest.resolve():
                shutil.copy2(chart_src, img_dest)
            written.append(img_dest)

    # Generate zero-JS static SEO HTML pages (/company/index.html + /company/{id}.html)
    static_written = static_page_gen.generate_company_static_site(
        root_dir,
        merged_db.get("posts", []),
    )
    written.extend(static_written)

    sitemap_target = root_dir / config.SITEMAP_REL_PATH
    if update_sitemap_xml(sitemap_target, merged_db.get("posts", [])):
        written.append(sitemap_target)

    llms_target = static_page_gen.write_llms_txt(root_dir, merged_db.get("posts", []))
    if llms_target:
        written.append(llms_target)

    llms_full_target = static_page_gen.update_llms_full_txt(root_dir, merged_db.get("posts", []))
    if llms_full_target:
        written.append(llms_full_target)

    # Self-contained RSS 2.0 update preserving /briefing/ (<=14), /guide/, /learning/, /books/
    try:
        rss_target = static_page_gen.write_rss_xml(root_dir, merged_db.get("posts", []))
        if rss_target:
            written.append(rss_target)
    except Exception as _rss_exc:
        logger.warning("rss.xml 자동 갱신 건너뜀: %s", _rss_exc)

    # Marker-guarded <noscript> latest company archive sync in index.html (never touches JS/CSS/app UI)
    try:
        idx_target = static_page_gen.update_index_html_noscript_archive(root_dir, merged_db.get("posts", []))
        if idx_target:
            written.append(idx_target)
    except Exception as _idx_html_exc:
        logger.warning("index.html 정적 아카이브 갱신 건너뜀: %s", _idx_html_exc)

    return written


def _backup_company_db(source_db: Path, backup_dir: Path, keep_latest: int = 30) -> Optional[Path]:
    if not source_db.is_file():
        return None
    backup_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(KST).strftime("%Y%m%d_%H%M%S")
    dest = backup_dir / f"company_db_{ts}.json"
    shutil.copy2(source_db, dest)
    # Keep only the latest `keep_latest` backups to prevent unbounded disk growth
    if keep_latest > 0:
        backups = sorted(backup_dir.glob("company_db_*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in backups[keep_latest:]:
            try:
                old.unlink()
            except OSError:
                pass
    return dest


def publish_post(
    post: Dict[str, Any],
    chart_local_paths: Path | List[Path],
    deploy_repo: Optional[Path] = None,
    local_root: Optional[Path] = None,
    branch: Optional[str] = None,
    remote: str = "origin",
    max_push_retries: int = 2,
    git_exe: Optional[str] = None,
    check_quality: bool = True,
) -> Dict[str, Any]:
    """Safely publish post + self-hosted chart image(s) + sitemap.xml to GitHub and sync local root."""
    repo = deploy_repo or config.DEPLOY_REPO
    l_root = local_root if local_root is not None else config.LOCAL_ROOT
    target_branch = branch or config.GIT_REMOTE_BRANCH
    exe = git_exe or git_utils.find_git_executable()

    validator.validate_post(post, check_quality=check_quality)

    chart_list: List[Path] = (
        [chart_local_paths] if isinstance(chart_local_paths, Path) else list(chart_local_paths)
    )
    if not chart_list:
        raise FileNotFoundError("배포할 차트 이미지 파일 목록이 비어 있습니다.")
    for cp in chart_list:
        if not cp.is_file():
            raise FileNotFoundError(f"차트 이미지 파일이 존재하지 않습니다: {cp}")

    # 1. Guard: never touch repo if unrelated files are dirty
    assert_clean_deploy_repo(repo, git_exe=exe)

    # 2. Pull latest before editing
    logger.info("원격 최신화 실행: git pull --rebase %s %s", remote, target_branch)
    git_utils.run_git(["pull", "--rebase", remote, target_branch], cwd=repo, git_exe=exe)

    # 3. Backup existing company_db.json
    primary_db_path = repo / config.COMPANY_DB_REL_PATHS[0]
    backup_path = _backup_company_db(primary_db_path, config.BACKUP_DIR)

    commit_msg = f"chore(company): publish {post['id']} ({post['date']})"

    def apply_and_commit() -> Tuple[Dict[str, Any], str]:
        existing = load_company_db(primary_db_path)
        merged, action = merge_post_into_db(existing, post, check_quality=check_quality)
        written_repo = _write_root_assets(repo, merged, chart_list, create_missing_dbs=True)

        stage_rel_paths = [p.as_posix() for p in config.COMPANY_DB_REL_PATHS]
        for cp in chart_list:
            for d in config.COMPANY_IMAGES_REL_DIRS:
                stage_rel_paths.append((d / cp.name).as_posix())
        if (repo / config.SITEMAP_REL_PATH).is_file():
            stage_rel_paths.append(config.SITEMAP_REL_PATH.as_posix())
        if (repo / config.LLMS_TXT_REL_PATH).is_file():
            stage_rel_paths.append(config.LLMS_TXT_REL_PATH.as_posix())
        if (repo / config.LLMS_FULL_REL_PATH).is_file():
            stage_rel_paths.append(config.LLMS_FULL_REL_PATH.as_posix())
        if (repo / config.RSS_REL_PATH).is_file():
            stage_rel_paths.append(config.RSS_REL_PATH.as_posix())
        idx_html_rel = "dajavata/dist/index.html"
        if (repo / idx_html_rel) in written_repo:
            stage_rel_paths.append(idx_html_rel)

        git_utils.run_git(["add", "--", *stage_rel_paths], cwd=repo, git_exe=exe)
        # Stage all additions, updates, AND deletions inside static company HTML dir only
        static_rel = config.COMPANY_STATIC_REL_DIR.as_posix()
        if (repo / config.COMPANY_STATIC_REL_DIR).is_dir():
            git_utils.run_git(["add", "-A", "--", static_rel], cwd=repo, git_exe=exe)

        diff_proc = git_utils.run_git(["diff", "--cached", "--quiet"], cwd=repo, check=False, git_exe=exe)
        if diff_proc.returncode != 0:
            git_utils.run_git(["commit", "-m", commit_msg], cwd=repo, git_exe=exe)
        else:
            logger.info("변경 사항이 동일하여 추가 커밋을 건너뜁니다.")
        return merged, action

    merged_db, action = apply_and_commit()

    # 4. Push with automatic pull --rebase retry (handles hourly update-data.yml commits)
    pushed = False
    attempts = 0
    last_err: Optional[Exception] = None

    while attempts <= max_push_retries:
        attempts += 1
        try:
            logger.info("Git push 시도 (%d/%d)...", attempts, max_push_retries + 1)
            git_utils.run_git(["push", remote, target_branch], cwd=repo, git_exe=exe)
            pushed = True
            break
        except git_utils.GitCommandError as exc:
            last_err = exc
            logger.warning("Git push 실패 (시도 %d/%d): %s", attempts, max_push_retries + 1, exc)
            if attempts > max_push_retries:
                break

            rebase_proc = git_utils.run_git(
                ["pull", "--rebase", remote, target_branch],
                cwd=repo,
                check=False,
                git_exe=exe,
            )
            if rebase_proc.returncode != 0:
                logger.warning("Rebase 충돌 감지 → 원격 최신 기준으로 안전 재병합을 수행합니다.")
                git_utils.run_git(["rebase", "--abort"], cwd=repo, check=False, git_exe=exe)
                git_utils.run_git(["fetch", remote, target_branch], cwd=repo, git_exe=exe)
                # Guard: never reset --hard if there are unpushed commits other than our own 1 bot commit
                ahead_proc = git_utils.run_git(
                    ["rev-list", "--count", f"{remote}/{target_branch}..HEAD"],
                    cwd=repo,
                    check=False,
                    git_exe=exe,
                )
                ahead_cnt = int((ahead_proc.stdout or "0").strip() or 0) if ahead_proc.returncode == 0 else 99
                if ahead_cnt > 1:
                    raise RuntimeError(
                        f"Rebase 충돌 시 미푸시 로컬 커밋이 {ahead_cnt}건 감지되어 데이터 유실 방지를 위해 중단합니다."
                    )
                git_utils.run_git(["reset", "--hard", f"{remote}/{target_branch}"], cwd=repo, git_exe=exe)
                merged_db, action = apply_and_commit()

    if not pushed:
        raise RuntimeError(f"Git push가 {attempts}회 시도 후 실패했습니다: {last_err}")

    # [v116 / v212 P2-13] Notify Naver IndexNow via explicit spec loader (avoids sys.modules["publisher"] self-shadowing)
    try:
        import importlib.util as _ilu
        _art_pub_path = config.LOCAL_ROOT / "article_studio" / "publisher.py"
        if _art_pub_path.exists():
            _art_dir = str(_art_pub_path.parent)
            if _art_dir not in sys.path:
                sys.path.insert(0, _art_dir)
            _spec = _ilu.spec_from_file_location("_dajavata_article_studio_publisher", str(_art_pub_path))
            if _spec and _spec.loader:
                _art_pub = _ilu.module_from_spec(_spec)
                _spec.loader.exec_module(_art_pub)
                _ping_fn = getattr(_art_pub, "ping_naver_indexnow", None)
                if callable(_ping_fn):
                    _ping_fn([
                        f"{config.SITE_BASE_URL.rstrip('/')}/company/",
                        f"{config.SITE_BASE_URL.rstrip('/')}/company/{post['id']}",
                    ])
    except Exception as _idx_exc:
        logger.warning("IndexNow 알림 건너뜀: %s", _idx_exc)

    # 5. Sync local vibcoding working folder (3 company_db.json + 2 image dirs x N charts + sitemap.xml)
    local_synced: List[str] = []
    if l_root and l_root.is_dir() and l_root.resolve() != repo.resolve():
        written_local = _write_root_assets(
            l_root,
            merged_db,
            chart_list,
            create_missing_dbs=False,
        )
        local_synced = [str(p) for p in written_local]

    return {
        "post_id": post["id"],
        "action": action,
        "attempts": attempts,
        "backup_path": str(backup_path) if backup_path else None,
        "deploy_repo": str(repo),
        "local_synced": local_synced,
        "charts_published": [cp.name for cp in chart_list],
        "total_posts": len(merged_db["posts"]),
    }


def rebuild_static_site(
    deploy_repo: Optional[Path] = None,
    local_root: Optional[Path] = None,
    push: bool = False,
    branch: Optional[str] = None,
    remote: str = "origin",
    git_exe: Optional[str] = None,
) -> Dict[str, Any]:
    """Rebuild /company/index.html, /company/*.html, and sitemap.xml from existing company_db.json without altering post data."""
    repo = deploy_repo or config.DEPLOY_REPO
    l_root = local_root if local_root is not None else config.LOCAL_ROOT
    target_branch = branch or config.GIT_REMOTE_BRANCH
    exe = git_exe or (git_utils.find_git_executable() if push else None)

    if push:
        assert_clean_deploy_repo(repo, git_exe=exe)
        git_utils.run_git(["pull", "--rebase", remote, target_branch], cwd=repo, git_exe=exe)

    primary_db_path = repo / config.COMPANY_DB_REL_PATHS[0]
    if not primary_db_path.is_file() and l_root:
        primary_db_path = l_root / config.COMPANY_DB_REL_PATHS[0]
    db = load_company_db(primary_db_path)
    posts = db.get("posts", [])

    written_roots: List[str] = []
    targets: List[Path] = []
    if repo.is_dir():
        targets.append(repo)
    if l_root and l_root.is_dir() and (not repo.is_dir() or l_root.resolve() != repo.resolve()):
        targets.append(l_root)

    total_pages = 0
    idx_updated_in_repo = False
    for root in targets:
        pages = static_page_gen.generate_company_static_site(root, posts)
        total_pages = max(total_pages, len(pages))
        update_sitemap_xml(root / config.SITEMAP_REL_PATH, posts)
        static_page_gen.write_llms_txt(root, posts)
        static_page_gen.update_llms_full_txt(root, posts)
        try:
            static_page_gen.write_rss_xml(root, posts)
        except Exception as _rss_exc:
            logger.warning("rebuild_static_site rss.xml 갱신 건너뜀: %s", _rss_exc)
        try:
            idx_p = static_page_gen.update_index_html_noscript_archive(root, posts)
            if idx_p and repo.is_dir() and root.resolve() == repo.resolve():
                idx_updated_in_repo = True
        except Exception as _idx_exc:
            logger.warning("rebuild_static_site index.html 아카이브 갱신 건너뜀: %s", _idx_exc)
        written_roots.append(str(root))

    pushed = False
    if push and repo.is_dir():
        static_rel = config.COMPANY_STATIC_REL_DIR.as_posix()
        if (repo / config.COMPANY_STATIC_REL_DIR).is_dir():
            git_utils.run_git(["add", "-A", "--", static_rel], cwd=repo, git_exe=exe)
        for rel_seo in (
            config.SITEMAP_REL_PATH,
            config.LLMS_TXT_REL_PATH,
            config.LLMS_FULL_REL_PATH,
            config.RSS_REL_PATH,
        ):
            if (repo / rel_seo).is_file():
                git_utils.run_git(["add", "--", rel_seo.as_posix()], cwd=repo, git_exe=exe)
        if idx_updated_in_repo and (repo / "dajavata/dist/index.html").is_file():
            git_utils.run_git(["add", "--", "dajavata/dist/index.html"], cwd=repo, git_exe=exe)
        diff_proc = git_utils.run_git(["diff", "--cached", "--quiet"], cwd=repo, check=False, git_exe=exe)
        if diff_proc.returncode != 0:
            ts = datetime.now(KST).strftime("%Y-%m-%d")
            git_utils.run_git(["commit", "-m", f"chore(company): rebuild static SEO pages ({ts})"], cwd=repo, git_exe=exe)
            git_utils.run_git(["push", remote, target_branch], cwd=repo, git_exe=exe)
            pushed = True

    return {
        "total_posts": len(posts),
        "static_pages_written": total_pages,
        "roots": written_roots,
        "pushed": pushed,
    }
