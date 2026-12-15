@echo off
cd /d "%~dp0.."
if not exist data mkdir data
docker compose up --build -d --wait
if errorlevel 1 exit /b %errorlevel%
echo Aplicacion disponible en http://localhost:8000
