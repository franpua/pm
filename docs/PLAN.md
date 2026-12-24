# Plan de implementación

## Alcance y decisiones acordadas

- Aplicación local de gestión de proyectos con un tablero Kanban por usuario.
- Credenciales de demostración acordadas: `usuario` / `contraseña`. La autenticación es solo para el MVP local, no para producción.
- Frontend Next.js exportado como archivos estáticos; FastAPI sirve esos archivos en `/` y expone la API bajo `/api`.
- Un contenedor Docker, con SQLite persistida fuera del ciclo de vida del contenedor mediante un volumen local.
- OpenRouter con selección de modelos gratuitos disponibles. La clave se lee desde `.env` en ejecución y no se incluye en la imagen ni en el repositorio.
- Mantener las cinco columnas iniciales; el usuario puede cambiar sus nombres, pero no añadir ni eliminar columnas en este MVP.
- Las pruebas de IA deben ser repetibles sin red ni credenciales mediante respuestas simuladas. Las pruebas reales contra OpenRouter serán una comprobación manual opcional.

## Orden de trabajo y aprobaciones

Se seguirá el orden de las partes 1–10. La Parte 1 termina con este plan y el documento de contexto del frontend; no se iniciará la Parte 2 hasta que el usuario revise y apruebe este plan. La propuesta de esquema de la Parte 5 también requiere aprobación antes de implementar ese esquema en el backend.

El trabajo de cada parte se considera terminado solo al satisfacer sus criterios de éxito. Si la inspección durante la implementación revela una incompatibilidad técnica con el enfoque propuesto, se documentará la causa y se solicitará aprobación antes de cambiar una decisión de alcance o comportamiento.

## Parte 1: Planificación y contexto del frontend

- [x] Desglosar cada parte en tareas verificables, pruebas y criterios de éxito.
- [x] Documentar el estado y la organización actuales del frontend en `frontend/AGENTS.md`.
- [x] Resolver la discrepancia de credenciales: prevalecen `usuario` / `contraseña`, confirmadas por el usuario.
- [x] Obtener la revisión y aprobación del usuario antes de comenzar la Parte 2.

**Pruebas:** revisión del plan y comprobación de que el documento de contexto describe el código existente sin atribuirle persistencia o autenticación que aún no tiene.

**Criterio de éxito:** el usuario aprueba el alcance, el orden, las decisiones técnicas y los criterios de aceptación de este plan.

## Parte 2: Contenedor, backend mínimo y scripts

- [x] Inspeccionar requisitos del entorno local y elegir una configuración Docker sencilla que produzca una sola imagen/servicio.
- [x] Crear el backend FastAPI gestionado con `uv`, con una ruta de comprobación de salud bajo `/api`.
- [x] Crear una página HTML estática mínima de comprobación y verificar que FastAPI la sirve en `/`, sin interceptar las rutas `/api`.
- [x] Añadir scripts de inicio y parada para macOS/Linux y Windows, usando Docker y evitando duplicar la configuración entre plataformas.
- [x] Documentar únicamente los pasos mínimos para iniciar, comprobar y detener el servicio, incluyendo los prerrequisitos.

**Pruebas:** construir la imagen; iniciar el contenedor; comprobar la página en `/` y la respuesta de salud en `/api`; detenerlo con cada script en la plataforma disponible. Para plataformas no disponibles localmente, comprobar sintaxis y comandos de forma estática.

**Criterios de éxito:** una sola ejecución de inicio deja la página y la API accesibles localmente; la parada termina el servicio; los errores de configuración o de inicio no se presentan como éxitos.

## Parte 3: Exportación estática e integración del frontend

- [x] Configurar Next.js para generar los archivos estáticos compatibles con el modo de servicio de FastAPI.
- [x] Integrar la compilación del frontend en la imagen, respetando la separación entre archivos estáticos y API.
- [x] Sustituir la página HTML de comprobación por la aplicación Kanban existente en `/`.
- [x] Comprobar rutas, recursos estáticos, estilos, fuentes y comportamiento de cliente con el servidor empaquetado, no solo con `next dev`.
- [x] Mantener la apariencia y las interacciones actuales del tablero durante el cambio de forma de despliegue.

**Pruebas:** `npm run lint`, `npm run test:unit`, `npm run build` en el frontend y pruebas de navegador contra el contenedor que cubran carga del tablero y recursos estáticos.

**Criterios de éxito:** la raíz `/` muestra el Kanban de demostración servido por FastAPI; los archivos estáticos cargan sin errores y `/api` sigue accesible.

## Parte 4: Experiencia de inicio y cierre de sesión

