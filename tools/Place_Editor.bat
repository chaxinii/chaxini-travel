@echo off
cd /d "%~dp0"
where py >nul 2>&1
if %errorlevel%==0 (
  py -3 place_editor.pyw
) else (
  python place_editor.pyw
)
if errorlevel 1 pause
