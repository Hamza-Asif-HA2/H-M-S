@echo off
cd /d "%~dp0"
node scripts\start.js
if errorlevel 1 pause