- [x] Añadir una pantalla de inicio de sesión que solicite las credenciales acordadas (`usuario` / `contraseña`).
- [x] Impedir que el tablero sea visible antes de iniciar sesión y permitir cerrar sesión desde la aplicación.
- [x] Mantener explícito el carácter simulado/local de esta etapa; no presentar una comprobación hecha únicamente en el navegador como autenticación segura.
- [x] Cubrir estados de credenciales válidas e inválidas, acceso, cierre de sesión y navegación/recarga.

**Pruebas:** pruebas unitarias de la interfaz y pruebas Playwright de acceso correcto, rechazo, protección del tablero y cierre de sesión.

**Criterios de éxito:** el flujo visible funciona de extremo a extremo y la interfaz no muestra el tablero hasta iniciar sesión; las credenciales incorrectas muestran un error comprensible. Esta simulación local no es un límite de seguridad; la sesión autoritativa del backend se comprobará en la Parte 7.

## Parte 5: Propuesta y aprobación del esquema de datos

- [x] Definir y guardar una propuesta JSON validable para usuarios, tablero, columnas, tarjetas y orden de las tarjetas.
- [x] Definir claves, relaciones, restricciones, identificadores y valores iniciales, manteniendo soporte para varios usuarios y un tablero por usuario.
- [x] Documentar en `docs/` el esquema, cómo se representa el orden y cómo se crea/inicializa la base de datos.
- [x] Aclarar cómo se conserva la identidad del único usuario de demostración sin limitar el modelo a un único usuario futuro.
- [x] Presentar la propuesta al usuario y obtener su aprobación antes de implementar la persistencia.

**Pruebas:** validar que el JSON se puede analizar; revisar que las referencias entre usuario, tablero, columnas y tarjetas sean coherentes y que el modelo permita más usuarios sin cambiar su estructura básica.

**Criterios de éxito:** los documentos describen un esquema sin ambigüedades para crear, leer y actualizar un tablero; el usuario aprueba la propuesta antes de continuar con su implementación.

## Parte 6: API de tablero y persistencia SQLite

- [x] Implementar el esquema aprobado con SQLite y crear automáticamente la base de datos y los datos iniciales cuando no existan.
- [x] Añadir operaciones de backend para iniciar/cerrar sesión y obtener/modificar el tablero del usuario autenticado.
- [x] Validar en el servidor las operaciones de columnas y tarjetas, conservando las cinco columnas fijas y evitando referencias inconsistentes.
- [x] Persistir títulos de columnas, contenido de tarjetas y orden/movimientos de forma atómica.
- [x] Mantener la base de datos en una ruta montada como volumen Docker y excluirla del control de versiones.
- [x] Manejar errores de validación, sesión y base de datos con respuestas HTTP explícitas.

**Pruebas:** pruebas `pytest` para inicialización en base nueva, autenticación, permisos, lectura, creación/edición/eliminación/movimiento de tarjetas, renombrado, validación y persistencia tras reiniciar la aplicación. Usar bases temporales en pruebas.

**Criterios de éxito:** la API solo devuelve o modifica el tablero de la sesión autenticada; una base nueva se inicializa automáticamente y los cambios sobreviven al reinicio del contenedor.

## Parte 7: Frontend conectado al backend

- [x] Sustituir el estado local de demostración por datos obtenidos y modificados mediante la API.
- [x] Conectar el inicio y cierre de sesión con el backend, usando una sesión que no exponga el secreto de autenticación al JavaScript del navegador.
- [x] Conectar renombrado, altas, ediciones, eliminaciones y movimientos con la persistencia del servidor.
- [x] Mostrar estados de carga y errores de API sin perder silenciosamente cambios ni mostrar datos inventados como guardados.
- [x] Confirmar que cerrar sesión impide recuperar el tablero y que iniciar sesión de nuevo carga el estado persistido.

**Pruebas:** pruebas unitarias de cliente con API simulada; Playwright para inicio de sesión, operaciones del tablero, recarga, persistencia y cierre de sesión contra la aplicación empaquetada. Ejecutar también las suites backend y frontend.

**Criterios de éxito:** todas las interacciones del tablero se reflejan en SQLite y reaparecen tras recargar; la experiencia de login usa la sesión del backend y el frontend informa claramente de fallos.

**Decisiones de interacción y verificación del arrastre:** el destino de una tarjeta se determina por la zona que contiene el puntero (`pointerWithin`); no se usa una tarjeta cercana como destino si el puntero no está sobre un elemento arrastrable o una columna. Al soltar sobre una tarjeta, se inserta antes o después según la mitad de la tarjeta en la que cae el puntero; al soltar en el área vacía de una columna, se añade al final. Las pruebas Playwright verifican el reordenamiento vertical, movimientos repetidos entre columnas y columnas vacías, la conservación de todas las tarjetas y el orden tras recargar.

