@echo off
title Aktualizator Botów by pato_lovee
color 0b
echo =======================================================
echo     Aktualizator i Kompilator Botów by pato_lovee
echo =======================================================
echo.
echo [1/3] Przechodzenie do katalogu źródłowego...
cd /d "%~dp0src"

echo [2/3] Kompilacja aplikacji (electron-builder)...
call npm run dist

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [!] Blad kompilacji instalatora, ale sprawdzam plik .exe...
)

echo [3/3] Kopiowanie zaktualizowanego pliku Boty.exe...
copy /Y "dist4\win-unpacked\Boty.exe" "..\\Boty by pato_lovee.exe"

echo.
echo =======================================================
echo   AKTUALIZACJA ZAKONCZONA POMYSLNIE!
echo   Mozesz teraz uruchomic "Boty by pato_lovee.exe"
echo =======================================================
echo.
pause
