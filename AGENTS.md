# Aplicación de Gestión de Proyectos

## Requisitos de Negocio

Este proyecto está construyendo una Aplicación de Gestión de Proyectos. Características principales:
- Un usuario puede registrarse, iniciar sesión y cambiar su contraseña
- Un administrador gestiona las cuentas: crear, cambiar rol, restablecer contraseña y eliminar
- Cada usuario tiene varios tableros Kanban, uno por proyecto, y puede compartirlos con otros usuarios
- Las columnas de un tablero se pueden añadir, renombrar, ordenar y eliminar (solo si están vacías); la última representa el trabajo terminado
- Las tarjetas se pueden mover con arrastrar y soltar, editar y filtrar; tienen prioridad, fecha límite opcional, etiquetas, subtareas, comentarios y, en tableros compartidos, responsable
- Cada tablero guarda un historial de actividad con quién hizo cada cambio, también los del asistente
- Hay una característica de chat con IA en la barra lateral; la IA puede crear / editar / mover una o más tarjetas

## Limitaciones

Una base nueva incluye una cuenta de demostración, administradora, con credenciales públicas ('usuario' y 'contraseña').

La aplicación se ejecuta localmente (en un contenedor docker)

## Decisiones Técnicas

- Frontend NextJS
- Backend Python FastAPI, incluyendo servir el sitio estático NextJS en /
- Todo empaquetado en un contenedor Docker
- Usar "uv" como gestor de paquetes para python en el contenedor Docker
- Usar OpenRouter para las llamadas de IA. Una OPENROUTER_API_KEY está en .env en la raíz del proyecto
- Usar OpenRouter con el enrutador `openrouter/free` para seleccionar modelos gratuitos disponibles
- Usar base de datos SQLLite local, creando una nueva bd si no existe
- Scripts de inicio y parada del servidor para Mac, PC, Linux en scripts/

## Punto de Partida

El MVP (Partes 1-10 de `docs/PLAN.md`) y su ampliación a varios usuarios y tableros (Partes 11 y 12) están completos: el frontend en `frontend/` se compila como sitio estático y lo sirve el backend FastAPI de `backend/` dentro de un único contenedor Docker, con persistencia en SQLite y chat con IA. La revisión de código y sus hallazgos están en `docs/code_review.md`.

## Esquema de Color

- Amarillo Acentuado: `#ecad0a` - líneas acentuadas, destacados
- Azul Primario: `#209dd7` - enlaces, secciones clave
- Púrpura Secundario: `#753991` - botones de envío, acciones importantes
- Azul Marino Oscuro: `#032147` - títulos principales
- Texto Gris: `#6b6b6b` - texto de apoyo, etiquetas (contraste mínimo 4.5:1 sobre el fondo)

## Estándares de Codificación

1. Usar las últimas versiones de librerías y enfoques idiomáticos a partir de hoy
2. Mantenerlo simple - NUNCA sobre-ingenierizar, SIEMPRE simplificar, NO hay programación defensiva innecesaria. Sin características extra - enfócate en la simplicidad.
3. Ser conciso. Mantener README mínimo. IMPORTANTE: nunca emojis
4. Cuando encuentres problemas, siempre identifica la causa raíz antes de intentar una solución. No adivines. Prueba con evidencia, luego corrige la causa raíz.

## Documentación de Trabajo

Todos los documentos para planificación y ejecución de este proyecto estarán en el directorio docs/.
Por favor revisa el documento docs/PLAN.md antes de continuar.