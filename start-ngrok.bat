@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=4181
where node >nul 2>nul || (echo Node.js 22+ is required: https://nodejs.org & pause & exit /b 1)
where ngrok >nul 2>nul || (echo Install ngrok and make sure ngrok.exe is available in PATH, then try again. & pause & exit /b 1)
if not exist node_modules\@anthropic-ai\sdk\package.json call npm ci --omit=dev
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul || start "Sanad Arabic server" /D "%~dp0" cmd /k "set PORT=%PORT% && node tools\serve.mjs --tunnel"
timeout /t 3 /nobreak >nul
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul || (echo Sanad did not start on port %PORT%. Check the Sanad Arabic server window. & pause & exit /b 1)
ngrok http %PORT%
if errorlevel 1 (
  echo.
  echo If ngrok reported ERR_NGROK_4018, configure your account token once:
  echo ngrok config add-authtoken YOUR_AUTHTOKEN
  echo Keep the token private, then run start-ngrok.bat again.
  pause
)
