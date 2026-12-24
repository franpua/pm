# Base de datos

## Alcance

SQLite guarda los usuarios y sus tableros Kanban. El archivo local será `data/kanban.sqlite3`, dentro del volumen `./data:/app/data` ya definido en Docker Compose. La base se inicializará al arrancar el backend si todavía no existe; los arranques posteriores conservarán los datos y no volverán a sembrar un tablero existente.

El esquema estructural está en [esquema-base-datos.json](./esquema-base-datos.json). Está implementado en el paquete `backend/app/database/`, con pruebas en `backend/tests/test_database.py` y en las pruebas de la API.

## Tablas y relaciones

- `users`: identificador estable, nombre de usuario único hash de contraseña e `is_admin`. El usuario inicial tiene el id `demo-user` el nombre `usuario` y es administrador. La contraseña de demostración (`contraseña`) se verificará contra un hash; no se guardará en texto plano.
- `boards`: tableros con nombre; cada uno pertenece a un usuario, que puede tener varios.
- `board_members`: personas con acceso a un tablero además de su propietario, con clave primaria (`board_id`, `user_id`).
- `columns`: columnas ordenadas dentro de un tablero. Un tablero nuevo empieza con cinco; se pueden añadir, renombrar, ordenar y eliminar si están vacías, y siempre queda al menos una.
- `cards`: cada tarjeta pertenece a una columna y guarda su título, detalles, posición, prioridad (`low`, `medium` o `high`) y fecha límite opcional (`AAAA-MM-DD`) y responsable (`assignee_id`), que queda a nulo si se elimina su cuenta. La aplicación comprueba que el responsable tenga acceso al tablero.
- `card_labels`: etiquetas de cada tarjeta, con clave primaria (`card_id`, `label`).
- `comments`: comentarios de una tarjeta, con autor (`user_id`, nulo si se elimina su cuenta), texto y fecha UTC.
- `subtasks`: subtareas de una tarjeta, con título y `done` (0 o 1), en orden de creación.
- `activity`: historial del tablero. Cada fila guarda quién hizo el cambio (nulo si se elimina su cuenta), la frase que lo describe y la fecha UTC; no hace referencia a la tarjeta, que puede haberse eliminado.

Las claves foráneas usarán borrado en cascada para que eliminar una entidad padre no deje filas huérfanas. La aplicación activará `PRAGMA foreign_keys = ON` en cada conexión. Los ids de la cuenta y del tablero de demostración, así como los ids de las columnas y tarjetas iniciales, serán estables para que se correspondan con el modelo actual del frontend.

## Orden y operaciones

`position` es un entero no negativo, empezando en cero, único dentro de su columna. El orden de las columnas se guarda en `columns.position`; el de las tarjetas, en `cards.position`. Mover una tarjeta cambia su `column_id` y posición. La operación completa y la normalización de posiciones se harán dentro de una transacción para que un movimiento no deje un orden parcial.

La API reconstruirá el formato que ya consume el frontend: columnas ordenadas con sus `cardIds`, y tarjetas indexadas por id. SQLite es la fuente persistente; el backend siembra los datos iniciales en una base nueva y el frontend no tiene datos propios (la copia de `frontend/src/test/board.ts` solo se usa en pruebas).

## Migraciones

`PRAGMA user_version` guarda la versión del esquema. La versión 0 es la del MVP; al arrancar, `schema.py` la migra a la 1 en una sola transacción: añade `users.is_admin` (la cuenta de demostración pasa a ser administradora), `cards.priority` y `cards.due_date`, y reconstruye `boards` para quitar `UNIQUE(user_id)` y añadir `name`. Las claves foráneas se desactivan durante la reconstrucción, porque borrar la tabla antigua eliminaría en cascada columnas y tarjetas.

La versión 2 añade `cards.assignee_id` y la tabla `board_members`. La versión 3 solo añade tablas: `card_labels`, `comments` y `activity`. La versión 4 añade la tabla `subtasks`.

## Inicialización y pruebas

1. Abrir o crear `data/kanban.sqlite3` y activar las claves foráneas.
2. Crear las tablas propuestas si aún no existen.
3. Si no hay ningún usuario, crear la cuenta de demostración con un hash de la contraseña acordada, su tablero, las cinco columnas y las ocho tarjetas de ejemplo descritas en el JSON.
4. No sobrescribir datos existentes al reiniciar.
5. En pruebas, utilizar una base SQLite temporal para comprobar inicialización, restricciones, referencias, orden, movimientos transaccionales y conservación de datos entre reinicios.

## Aprobación

La Parte 6 aprobó cuatro tablas (`users`, `boards`, `columns`, `cards`) y el orden mediante `position`, con un tablero por usuario y columnas fijas. La Parte 11 retiró esas dos últimas restricciones.
