#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "========================================================"
echo "  Minecraft_AnvilAtlas - One-Click Launcher / 一键启动"
echo "========================================================"
echo

PY_CMD=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1; then
    if "$cand" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >/dev/null 2>&1; then
      PY_CMD="$cand"
      break
    fi
  fi
done

if [ -z "$PY_CMD" ]; then
  echo "[ERROR] Python 3.10+ is required / 未检测到 Python 3.10 及以上版本。"
  echo "Please install Python 3.10+: https://www.python.org/downloads/"
  exit 1
fi

if [ ! -x ".venv/bin/python" ]; then
  echo "[1/3] Creating virtual environment (.venv)... / 正在创建虚拟环境..."
  "$PY_CMD" -m venv .venv
fi

if ! ".venv/bin/python" -c "import flask, numpy, PIL, scipy, numba" >/dev/null 2>&1; then
  echo "[2/3] Installing dependencies from requirements.txt... / 正在安装依赖包..."
  ".venv/bin/python" -m pip install -r requirements.txt
fi

echo "[3/3] Starting Minecraft_AnvilAtlas Studio... / 正在启动本地工坊..."
echo "Press Ctrl+C to stop the server / 按 Ctrl+C 停止服务。"
echo

export PYTHONDONTWRITEBYTECODE=1
export PYTHONUTF8=1
export ANVIL_ATLAS_OPEN="${ANVIL_ATLAS_OPEN:-1}"
exec ".venv/bin/python" -B studio.py
