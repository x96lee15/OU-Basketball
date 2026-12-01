@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update_website.ps1" %*
set EXIT_CODE=%ERRORLEVEL%
echo.
if %EXIT_CODE% neq 0 (
    echo Update failed with exit code %EXIT_CODE%.
)
pause
exit /b %EXIT_CODE%
