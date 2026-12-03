@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul

if not exist "vqsv-studio-mods.json" (
  echo Chua co vqsv-studio-mods.json trong thu muc nay.
  echo Tren Studio, chon Nhap ^& Xuat, roi dat JSON tai ve cung thu muc voi tep nay.
  pause
  exit /b 1
)

echo 1. Dong goi day du nhung thay doi JAR ho tro
echo 2. Chi build vang va huy chuong khoi dau
choice /c 12 /n /m "Chon 1 hoac 2: "
if errorlevel 3 exit /b 1
if not errorlevel 1 exit /b 1
if errorlevel 2 (
  node tools/repack_jar.mjs --chi-tien --tu-dat-ten vqsv-studio-mods.json
) else (
  node tools/repack_jar.mjs --tu-dat-ten vqsv-studio-mods.json
)
set "build_result=%ERRORLEVEL%"
if not "%build_result%"=="0" echo Chua tao tep JAR. Xem ly do o tren.
pause
exit /b %build_result%
