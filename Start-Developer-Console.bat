@echo off
setlocal enabledelayedexpansion

title HelpBot Local Developer Console
set "REPO_ROOT=%~dp0"
set "CONSOLE_DIR=%REPO_ROOT%developer-console"
set "BACKEND_DIR=%CONSOLE_DIR%\backend"
set "VENV_DIR=%CONSOLE_DIR%\.venv"
set "VENV_PY=%VENV_DIR%\Scripts\python.exe"

echo ==================================================================
echo   HelpBot Enterprise Assistant - Local Developer Console Launcher
echo ==================================================================

:: Locate Python 3.10+
set "SYS_PY="
where py >nul 2>&1
if %ERRORLEVEL%==0 (
    py -3 --version >nul 2>&1
    if !ERRORLEVEL!==0 set "SYS_PY=py -3"
)
if not defined SYS_PY (
    where python >nul 2>&1
    if %ERRORLEVEL%==0 (
        python --version >nul 2>&1
        if !ERRORLEVEL!==0 set "SYS_PY=python"
    )
)

if not defined SYS_PY (
    echo [ERROR] Python 3.10+ was not found in PATH.
    echo Install Python 3.11+ from https://www.python.org/downloads/ and check "Add python.exe to PATH".
    pause
    exit /b 1
)

:: Create isolated virtual environment if missing
if not exist "%VENV_PY%" (
    echo [Setup] Creating isolated Python virtual environment in developer-console\.venv ...
    %SYS_PY% -m venv "%VENV_DIR%"
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
)

:: Verify required packages are installed
"%VENV_PY%" -c "import fastapi, uvicorn, pydantic, httpx" >nul 2>&1
if errorlevel 1 (
    echo [Setup] Installing Developer Console dependencies...
    "%VENV_PY%" -m pip install --disable-pip-version-check -r "%BACKEND_DIR%\requirements.txt"
    if errorlevel 1 (
        echo [ERROR] Failed to install Developer Console Python dependencies.
        echo Check internet connectivity or proxy settings and retry.
        pause
        exit /b 1
    )
)

:: Launch local controller (binds strictly to 127.0.0.1 and opens browser automatically)
echo [Launch] Starting HelpBot Local Developer Console on http://127.0.0.1:9100 ...
"%VENV_PY%" "%BACKEND_DIR%\run_console.py"
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Developer Console exited with code %EXIT_CODE%.
    pause
)

exit /b %EXIT_CODE%
