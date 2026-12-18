@echo off
cd /d "%~dp0"
echo Serving http://localhost:8780  (Ctrl+C to stop)
start "" http://localhost:8780/index.html
python -m http.server 8780
