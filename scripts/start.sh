#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
# Si Docker crea ./data al montarlo, queda propiedad de root y el contenedor no puede escribir.
mkdir -p data
docker compose up --build -d --wait
printf 'Aplicación disponible en http://localhost:8000\n'
