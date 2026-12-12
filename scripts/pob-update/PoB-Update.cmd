@echo off
setlocal
chcp 65001 >nul
"%ProgramFiles%\nodejs\node.exe" "%~dp0quick-update.mjs"
if errorlevel 1 pause
