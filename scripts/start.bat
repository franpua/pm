@echo off
cd /d "%~dp0.."
docker compose up --build -d --wait
if errorlevel 1 exit /b %errorlevel%
echo Aplicacion disponible en http://localhost:8000
