@echo off
title Stop Pokedex Randomiser
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  node "%~dp0scripts\server\stop.mjs"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\server\stop.ps1"
)

timeout /t 2 /nobreak >nul 2>nul
