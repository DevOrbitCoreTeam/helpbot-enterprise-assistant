# HelpBot GitHub Actions Automation Pack (`master` Single Source of Truth)

## Included Files

```text
.github/
  automation-state/
    pbi-counter.txt                  # Initialized to 1009 -> next issue gets PBI1010
    pr-counter.txt                   # Initialized to 1064 -> next PR gets PR1065
    assignments/.gitkeep
  workflows/
    assign-pbi-number.yml            # Runs from master only (on: issues)
    assign-pr-id.yml                 # Serial PR counter (1064 -> PR1065+)
    auto-merge-release-candidate.yml # Auto-merge strictly for release-candidate PRs
    master-build.yml                 # Build & visual report for master branch only
    develop-build.yml                # Build & visual report for develop branch only
    release-candidate-build.yml      # Build & visual report for release-candidate branch only
scripts/
  sync-workflows-to-branches.ps1     # One-command PowerShell sync from master -> develop & release-candidate
```

## How `master`-First Works

1. **Counter State Lives in `master`:**
   - `assign-pbi-number.yml` and `assign-pr-id.yml` store counter files in `.github/automation-state/` directly on `master`.
   - `master-build.yml` ignores `.github/automation-state/**` and counter commits include `[skip ci]`, so counter updates never trigger build loops.
   - **Fail-Safe:** If strict branch protection on `master` blocks direct pushes by `github-actions[bot]`, both workflows automatically fall back to an isolated `automation/counters` branch instead of failing.

2. **Why `develop` & `release-candidate` Need Synced Workflow YAML Files:**
   - `on: issues` (`assign-pbi-number.yml`) runs strictly from `master` only.
   - `on: push` and `on: pull_request` workflows only trigger when the `.github/workflows/*.yml` files exist on the target branch (`develop` and `release-candidate`).
   - All PR workflows use `on: pull_request` (not `pull_request_target`), avoiding GitHub's default public-repository `pull_request_target` block.

## Quick Setup (PowerShell)

1. Extract this ZIP into the root of `helpbot-enterprise-assistant` while on `master`.
2. Commit and push to `master`:
   ```powershell
   git checkout master
   git add .github scripts/sync-workflows-to-branches.ps1 AUTOMATION_SETUP.md
   git commit -m "ci: add master-managed build, PBI/PR tracking, and RC auto-merge workflows"
   git push origin master
   ```
3. Sync `.github/workflows/` from `master` to `develop` and `release-candidate` in one command:
   ```powershell
   .\scripts\sync-workflows-to-branches.ps1 -Push
   ```
4. Verify in GitHub **Settings**:
   - **Settings -> Actions -> General -> Workflow permissions:** Enable **Read and write permissions**.
   - **Settings -> General -> Pull Requests:** Enable **Allow auto-merge**.
