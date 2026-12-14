@echo off
title Pokedex Randomiser
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  set OPEN_BROWSER=1
  node "%~dp0scripts\server\serve.mjs"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\server\serve.ps1"
)

if %errorlevel% neq 0 pause
