# Math Lesson Studio · Windows PowerShell GitHub 一键安装脚本
# 用法（发布到 GitHub 后把 OWNER 替换为你的 GitHub 用户名）：
#   $env:MLS_REPO="OWNER/MathLessons"; irm https://raw.githubusercontent.com/OWNER/MathLessons/main/install.ps1 | iex
# 可选参数环境变量：
#   $env:MLS_TARGET="codex"   # 可选 codex / antigravity / claude / cursor / all
#   $env:MLS_DATA_DIR="C:\Users\<你>\MathLessons"

$ErrorActionPreference = "Stop"

$Repo = if ($env:MLS_REPO) { $env:MLS_REPO } else { "OWNER/MathLessons" }
$Target = if ($env:MLS_TARGET) { $env:MLS_TARGET } else { "codex" }
$InstallDir = Join-Path $env:USERPROFILE ".math-lesson-studio"

Write-Host "==> 数学备课工坊（Math Lesson Studio）Windows 安装程序" -ForegroundColor Cyan

# 1. 检查 Node.js >= 18
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "未检测到 Node.js。请先安装 Node.js 18 及以上版本（https://nodejs.org/），再重新运行。"
}
$nodeVer = (& node -v).TrimStart("v")
$major = [int]($nodeVer.Split(".")[0])
if ($major -lt 18) {
  Write-Error "当前 Node.js 版本为 v$nodeVer，需要 >= 18。"
}
Write-Host "✔ Node.js v$nodeVer" -ForegroundColor Green

# 2. 优先下载最新 GitHub Release（含离线 KaTeX 字体），失败则回退到 git clone 或 main zip
if (Test-Path $InstallDir) {
  Write-Host "==> 更新现有安装目录：$InstallDir"
  Remove-Item -Recurse -Force $InstallDir
}
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

$downloaded = $false
if ($Repo -ne "OWNER/MathLessons") {
  try {
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "math-lesson-studio-installer" }
    $zipAsset = $release.assets | Where-Object { $_.name -like "math-lesson-studio-*.zip" } | Select-Object -First 1
    if ($zipAsset) {
      $tmpZip = Join-Path $env:TEMP "math-lesson-studio-release.zip"
      Write-Host "==> 正在下载离线 Release 包：$($zipAsset.name)"
      Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $tmpZip
      Expand-Archive -Path $tmpZip -DestinationPath $InstallDir -Force
      Remove-Item $tmpZip -Force
      # 若压缩包内含单层根目录，自动上提
      $inner = Get-ChildItem $InstallDir
      if ($inner.Count -eq 1 -and $inner[0].PSIsContainer -and (Test-Path (Join-Path $inner[0].FullName "bin\math-lesson-studio.mjs"))) {
        Get-ChildItem $inner[0].FullName | Move-Item -Destination $InstallDir -Force
        Remove-Item $inner[0].FullName -Recurse -Force
      }
      $downloaded = $true
    }
  } catch {
    Write-Host "ℹ️ 未找到 Release 压缩包，改用仓库源码拉取…" -ForegroundColor Yellow
  }

  if (-not $downloaded) {
    if (Get-Command git -ErrorAction SilentlyContinue) {
      Write-Host "==> git clone https://github.com/$Repo.git"
      & git clone --depth 1 "https://github.com/$Repo.git" $InstallDir
      $downloaded = $true
    } else {
      $tmpZip = Join-Path $env:TEMP "math-lesson-studio-main.zip"
      Invoke-WebRequest -Uri "https://github.com/$Repo/archive/refs/heads/main.zip" -OutFile $tmpZip
      Expand-Archive -Path $tmpZip -DestinationPath $InstallDir -Force
      Remove-Item $tmpZip -Force
      $inner = Get-ChildItem $InstallDir | Select-Object -First 1
      if ($inner -and $inner.PSIsContainer) {
        Get-ChildItem $inner.FullName | Move-Item -Destination $InstallDir -Force
        Remove-Item $inner.FullName -Recurse -Force
      }
      $downloaded = $true
    }
  }
} else {
  Write-Error "请先设置 `$env:MLS_REPO='你的GitHub用户名/MathLessons'，或直接 git clone 仓库后执行：node bin/math-lesson-studio.mjs install --target codex"
}

# 3. 执行注册与自检
$cli = Join-Path $InstallDir "bin\math-lesson-studio.mjs"
$installArgs = @($cli, "install", "--target", $Target)
if ($env:MLS_DATA_DIR) {
  $installArgs += @("--data-dir", $env:MLS_DATA_DIR)
}
& node @installArgs
& node $cli doctor

Write-Host "`n🎉 安装成功！请重启 Codex 桌面版，然后直接输入：帮我备一节《函数的单调性》" -ForegroundColor Green
