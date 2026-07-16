[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$forbiddenPattern = "(?i)(?<![A-Za-z])(?:grade|score|gpa|rank|average[_-]?score|recommendation(?:[_ -]?probability))(?![A-Za-z])|(?<![A-Za-z])average(?![A-Za-z_])|(?<![\p{L}\p{N}_])\x{5E73}\x{5747}(?:\x{5206}|\x{6210}\x{7EE9})?(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])\x{63A8}\x{8350}(?:\x{6982}\x{7387}|\x{6210}\x{529F}\x{7387})(?![\p{L}\p{N}_])"
$surfaces = @(
    "apps/api/app",
    "apps/api/alembic/versions",
    "apps/web/src",
    "data/rules"
)
$testExclusionGlobs = @(
    "--glob", "!*.test.*",
    "--glob", "!*.spec.*",
    "--glob", "!**/__tests__/**",
    "--glob", "!**/test/**",
    "--glob", "!**/tests/**",
    "--glob", "!**/__mocks__/**"
)

function Find-ExportOrLogDirectories {
    param([string]$Path)

    foreach ($directory in Get-ChildItem -LiteralPath $Path -Directory -Force) {
        if (
            $directory.Name -in @(
                ".cache",
                ".git",
                ".mypy_cache",
                ".next",
                ".pytest_cache",
                ".ruff_cache",
                ".venv",
                "node_modules",
                "__pycache__"
            ) -or
            ($directory.Attributes -band [System.IO.FileAttributes]::ReparsePoint)
        ) {
            continue
        }

        if ($directory.Name -match "^(export|exports|log|logs)$") {
            $directory.FullName
        }

        Find-ExportOrLogDirectories -Path $directory.FullName
    }
}

foreach ($relativePath in $surfaces) {
    $path = Join-Path $repositoryRoot $relativePath
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Required privacy scan surface is missing: $relativePath"
    }
}

$surfaces += Find-ExportOrLogDirectories -Path $repositoryRoot |
    ForEach-Object { $_.Substring($repositoryRoot.Length).TrimStart("\\", "/") }
$violations = [System.Collections.Generic.List[string]]::new()

foreach ($relativePath in $surfaces | Select-Object -Unique) {
    $path = Join-Path $repositoryRoot $relativePath
    $previousErrorActionPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        # Test sources may deliberately contain forbidden terms in negative privacy assertions.
        $result = & rg --pcre2 --line-number --with-filename --color never @testExclusionGlobs $forbiddenPattern $path 2>&1
        $rgExitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }

    # rg uses 1 for no matches, while 2 or greater means the search itself failed.
    if ($rgExitCode -eq 0) {
        $violations.AddRange([string[]]$result)
    }
    elseif ($rgExitCode -ne 1) {
        throw "Privacy scan failed for $relativePath (rg exit code $rgExitCode): $($result -join [Environment]::NewLine)"
    }
}

if ($violations.Count -gt 0) {
    $violations | ForEach-Object { [Console]::Error.WriteLine($_) }
    throw "Forbidden academic-performance fields were found in production surfaces."
}

Write-Output "Privacy boundary scan passed: $($surfaces.Count) production surface(s) checked."
