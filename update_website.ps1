<#
.SYNOPSIS
    One-command updater for the GrizzThree (Oakland University 3-Point Analytics) website.

.DESCRIPTION
    1. Scrapes new Oakland games for the current season (plus live NCAA Top 10 3-point streaks & current OU roster)
    2. Regenerates oakland_complete_3pt_stats.csv, Markdown/HTML reports, and web/public/data/ou_3pt_data.json
    3. Builds the GrizzThree React production bundle (web/dist)
    4. Deploys web/dist to Netlify (https://grizz-three.netlify.app)

.EXAMPLE
    .\update_website.ps1
    Standard update: scrapes new 2026-27 games, updates NCAA Top 10 streaks & roster, builds, and deploys.

.EXAMPLE
    .\update_website.ps1 -StreaksOnly
    Quick refresh (~10s): updates NCAA Top 10 streaks & roster without re-scraping Oakland's schedule, then builds & deploys.

.EXAMPLE
    .\update_website.ps1 -NoDeploy
    Updates local CSV, reports, and web build without pushing to Netlify.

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

$SiteId = "b121dd0c-311e-4799-b431-a72465eccef5"
$SiteUrl = "https://grizz-three.netlify.app"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$WebDir = Join-Path $RepoRoot "web"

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
    } else {
        $pyArgs = @("main.py", "run")
        if (-not $AllSeasons) {
            $pyArgs += @("--seasons", $Season)
            Write-Step "Scraping $Season Oakland games, syncing NCAA Top 10 streaks & roster, and generating reports..."
        } else {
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

    # 3. Deploy to Netlify
    if ($NoDeploy) {
        Write-Step "Skipping Netlify deploy (-NoDeploy specified)."
    } else {
        Write-Step "Deploying web/dist to Netlify ($SiteUrl)..."

        # Use global netlify CLI if installed, otherwise npx netlify-cli
        $useGlobalNetlify = [bool](Get-Command "netlify" -ErrorAction SilentlyContinue)

        Push-Location $WebDir
        try {
            # Verify Netlify authentication; prompt browser login once if not logged in
            $prevErrPref = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            if ($useGlobalNetlify) {
                $statusOut = & netlify status 2>&1
                $statusCode = $LASTEXITCODE
            } else {
                $statusOut = & npx --yes netlify-cli status 2>&1
                $statusCode = $LASTEXITCODE
            }
            $ErrorActionPreference = $prevErrPref

            if ($statusCode -ne 0 -or ($statusOut -match "Not logged in|You don't appear to be in a folder")) {
                if ($statusOut -match "Not logged in" -or $statusCode -ne 0) {
                    Write-Host "One-time Netlify login required - opening browser to sign in..." -ForegroundColor Cyan
                    if ($useGlobalNetlify) {
                        & netlify login
                    } else {
                        & npx --yes netlify-cli login
                    }
                    if ($LASTEXITCODE -ne 0) { throw "Netlify login failed or was cancelled." }
                }
            }

            if ($useGlobalNetlify) {
                & netlify deploy --prod --dir=dist --site=$SiteId
            } else {
                & npx --yes netlify-cli deploy --prod --dir=dist --site=$SiteId
            }
            if ($LASTEXITCODE -ne 0) { throw "Netlify deploy failed (exit code $LASTEXITCODE)." }
        } finally {
            Pop-Location
        }
    }

    # 4. Optional Git commit & push
    if ($GitPush) {
        Write-Step "Committing and pushing updated stats & reports to GitHub..."
        & git add oakland_complete_3pt_stats.csv reports/oakland_3pt_report.md reports/oakland_3pt_report.html web/public/data/ou_3pt_data.json
        $diffCheck = & git diff --cached --name-only
        if ($diffCheck) {
            $today = Get-Date -Format "yyyy-MM-dd"
            & git commit -m "Update OU 3PT stats and streaks ($today)"
            if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
            & git push
            if ($LASTEXITCODE -ne 0) { throw "git push failed." }
        } else {
            Write-Host "No data changes to commit." -ForegroundColor Gray
        }
    }

    Write-Host ""
    Write-Host "========================================================" -ForegroundColor Green
    if ($NoDeploy) {
        Write-Host "  Local update & build complete!" -ForegroundColor Green
    } else {
        Write-Host "  Update complete! Live at: $SiteUrl" -ForegroundColor Green
    }
    Write-Host "========================================================" -ForegroundColor Green
} finally {
    Pop-Location
}
