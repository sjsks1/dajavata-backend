"""Git executable auto-discovery and safe subprocess wrappers.

Handles Windows environments where git is not on PATH and is bundled inside
GitHub Desktop (%LOCALAPPDATA%\\GitHubDesktop\\app-*\\resources\\app\\git\\cmd\\git.exe).
"""

from __future__ import annotations

import base64
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Tuple


class GitCommandError(RuntimeError):
    def __init__(self, args: List[str], returncode: int, stdout: str, stderr: str):
        self.args_list = args
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr
        msg = f"git {' '.join(args)} failed (code={returncode}): {(stderr or stdout).strip()}"
        super().__init__(msg)


def _parse_version_tuple(path: Path) -> Tuple[int, ...]:
    m = re.search(r"app-(\d+(?:\.\d+)*)", str(path))
    if not m:
        return (0,)
    return tuple(int(p) for p in m.group(1).split("."))


def find_git_executable() -> str:
    """Locate git.exe from env, PATH, GitHub Desktop, or standard Git for Windows paths."""
    env_git = os.getenv("GIT_EXECUTABLE", "").strip()
    if env_git and Path(env_git).is_file():
        return env_git

    which_git = shutil.which("git")
    if which_git:
        return which_git

    local_app_data = os.getenv("LOCALAPPDATA", "")
    if local_app_data:
        gh_root = Path(local_app_data) / "GitHubDesktop"
        if gh_root.is_dir():
            candidates = list(gh_root.glob("app-*/resources/app/git/cmd/git.exe"))
            if candidates:
                candidates.sort(key=_parse_version_tuple, reverse=True)
                return str(candidates[0])

    for fallback in (
        Path(r"C:\Program Files\Git\cmd\git.exe"),
        Path(r"C:\Program Files (x86)\Git\cmd\git.exe"),
    ):
        if fallback.is_file():
            return str(fallback)

    raise FileNotFoundError(
        "git 실행 파일을 찾을 수 없습니다. PATH에 git을 추가하거나 "
        "GitHub Desktop을 설치하거나 .env에 GIT_EXECUTABLE을 지정해 주세요."
    )


NETWORK_GIT_SUBCOMMANDS = {"pull", "push", "fetch", "clone", "ls-remote"}


def _network_config_args(args: List[str]) -> List[str]:
    """Configure OpenSSL + certifi CA bundle and optional GITHUB_TOKEN auth for network git commands."""
    if not args or args[0] not in NETWORK_GIT_SUBCOMMANDS:
        return []
    extra: List[str] = []
    try:
        import certifi

        ca_path = certifi.where()
        if ca_path and Path(ca_path).is_file():
            extra.extend(["-c", "http.sslBackend=openssl", "-c", f"http.sslCAInfo={ca_path}"])
    except Exception:
        pass

    gh_token = (os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") or "").strip()
    if gh_token:
        basic = base64.b64encode(f"x-access-token:{gh_token}".encode("utf-8")).decode("ascii")
        extra.extend(["-c", f"http.extraHeader=AUTHORIZATION: basic {basic}"])
    return extra


def run_git(
    args: List[str],
    cwd: Path,
    check: bool = True,
    timeout: int = 90,
    git_exe: Optional[str] = None,
) -> subprocess.CompletedProcess:
    exe = git_exe or find_git_executable()
    cmd = [exe, *_network_config_args(args), *args]
    env: Dict[str, str] = dict(os.environ)
    # Prevent indefinite hangs waiting on interactive credential prompts in headless/scheduled runs
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GCM_INTERACTIVE"] = "never"
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc = subprocess.run(
        cmd,
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        creationflags=creationflags,
    )
    if check and proc.returncode != 0:
        # [v240 D25] Defense-in-depth: redact GITHUB_TOKEN / Base64 auth headers before raising
        def _redact(s: str) -> str:
            txt = str(s or "")
            tok = (os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") or "").strip()
            if tok:
                txt = txt.replace(tok, "***")
                b64 = base64.b64encode(f"x-access-token:{tok}".encode("utf-8")).decode("ascii")
                txt = txt.replace(b64, "***")
            import re as _re
            txt = _re.sub(r"(AUTHORIZATION:\s*basic\s+)[A-Za-z0-9+/=]+", r"\1***", txt, flags=_re.IGNORECASE)
            return txt
        raise GitCommandError(args, proc.returncode, _redact(proc.stdout), _redact(proc.stderr))
    return proc


def get_status_porcelain(repo_dir: Path, git_exe: Optional[str] = None) -> List[Tuple[str, str]]:
    """Return list of (xy_status, normalized_rel_path) from `git status --porcelain`."""
    proc = run_git(["status", "--porcelain", "-uall"], cwd=repo_dir, check=True, git_exe=git_exe)
    results: List[Tuple[str, str]] = []
    for line in proc.stdout.splitlines():
        if not line.strip():
            continue
        status = line[:2]
        raw_path = line[3:].strip()
        # Handle quoted paths or renames ("old -> new")
        if " -> " in raw_path:
            raw_path = raw_path.split(" -> ", 1)[1].strip()
        raw_path = raw_path.strip('"').replace("\\", "/")
        results.append((status, raw_path))
    return results