## Parte 8: Conectividad básica con OpenRouter

- [x] Implementar un cliente de backend para OpenRouter que lea `OPENROUTER_API_KEY` del entorno y use `openai/gpt-oss-120b:free`.
- [x] No registrar ni devolver la clave; configurar `.env` local y `.gitignore` sin guardar secretos en la imagen o en Git.
- [x] Añadir una comprobación mínima de IA con una pregunta de aritmética (2+2) para verificar petición y respuesta.
- [x] Definir manejo explícito de errores de configuración, red, proveedor y respuestas no válidas.

**Pruebas:** pruebas unitarias con el cliente HTTP simulado para éxito y errores. La llamada real de comprobación a OpenRouter será manual/opcional, solo si hay una clave configurada; no se imprimirá su valor.

**Criterios de éxito:** las pruebas no necesitan acceso externo; cuando se habilita la comprobación real, la aplicación recibe una respuesta válida del modelo y comunica los errores de conectividad de forma explícita.

## Parte 9: Chat con salida estructurada y cambios de tablero

- [x] Definir un contrato validable para entrada de chat (mensaje, historial necesario y tablero actual) y salida (respuesta y actualización opcional).
- [x] Enviar a la IA el tablero actual y el historial de conversación requerido, limitando el contexto a lo necesario para la solicitud.
- [x] Validar en backend la salida de la IA antes de aceptar cambios; rechazar operaciones mal formadas o referencias a elementos inexistentes.
- [x] Aplicar los cambios válidos mediante la misma lógica de persistencia/API usada por las operaciones directas del tablero.
- [x] No permitir que texto de la respuesta del modelo omita las validaciones del servidor ni ejecute acciones arbitrarias.

**Pruebas:** pruebas backend simulando respuestas válidas, sin cambios, mal formadas y errores del proveedor; comprobar que solo las actualizaciones válidas se persisten y que las respuestas incluyen el mensaje y el estado actualizado según el contrato.

**Criterios de éxito:** cada solicitud usa el tablero actual y el contexto de conversación; la respuesta se valida antes de cambiar SQLite; las pruebas cubren cambios de una o varias tarjetas sin depender de OpenRouter real.

**Contrato implementado:** `POST /api/chat` recibe `{ "message": "...", "history": [{ "role": "user|assistant", "content": "..." }] }`; el historial es opcional y admite hasta 20 mensajes. Devuelve `{ "reply": "...", "board": { "columns": [...], "cards": {...} } }`. La IA solo puede proponer acciones `create_card`, `edit_card` y `move_card`; las referencias y posiciones se comprueban contra el tablero vigente y todas las acciones se guardan en una única transacción. Una salida estructural o semánticamente inválida no modifica SQLite.

## Parte 10: Widget de chat y aceptación integral

- [x] Añadir un panel lateral de chat coherente con la interfaz y accesible por teclado.
- [x] Permitir enviar mensajes, ver el historial de la sesión, el estado de espera y errores recuperables.
- [x] Mostrar la respuesta del asistente y actualizar el tablero automáticamente cuando la API devuelva cambios validados.
- [x] Mantener visibles los cambios del tablero y el chat después de respuestas satisfactorias; no duplicar ni descartar cambios al refrescar el estado.
- [x] Ejecutar pruebas de extremo a extremo del flujo login → tablero → chat → actualización del tablero, además de las suites unitarias y de compilación.
- [x] Verificar el inicio/parada mediante los scripts y una última prueba de persistencia reiniciando el contenedor.

**Pruebas:** pruebas unitarias de componentes y del contrato cliente/API; Playwright con API/LLM simulados para chat, actualización y errores; revisión manual local opcional con OpenRouter real.

**Criterios de éxito:** una solicitud de chat puede producir una respuesta sin cambios o actualizar el tablero automáticamente; login, persistencia, servicio estático, API y scripts funcionan juntos; las pruebas automatizadas no requieren credenciales reales ni red externa.

**Interacción implementada:** el panel conserva en memoria el historial de la conversación mientras permanece abierta la sesión autenticada; envía como contexto hasta los últimos 20 mensajes. Intro envía y Mayús+Intro agrega una línea. Los errores conservan el borrador para reintentar. El historial y el tablero desaparecen de la interfaz al cerrar sesión.

**Ajuste de proveedor:** el slug `openai/gpt-oss-120b:free` dejó de estar disponible gratuitamente (OpenRouter respondió HTTP 404). Se usa `openrouter/free`, verificado con HTTP 200 y salida JSON compatible con el contrato, para conservar el requisito de no usar modelos de pago.

