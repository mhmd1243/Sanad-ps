@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Starts Sanad on http://127.0.0.1:4181 (or opens it if it is already running).
set PORT=4181
where node >nul 2>nul || (echo Node.js 22+ is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules\@anthropic-ai\sdk\package.json call npm ci --omit=dev
call :embeddings
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul && (
  echo Sanad is already running on port %PORT%.
  start "" http://127.0.0.1:%PORT%
  exit /b 0
)
echo Opening http://127.0.0.1:%PORT% ...
start "" http://127.0.0.1:%PORT%
node tools\serve.mjs
pause
exit /b 0

:embeddings
rem Semantic search: start the local embedding server once (port 8080) when the vectors and sentence-transformers exist.
set EMBEDDINGS_PROVIDER=
if not exist rag\index\vectors.json exit /b 0
python -c "import sentence_transformers" >nul 2>nul || (echo Semantic search off: pip install "sentence-transformers>=3" to enable it locally & exit /b 0)
netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul || start "Sanad embeddings" cmd /k python rag\embed_server.py
set EMBEDDINGS_PROVIDER=tei
set EMBEDDINGS_URL=http://127.0.0.1:8080/embed
set EMBEDDINGS_TIMEOUT_MS=8000
echo Semantic search: local embedding server on port 8080
exit /b 0
