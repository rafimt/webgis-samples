@echo off
cd /d "%~dp0.."
echo Serving http://localhost:8790/utility-dashboard/index.html  (Ctrl+C to stop)
start "" http://localhost:8790/utility-dashboard/index.html
python -m http.server 8790
