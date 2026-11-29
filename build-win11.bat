@echo off
setlocal enabledelayedexpansion
title MaxSubtitle — Windows 11 Installer Builder (© iman.mn_)

echo ============================================================
echo   MaxSubtitle v1.0.0 — Windows 11 (.exe) Build Script
echo   Copyright (c) iman.mn_
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js tidak ditemukan. Silakan instal Node.js LTS ^(v20+^) dari https://nodejs.org
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm tidak ditemukan. Pastikan Node.js terinstal dengan benar.
    pause
    exit /b 1
)

echo [1/4] Memasang dependensi Node.js...
call npm install
if errorlevel 1 (
    echo [ERROR] npm install gagal.
    pause
    exit /b 1
)

echo.
echo [2/4] Memverifikasi modul inti MaxSubtitle...
call npm test
if errorlevel 1 (
    echo [ERROR] Pengujian modul inti gagal.
    pause
    exit /b 1
)

echo.
echo [3/4] Membangun aplikasi React + Electron ^(production^)...
call npm run build
if errorlevel 1 (
    echo [ERROR] Build TypeScript/Vite gagal.
    pause
    exit /b 1
)

echo.
echo [4/4] Mengemas Installer Windows 11 ^(.exe^)...
call npm run dist:win
if errorlevel 1 (
    echo [ERROR] electron-builder gagal membuat installer .exe.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   SUKSES! Installer Windows 11 tersedia di folder:
echo   release\MaxSubtitle-Setup-1.0.0.exe
echo ============================================================
echo.
pause
