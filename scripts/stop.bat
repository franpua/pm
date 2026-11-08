@echo off
cd /d "%~dp0.."
docker compose down
exit /b %errorlevel%
