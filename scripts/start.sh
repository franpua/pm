#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
docker compose up --build -d --wait
printf 'Aplicación disponible en http://localhost:8000\n'
