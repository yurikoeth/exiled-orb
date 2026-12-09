@echo off
rem Double-click to build the installers. Pass "dev" or "check" for the other modes:
rem   build.bat           check + build installers
rem   build.bat dev       run in dev mode
rem   build.bat check     typecheck, lint, tests only
title ExiledOrb build
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
pause
