@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

title Minecraft_AnvilAtlas Studio

echo ========================================================
echo   Minecraft_AnvilAtlas - One-Click Launcher / 一键启动
echo ========================================================
echo.

set "PY_CMD="
where py >nul 2>&1
if %errorlevel%==0 (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>&1
    if !errorlevel!==0 set "PY_CMD=py -3"
)
if "%PY_CMD%"=="" (
    where python >nul 2>&1
    if !errorlevel!==0 (
        python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>&1
        if !errorlevel!==0 set "PY_CMD=python"
    )
)

if "%PY_CMD%"=="" (
    echo [ERROR] Python 3.10+ is required / 未检测到 Python 3.10 及以上版本。
    echo Please install Python from https://www.python.org/downloads/
    echo and check "Add Python to PATH" during installation.
    echo 请前往 https://www.python.org/downloads/ 安装 Python，并勾选 "Add Python to PATH"。
    echo.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/3] Creating virtual environment (.venv)... / 正在创建虚拟环境...
    %PY_CMD% -m venv .venv
    if !errorlevel! neq 0 (
        echo [ERROR] Failed to create .venv / 虚拟环境创建失败。
        pause
        exit /b 1
    )
)

".venv\Scripts\python.exe" -c "import flask, numpy, PIL, scipy, numba" >nul 2>&1
if %errorlevel% neq 0 (
    echo [2/3] Installing dependencies from requirements.txt... / 正在安装依赖包...
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt
    if !errorlevel! neq 0 (
        echo [ERROR] Dependency installation failed / 依赖安装失败，请检查网络连接。
        pause
        exit /b 1
    )
)

echo [3/3] Starting Minecraft_AnvilAtlas Studio... / 正在启动本地工坊...
echo Press Ctrl+C to stop the server / 按 Ctrl+C 停止服务。
echo.

set "PYTHONDONTWRITEBYTECODE=1"
set "PYTHONUTF8=1"
if not defined ANVIL_ATLAS_OPEN set "ANVIL_ATLAS_OPEN=1"
".venv\Scripts\python.exe" -B studio.py

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Studio exited with code %errorlevel% / 工坊异常退出。
    pause
)
endlocal
