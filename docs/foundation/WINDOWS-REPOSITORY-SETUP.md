# F01.01 — Windows repository initialization
User-approved destination: `D:\Projects\UDM`. Local Git; initial branch `main`; no remote. Bootstrap prepared; Windows execution and initial commit pending. F00 planning complete; execution gate remains pending commit proof. CR-018/023 remain open.

1. Download the current updated UDM-Architecture-Baseline-v1.0.zip and separate Initialize-UDM-F01.ps1 into the same folder. Inspect the script. It requires Git, validates the exact archive and per-file SHA-256 values, refuses a nonempty destination including hidden files, and refuses an ancestor repository. It extracts into the approved new/empty folder, initializes main, validates the file set, stages expected paths and checks staged whitespace. It does not delete existing content, install dependencies, alter Git configuration, commit or push. On partial failure inspect the folder and Git status; do not remove or overwrite the folder automatically.
2. In Windows PowerShell, navigate to the folder containing files and run `.\Initialize-UDM-F01.ps1`. If blocked by the downloaded-file marker, review script then remove that file's marker with `Unblock-File -LiteralPath .\Initialize-UDM-F01.ps1`, subject to local execution policy. Do not weaken system-wide policy.
3. Review staged files, verify local Git identity, configure it only if needed using your own name and email:
   ```powershell
   Set-Location -LiteralPath 'D:\Projects\UDM'
   git status --short --branch
   git diff --cached --stat
   git diff --cached --check
   git config user.name
   git config user.email
   ```
4. After review and correct identity, commit:
   ```powershell
   git commit -m "docs: establish approved UDM architecture baseline"
   git rev-parse --show-toplevel
   git branch --show-current
   git log -1 --format="%h %s"
   git status --short --branch
   ```
5. Supply last four command outputs (no email needed). Expected: project root, main branch, actual commit hash and clean worktree. Record evidence in tracker to close F00 execution and F01.01; then begin F01.02 toolchain/traceability spike.

Scope: documentation-only bootstrap, not npm/workspaces setup. No existing project code restored. ZIP excludes .git. The separate script accepts only this revision. Preparation host is Linux; Windows PowerShell execution unverified. Local user performs the commit.
