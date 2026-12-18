@echo off
cd /d "%~dp0"
echo Serving http://localhost:8810  (Ctrl+C to stop)
start "" http://localhost:8810/index.html
python -m http.server 8810
