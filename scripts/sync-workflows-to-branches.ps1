<#
.SYNOPSIS
    Syncs .github/workflows from master (single source of truth) into develop and release-candidate.
.DESCRIPTION
    Run this from the repository root after committing workflow changes on master.
    GitHub Actions requires push and pull_request workflow YAML files to exist on the target branch.
#>

[CmdletBinding()]
param(
    [string]$SourceBranch = "master",
    [string[]]$TargetBranches = @("develop", "release-candidate"),
    [switch]$Push
)

$ErrorActionPreference = "Stop"

$status = git status --porcelain
if ($status) {
    throw "Working tree has uncommitted changes. Commit or stash them before syncing workflows."
}

$originalBranch = (git rev-parse --abbrev-ref HEAD).Trim()

try {
    Write-Host "Fetching latest remote refs..." -ForegroundColor Cyan
    git fetch origin

    Write-Host "Ensuring source branch '$SourceBranch' is up to date..." -ForegroundColor Cyan
    git checkout $SourceBranch
    git pull --ff-only origin $SourceBranch

    foreach ($branch in $TargetBranches) {
        Write-Host ""
        Write-Host "Syncing .github/workflows from '$SourceBranch' -> '$branch'..." -ForegroundColor Yellow

        $remoteExists = git ls-remote --heads origin $branch
        if (-not $remoteExists) {
            Write-Host "Branch '$branch' does not exist on origin. Skipping." -ForegroundColor DarkGray
            continue
        }

        git checkout $branch
        git pull --ff-only origin $branch

        git checkout $SourceBranch -- .github/workflows

        $diff = git status --porcelain -- .github/workflows
        if (-not $diff) {
            Write-Host "Branch '$branch' workflows are already identical to '$SourceBranch'." -ForegroundColor Green
            continue
        }

        git add .github/workflows
        git commit -m "chore(ci): sync workflows from $SourceBranch"

        if ($Push) {
            git push origin $branch
            Write-Host "Pushed synced workflows to origin/$branch." -ForegroundColor Green
        } else {
            Write-Host "Committed locally on '$branch'. Re-run with -Push or run 'git push origin $branch'." -ForegroundColor Cyan
        }
    }
}
finally {
    if ($originalBranch -and $originalBranch -ne "HEAD") {
        git checkout $originalBranch | Out-Null
    }
}

Write-Host ""
Write-Host "Workflow sync completed." -ForegroundColor Green
