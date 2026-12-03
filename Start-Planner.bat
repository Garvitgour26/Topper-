@echo off
title Topper - My Study. My Rules.
echo Starting Topper (My Study. My Rules.) on http://localhost:8765 ...
start "" "http://localhost:8765/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port 8765
pause
