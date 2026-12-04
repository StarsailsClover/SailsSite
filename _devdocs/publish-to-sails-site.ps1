param(
  [string]$RepoPath = "C:\Users\Sails\Documents\WorkandLife\StarsailsClover",
  [string]$CommitMessage = "feat: sync dynamic SailsSite"
)

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path $RepoPath).Path
$owner = "StarsailsClover"
$name = "SailsSite"
$apiBase = "repos/$owner/$name"

function Invoke-GhApiJson {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments,
    [AllowNull()]
    [string]$InputJson = $null,
    [int]$MaxAttempts = 6
  )

  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    $savedPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      if ($null -eq $InputJson) {
        $output = & gh @Arguments 2>&1
      } else {
        $output = $InputJson | & gh @Arguments 2>&1
      }
      $exitCode = $LASTEXITCODE
    } catch {
      $output = @($_.Exception.Message)
      $exitCode = 1
    } finally {
      $ErrorActionPreference = $savedPreference
    }
    $text = ($output | Out-String).Trim()

    if ($exitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($text)) {
      try {
        return $text | ConvertFrom-Json
      } catch {
        if ($attempt -eq $MaxAttempts) {
          throw "gh api returned invalid JSON after $MaxAttempts attempts: $text"
        }
      }
    } elseif ($attempt -eq $MaxAttempts) {
      throw "gh api failed after $MaxAttempts attempts (exit $exitCode): $text"
    }

    Start-Sleep -Seconds ([Math]::Min(20, $attempt * 3))
  }
}

function Get-GitBlobSha {
  param([byte[]]$Bytes)
  $header = [Text.Encoding]::ASCII.GetBytes("blob $($Bytes.Length)`0")
  $payload = New-Object byte[] ($header.Length + $Bytes.Length)
  [Array]::Copy($header, 0, $payload, 0, $header.Length)
  [Array]::Copy($Bytes, 0, $payload, $header.Length, $Bytes.Length)
  $sha1 = [Security.Cryptography.SHA1]::Create()
  try {
    return ([BitConverter]::ToString($sha1.ComputeHash($payload))).Replace("-", "").ToLowerInvariant()
  } finally {
    $sha1.Dispose()
  }
}

$parentSha = $null
$existingTree = @{}
try {
  $currentRef = Invoke-GhApiJson -Arguments @("api", "$apiBase/git/ref/heads/main")
  $parentSha = $currentRef.object.sha
  if (-not $parentSha) {
    throw "Remote main ref returned no commit SHA"
  }
  $currentTree = Invoke-GhApiJson -Arguments @("api", "${apiBase}/git/trees/${parentSha}?recursive=1")
  foreach ($entry in $currentTree.tree) {
    if ($entry.type -eq "blob") {
      $existingTree[$entry.path] = $entry.sha
    }
  }
} catch {
  throw "Refusing to publish without the current remote tree: $($_.Exception.Message)"
}
$readme = Get-Content -Raw (Join-Path $repo "_devdocs\SailsSite-README.md")

$includeTop = @(
  ".gitignore",
  ".env.example",
  "CNAME",
  "eslint.config.js",
  "index.html",
  "package-lock.json",
  "package.json",
  "postcss.config.js",
  "tailwind.config.js",
  "tsconfig.json",
  "vite.config.ts"
)
$includeDirs = @("server", "src", "public", "deploy", "_devdocs")
$excludedNames = @("node_modules", "dist", ".git", "_backups", "data")

$files = Get-ChildItem -LiteralPath $repo -Recurse -File | Where-Object {
  $relative = $_.FullName.Substring($repo.Length).TrimStart("\", "/")
  $parts = $relative -split '[\\/]'
  $excluded = $parts | Where-Object { $_ -in $excludedNames }
  $included = $parts[0] -in $includeDirs -or $relative -in $includeTop
  $workflow = $relative -eq ".github\workflows\ci.yml"
  $file = $_
  -not $excluded -and
  ($included -or $workflow) -and
  $file.Extension -ne ".mp3" -and
  $relative -ne "README.md"
}

$entries = New-Object System.Collections.Generic.List[object]
$index = 0
$uploaded = 0
$reused = 0
foreach ($file in $files) {
  $index++
  $relative = $file.FullName.Substring($repo.Length).TrimStart("\", "/").Replace("\", "/")
  $bytes = [IO.File]::ReadAllBytes($file.FullName)
  $blobSha = Get-GitBlobSha -Bytes $bytes
  if ($existingTree[$relative] -eq $blobSha) {
    $reused++
  } else {
    $payload = @{
      content = [Convert]::ToBase64String($bytes)
      encoding = "base64"
    } | ConvertTo-Json -Compress
    $blob = Invoke-GhApiJson -Arguments @("api", "$apiBase/git/blobs", "--method", "POST", "--input", "-") -InputJson $payload
    $blobSha = $blob.sha
    $uploaded++
    Start-Sleep -Milliseconds 250
  }
  $entries.Add(@{
    path = $relative
    mode = "100644"
    type = "blob"
    sha = $blobSha
  })
  if ($index % 20 -eq 0 -or $index -eq $files.Count) {
    Write-Host "processed $index/$($files.Count) (uploaded=$uploaded reused=$reused)"
  }
}

$readmeBytes = [Text.Encoding]::UTF8.GetBytes($readme)
$readmeSha = Get-GitBlobSha -Bytes $readmeBytes
if ($existingTree["README.md"] -ne $readmeSha) {
  $readmePayload = @{
    content = [Convert]::ToBase64String($readmeBytes)
    encoding = "base64"
  } | ConvertTo-Json -Compress
  $readmeBlob = Invoke-GhApiJson -Arguments @("api", "$apiBase/git/blobs", "--method", "POST", "--input", "-") -InputJson $readmePayload
  $readmeSha = $readmeBlob.sha
  $uploaded++
} else {
  $reused++
}
$entries.Add(@{
  path = "README.md"
  mode = "100644"
  type = "blob"
  sha = $readmeSha
})

Write-Host "blob summary: uploaded=$uploaded reused=$reused total=$($entries.Count)"

$treePayload = @{ tree = $entries } | ConvertTo-Json -Depth 8 -Compress
$tree = Invoke-GhApiJson -Arguments @("api", "$apiBase/git/trees", "--method", "POST", "--input", "-") -InputJson $treePayload
$parents = @()
if ($parentSha) {
  $parents = @($parentSha)
}
$commitPayload = @{
  message = $CommitMessage
  tree = $tree.sha
  parents = $parents
  author = @{
    name = "StarsailsClover"
    email = "140955561+StarsailsClover@users.noreply.github.com"
  }
  committer = @{
    name = "StarsailsClover"
    email = "140955561+StarsailsClover@users.noreply.github.com"
  }
} | ConvertTo-Json -Depth 8 -Compress
$commit = Invoke-GhApiJson -Arguments @("api", "$apiBase/git/commits", "--method", "POST", "--input", "-") -InputJson $commitPayload

if ($parentSha) {
  $refPayload = @{ sha = $commit.sha; force = $false } | ConvertTo-Json -Compress
  Invoke-GhApiJson -Arguments @("api", "$apiBase/git/refs/heads/main", "--method", "PATCH", "--input", "-") -InputJson $refPayload | Out-Null
} else {
  $refPayload = @{ ref = "refs/heads/main"; sha = $commit.sha } | ConvertTo-Json -Compress
  Invoke-GhApiJson -Arguments @("api", "$apiBase/git/refs", "--method", "POST", "--input", "-") -InputJson $refPayload | Out-Null
}

Write-Host "commit=$($commit.sha)"
