#!/usr/bin/env bash
# Math Lesson Studio · macOS / Linux GitHub 一键安装脚本
# 用法：MLS_REPO="OWNER/MathLessons" curl -fsSL https://raw.githubusercontent.com/OWNER/MathLessons/main/install.sh | bash
set -euo pipefail

REPO="${MLS_REPO:-OWNER/MathLessons}"
TARGET="${MLS_TARGET:-codex}"
INSTALL_DIR="${HOME}/.math-lesson-studio"

echo "==> 数学备课工坊（Math Lesson Studio）安装程序"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ 未检测到 Node.js，请先安装 Node.js >= 18（https://nodejs.org/）" >&2
  exit 1
fi
MAJOR="$(node -v | sed 's/^v//' | cut -d. -f1)"
if [ "$MAJOR" -lt 18 ]; then
  echo "❌ 当前 Node.js 版本 $(node -v) 过低，需要 >= 18" >&2
  exit 1
fi

if [ "$REPO" = "OWNER/MathLessons" ]; then
  echo "❌ 请先设置 MLS_REPO=\"你的用户名/MathLessons\"，或直接 git clone 后运行 node bin/math-lesson-studio.mjs install --target codex" >&2
  exit 1
fi

rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR"

TAR_URL="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" 2>/dev/null \
  | grep -Eo 'https://[^"]+math-lesson-studio-[^"]+\.tar\.gz' | head -n 1 || true)"

if [ -n "$TAR_URL" ]; then
  echo "==> 下载最新离线 Release 包：$TAR_URL"
  curl -fsSL "$TAR_URL" | tar -xz -C "$INSTALL_DIR" --strip-components=1
else
  echo "==> 克隆仓库：https://github.com/${REPO}.git"
  git clone --depth 1 "https://github.com/${REPO}.git" "$INSTALL_DIR"
fi

EXTRA_ARGS=()
if [ -n "${MLS_DATA_DIR:-}" ]; then
  EXTRA_ARGS+=(--data-dir "$MLS_DATA_DIR")
fi

node "$INSTALL_DIR/bin/math-lesson-studio.mjs" install --target "$TARGET" "${EXTRA_ARGS[@]}"
node "$INSTALL_DIR/bin/math-lesson-studio.mjs" doctor
echo "🎉 安装完成！请重启目标 Agent（如 Codex）后开始使用。"
