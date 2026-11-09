# Gestor de proyectos

Requiere Docker con Docker Compose v2.1 o posterior.

- macOS/Linux: `scripts/start.sh` y `scripts/stop.sh`
- Windows: `scripts\start.bat` y `scripts\stop.bat`

La aplicación se sirve en `http://localhost:8000`; la ruta de salud de la API es `/api/health`.

El acceso de demostración de la interfaz sigue siendo simulado en el navegador hasta completar la Parte 7. El backend ya ofrece rutas de autenticación con `usuario` / `contraseña`, hash de contraseña y cookie `HttpOnly`; la cuenta es solo para uso local y no está diseñada como autenticación de producción. SQLite se guarda en `data/kanban.sqlite3`; los datos sobreviven al reinicio del contenedor. Las sesiones activas de la API son en memoria y requieren volver a iniciar sesión después de reiniciar el servidor.
