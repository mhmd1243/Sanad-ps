@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=4181
where node >nul 2>nul || (echo Node.js 22+ is required: https://nodejs.org & pause & exit /b 1)
where ngrok >nul 2>nul || (echo Install ngrok and make sure ngrok.exe is available in PATH, then try again. & pause & exit /b 1)
if not exist node_modules\@anthropic-ai\sdk\package.json call npm ci --omit=dev
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul || start "Sanad Arabic server" /B node tools\serve.mjs --tunnel
timeout /t 2 /nobreak >nul
ngrok http %PORT%