## Parte 11: Varios usuarios y tableros

Amplía el alcance del MVP a petición del usuario; sustituye las decisiones anteriores de una sola cuenta, un tablero por usuario y columnas fijas.

- [x] Migrar las bases del MVP sin perder datos (`PRAGMA user_version`).
- [x] Registro, cambio de contraseña y administración de usuarios con roles.
- [x] Varios tableros por usuario, aislados entre cuentas: crear, renombrar, eliminar y ver el progreso.
- [x] Añadir, ordenar y eliminar columnas vacías.
- [x] Prioridad y fecha límite en las tarjetas, también desde el chat; búsqueda y filtros.
- [x] Cobertura mínima exigida en CI para backend y frontend.

**Decisiones:** la última columna representa el trabajo terminado (progreso y vencimientos). La API cuelga de `/api/boards/{board_id}` y responde 404 a tableros ajenos para no revelar que existen. Siempre queda al menos un administrador. La IA no puede eliminar tarjetas, cambiar columnas ni quitar una fecha límite.

**Pruebas:** migración desde el esquema del MVP y comparación con una base nueva, permisos y aislamiento por ruta, invalidación de sesiones, vistas con API simulada y recorridos E2E de registro, tableros, columnas, filtros y administración.

## Parte 12: Tableros compartidos

- [x] Compartir un tablero por nombre de usuario, retirar el acceso y abandonarlo.
- [x] Asignar un responsable a cada tarjeta, también desde el chat, y filtrar por responsable.
- [x] Mostrar los cambios de otras personas sin recargar y no deshacerlos al guardar una edición.

**Decisiones:** hay dos niveles de acceso, propietario y miembro; el miembro puede cambiar tarjetas y columnas, y solo el propietario renombra, elimina y comparte. Quien pierde el acceso deja de ser responsable de sus tarjetas. Los cambios ajenos se obtienen por consulta periódica (10 segundos), suficiente para un uso local; si dos personas cambian el mismo campo, prevalece la última escritura. Eliminar una cuenta elimina también los tableros que haya compartido.

**Pruebas:** permisos de propietario y miembro por ruta, retirada de acceso, responsables no válidos, migración desde la versión 1, actualización con ediciones simultáneas y un recorrido E2E con dos navegadores.

## Parte 13: Etiquetas, comentarios y actividad

- [x] Etiquetar tarjetas, también desde el chat, buscarlas y filtrar por etiqueta.
- [x] Comentar en las tarjetas y eliminar comentarios.
- [x] Ver el historial de cambios de cada tablero con su autor.

**Decisiones:** las etiquetas son texto libre en minúsculas, sin colores ni pantalla de gestión. Los comentarios no se editan; los elimina su autor o el propietario del tablero, y se conservan sin autor si se elimina la cuenta. El historial guarda frases ya redactadas en la misma transacción que el cambio, para que sigan siendo legibles al renombrar o eliminar; se muestran las últimas 100 y no se purga. El texto de los comentarios no se envía a OpenRouter.

**Pruebas:** permisos y aislamiento por ruta, normalización de etiquetas, registro de cada tipo de cambio y ausencia de registro si falla, migración desde la versión 2 y un recorrido E2E con dos navegadores.

## Parte 14: Subtareas

- [x] Añadir, completar y eliminar subtareas, con su progreso en la tarjeta.
- [x] Dividir una tarjeta en subtareas desde el chat.

**Decisiones:** hasta 50 por tarjeta, en orden de creación y sin edición del texto. Completarlas todas no mueve la tarjeta: la última columna sigue siendo la que indica el trabajo terminado. La IA solo puede añadirlas.

**Pruebas:** permisos y aislamiento por ruta, límite por tarjeta también desde el chat, migración desde la versión 3 y un recorrido E2E.

## Parte 15: Mis tareas

- [x] Reunir en una vista las tarjetas sin terminar de todos los tableros, agrupadas por fecha límite.
- [x] Abrir una tarea directamente en su tablero.

**Decisiones:** en un tablero sin compartir todas las tarjetas pendientes son del propietario, porque la interfaz no ofrece responsables; en uno compartido solo cuentan las asignadas. Los grupos (vencidas, hoy, próximas, sin fecha) se calculan en el navegador con la fecha local. La vista es de consulta: los cambios se hacen en el tablero.

**Pruebas:** orden, tareas terminadas, asignación y pérdida de acceso en la API; agrupación y apertura en la interfaz, y un recorrido E2E con dos tableros.

**Posibles ampliaciones, no implementadas:** archivos adjuntos y notificaciones.
