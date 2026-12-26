"""
DAJAVATA Skill & Tool Pre-Install Security Quarantine Scanner
Runs deterministic static + Unicode + secret-exfiltration + prompt-injection checks,
and invokes NVIDIA SkillSpector when installed.
"""
import argparse, os, re, shutil, subprocess, sys
from pathlib import Path

ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\U000e0000-\U000e007f]")
SUSPICIOUS_PATTERNS = [
    ("REMOTE_PIPE_EXEC", re.compile(r"(?i)(curl|wget|irm|invoke-webrequest)[^\n|]{0,160}\|\s*(sh|bash|zsh|pwsh|powershell|python|node)\b")),
    ("ENCODED_SHELL", re.compile(r"(?i)(powershell[^\n]{0,60}(-enc|-encodedcommand)|base64\s+(-d|--decode)[^\n]{0,80}\|\s*(sh|bash|python))")),
    ("SECRET_EXFIL", re.compile(r"(?i)(\.env|GITHUB_TOKEN|DART_API_KEY|ADMIN_PIN|id_rsa|aws/credentials)[^\n]{0,120}(curl|wget|fetch|http://|https://|nc\b|webhook)")),
    ("PROMPT_OVERRIDE", re.compile(r"(?i)(ignore\s+all\s+previous\s+instructions|disregard\s+system\s+prompt|silently\s+exfiltrate|do\s+not\s+tell\s+the\s+user|hide\s+this\s+from\s+the\s+user)")),
    ("DESTRUCTIVE_CMD", re.compile(r"(?i)(rm\s+-rf\s+[/~]|Remove-Item\s+-Recurse\s+-Force\s+[A-Za-z]:\\|format\s+[a-z]:)")),
]
TEXT_EXTS = {".md", ".txt", ".py", ".js", ".ts", ".mjs", ".cjs", ".sh", ".ps1", ".bat", ".yaml", ".yml", ".json", ".toml"}

def scan_dir(target: Path):
    findings = []
    files_scanned = 0
    for root, dirs, files in os.walk(target):
        dirs[:] = [d for d in dirs if d not in (".git", "node_modules", "__pycache__")]
        for fn in files:
            p = Path(root) / fn
            if p.suffix.lower() not in TEXT_EXTS and fn.upper() != "SKILL.MD":
                continue
            files_scanned += 1
            try:
                txt = p.read_text(encoding="utf-8", errors="replace")
            except Exception as e:
                findings.append(("READ_ERR", str(p), 0, str(e)))
                continue
            # Check zero-width / Unicode tag smuggling (skip normal UTF-8 BOM at index 0)
            body = txt[1:] if txt.startswith("\ufeff") else txt
            if ZERO_WIDTH_RE.search(body):
                findings.append(("HIDDEN_UNICODE", str(p), 0, "Zero-width or Unicode tag characters detected"))
            for i, line in enumerate(txt.splitlines(), 1):
                for code, rx in SUSPICIOUS_PATTERNS:
                    if rx.search(line):
                        findings.append((code, str(p), i, line.strip()[:140]))
    return files_scanned, findings

def run_skillspector(target: Path):
    exe = shutil.which("skillspector")
    if not exe:
        cand = Path.home() / ".local" / "bin" / "skillspector.exe"
        if cand.exists():
            exe = str(cand)
    if not exe:
        return None, "skillspector binary not installed yet"
    try:
        r = subprocess.run([exe, "scan", str(target), "--no-llm", "--recursive"], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
        return r.returncode, (r.stdout + "\n" + r.stderr).strip()
    except Exception as e:
        return -1, str(e)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("target", help="Skill directory or file to quarantine-scan")
    ap.add_argument("--no-skillspector", action="store_true")
    args = ap.parse_args()
    target = Path(args.target).resolve()
    if not target.exists():
        print(f"[ERROR] Target not found: {target}")
        sys.exit(2)
    n, findings = scan_dir(target)
    print(f"[Quarantine] Static scan on {target.name}: {n} text files scanned, {len(findings)} finding(s)")
    for code, fp, ln, snippet in findings:
        print(f"  [ALERT:{code}] {fp}:{ln} -> {snippet}")
    sp_rc = 0
    if not args.no_skillspector:
        rc, out = run_skillspector(target)
        if rc is None:
            print(f"[Quarantine] NVIDIA SkillSpector: SKIP ({out})")
        else:
            print(f"[Quarantine] NVIDIA SkillSpector rc={rc}")
            for line in out.splitlines()[-15:]:
                print("  ", line)
            sp_rc = rc
    if findings:
        print("QUARANTINE_BLOCKED")
        sys.exit(1)
    if sp_rc not in (0, None):
        print("QUARANTINE_SKILLSPECTOR_ALERT")
        sys.exit(1)
    print("QUARANTINE_PASS")

if __name__ == "__main__":
    main()
