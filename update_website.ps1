<#
.SYNOPSIS
    One-command updater for the GrizzThree (Oakland University 3-Point Analytics) website on GitHub Pages.

.DESCRIPTION
    1. Scrapes new Oakland games for the current season (plus live NCAA Top 10 3-point streaks & current OU roster)
    2. Regenerates oakland_complete_3pt_stats.csv, Markdown/HTML reports, and web/public/data/ou_3pt_data.json
    3. Builds the GrizzThree React production bundle (web/dist)
    4. Publishes web/dist to the gh-pages branch (https://x96lee15.github.io/OU-Basketball/)

.EXAMPLE
    .\update_website.ps1
    Standard update: scrapes new 2026-27 games, updates NCAA Top 10 streaks & roster, builds, and deploys to GitHub Pages.

.EXAMPLE
    .\update_website.ps1 -StreaksOnly
    Quick refresh (~10s): updates NCAA Top 10 streaks & roster without re-scraping Oakland's schedule, then builds & deploys.

.EXAMPLE
    .\update_website.ps1 -NoDeploy
    Updates local CSV, reports, and web build without pushing to GitHub Pages.

.EXAMPLE
    .\update_website.ps1 -Force
    Re-fetches all 2026-27 Oakland game logs (useful if a box score was corrected), then builds & deploys.
#>

[CmdletBinding()]
param(
    [string]$Season = "2026-27",
    [switch]$AllSeasons,
    [switch]$Force,
    [switch]$StreaksOnly,
    [switch]$NoDeploy,
    [switch]$GitPush
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$SiteUrl = "https://x96lee15.github.io/OU-Basketball/"
$PagesBranch = "gh-pages"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$WebDir = Join-Path $RepoRoot "web"
$DistDir = Join-Path $WebDir "dist"

function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Yellow
}

function Assert-Command {
    param([string]$Name)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command '$Name' was not found on PATH."
    }
}

Push-Location $RepoRoot
try {
    Assert-Command "python"
    Assert-Command "npm"
    Assert-Command "git"

    Write-Host "========================================================" -ForegroundColor DarkYellow
    Write-Host "  GrizzThree Website Updater ($SiteUrl)" -ForegroundColor White
    Write-Host "========================================================" -ForegroundColor DarkYellow

    # 1. Update data, reports, NCAA Top 10 streaks, and current OU roster
    if ($StreaksOnly) {
        Write-Step "Syncing live NCAA Top 10 3-point streaks and current OU roster..."
        & python main.py streaks --no-reports
        if ($LASTEXITCODE -ne 0) { throw "NCAA streaks sync failed (exit code $LASTEXITCODE)." }

        & python main.py roster
        if ($LASTEXITCODE -ne 0) { throw "Roster sync & report refresh failed (exit code $LASTEXITCODE)." }
    }
    else {
        $pyArgs = @("main.py", "run")
        if (-not $AllSeasons) {
            $pyArgs += @("--seasons", $Season)
            Write-Step "Scraping $Season Oakland games, syncing NCAA Top 10 streaks & roster, and generating reports..."
        }
        else {
            Write-Step "Scraping ALL seasons, syncing NCAA Top 10 streaks & roster, and generating reports..."
        }
        if ($Force) {
            $pyArgs += "--force"
        }

        & python @pyArgs
        if ($LASTEXITCODE -ne 0) { throw "Python pipeline failed (exit code $LASTEXITCODE)." }
    }

    # 2. Build GrizzThree web app
    Write-Step "Building GrizzThree production bundle..."
    if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
        Write-Host "Installing web dependencies first..." -ForegroundColor Cyan
        & npm --prefix $WebDir install
        if ($LASTEXITCODE -ne 0) { throw "npm install failed (exit code $LASTEXITCODE)." }
    }

    & npm --prefix $WebDir run build
    if ($LASTEXITCODE -ne 0) { throw "Web production build failed (exit code $LASTEXITCODE)." }

    # 3. Deploy web/dist to GitHub Pages (gh-pages branch) using an isolated temp directory
    if ($NoDeploy) {
        Write-Step "Skipping GitHub Pages deploy (-NoDeploy specified)."
    } else {
        Write-Step "Deploying web/dist to GitHub Pages ($PagesBranch branch)..."

        $remoteUrl = (& git remote get-url origin).Trim()
        if ($LASTEXITCODE -ne 0 -or -not $remoteUrl) {
            throw "Could not determine git 'origin' remote URL."
        }

        $gitUserName = (& git config user.name)
        $gitUserEmail = (& git config user.email)
        $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("grizzthree-gh-pages-" + [System.Guid]::NewGuid().ToString("N"))
        New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

        try {
            Copy-Item -Path (Join-Path $DistDir "*") -Destination $tempDir -Recurse -Force
            # Disable Jekyll processing and provide SPA 404 fallback
            New-Item -ItemType File -Path (Join-Path $tempDir ".nojekyll") -Force | Out-Null
            Copy-Item -Path (Join-Path $DistDir "index.html") -Destination (Join-Path $tempDir "404.html") -Force

            Push-Location $tempDir
            try {
                & git init -q
                if ($LASTEXITCODE -ne 0) { throw "git init failed." }

                if ($gitUserName) { & git config user.name $gitUserName }
                if ($gitUserEmail) { & git config user.email $gitUserEmail }

                & git add -A
                if ($LASTEXITCODE -ne 0) { throw "git add failed." }

                $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm"
                & git commit -q -m "Deploy GrizzThree ($timestamp)"
                if ($LASTEXITCODE -ne 0) { throw "git commit failed." }

                & git push --force $remoteUrl "HEAD:refs/heads/$PagesBranch"
                if ($LASTEXITCODE -ne 0) { throw "git push to $PagesBranch failed." }
            } finally {
                Pop-Location
            }
        } finally {
            if (Test-Path $tempDir) {
                Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
        finally {
            if (Test-Path $tempDir) {
                Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
    }

    # 4. Optional Git commit & push on main branch
    if ($GitPush) {
        Write-Step "Committing and pushing updated stats & report to GitHub..."
        & git add oakland_complete_3pt_stats.csv reports/oakland_3pt_report.md
        $diffCheck = & git diff --cached --name-only
        if ($diffCheck) {
            $today = Get-Date -Format "yyyy-MM-dd"
            & git commit -m "Update OU 3PT stats and streaks ($today)"
            if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
            & git push
            if ($LASTEXITCODE -ne 0) { throw "git push failed." }
        }
        else {
            Write-Host "No data changes to commit." -ForegroundColor Gray
        }
    }

    Write-Host ""
    Write-Host "========================================================" -ForegroundColor Green
    if ($NoDeploy) {
        Write-Host "  Local update & build complete!" -ForegroundColor Green
    } else {
        Write-Host "  Deploy complete! Live at: $SiteUrl" -ForegroundColor Green
    }
    else {
        Write-Host "  Deploy complete! Live at: $SiteUrl" -ForegroundColor Green
    }
    Write-Host "========================================================" -ForegroundColor Green
}
finally {
    Pop-Location
}
