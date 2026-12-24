@echo off
setlocal
title Voxa - Servidor Local

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado no PATH. Instale o Node.js 22+ em https://nodejs.org
  pause
  exit /b 1
)

node "%~dp0scripts\start-voxa.mjs" %*
set EXIT_CODE=%ERRORLEVEL%

if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERRO] O Voxa encerrou com codigo %EXIT_CODE%.
  pause
)
exit /b %EXIT_CODE%
