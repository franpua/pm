# Base de datos

## Alcance

Se propone SQLite para guardar usuarios y sus tableros Kanban. El archivo local será `data/kanban.sqlite3`, dentro del volumen `./data:/app/data` ya definido en Docker Compose. La base se inicializará al arrancar el backend si todavía no existe; los arranques posteriores conservarán los datos y no volverán a sembrar un tablero existente.

El esquema estructural está en [esquema-base-datos.json](./esquema-base-datos.json). El usuario aprobó esta propuesta y está implementada en el paquete `backend/app/database/`, con pruebas en `backend/tests/test_database.py` y en las pruebas de la API. El documento conserva la redacción de la propuesta original.

## Tablas y relaciones

- `users`: identificador estable, nombre de usuario único y hash de contraseña. El usuario inicial tiene el id `demo-user` y el nombre `usuario`. La contraseña de demostración (`contraseña`) se verificará contra un hash; no se guardará en texto plano.
- `boards`: un tablero pertenece a un usuario. `UNIQUE(user_id)` limita a un tablero por usuario, sin impedir que haya usuarios adicionales.
- `columns`: columnas ordenadas dentro de un tablero. El MVP inicializa las cinco columnas de ejemplo; se podrán renombrar, pero no añadir ni quitar en esta versión.
- `cards`: cada tarjeta pertenece a una columna y guarda su título, detalles y posición.

Las claves foráneas usarán borrado en cascada para que eliminar una entidad padre no deje filas huérfanas. La aplicación activará `PRAGMA foreign_keys = ON` en cada conexión. Los ids de la cuenta y del tablero de demostración, así como los ids de las columnas y tarjetas iniciales, serán estables para que se correspondan con el modelo actual del frontend.

## Orden y operaciones

`position` es un entero no negativo, empezando en cero, único dentro de su columna. El orden de las columnas se guarda en `columns.position`; el de las tarjetas, en `cards.position`. Mover una tarjeta cambia su `column_id` y posición. La operación completa y la normalización de posiciones se harán dentro de una transacción para que un movimiento no deje un orden parcial.

La API reconstruirá el formato que ya consume el frontend: columnas ordenadas con sus `cardIds`, y tarjetas indexadas por id. SQLite es la fuente persistente; el backend siembra los datos iniciales en una base nueva y el frontend no tiene datos propios (la copia de `frontend/src/test/board.ts` solo se usa en pruebas).

## Inicialización y pruebas previstas

1. Abrir o crear `data/kanban.sqlite3` y activar las claves foráneas.
2. Crear las tablas propuestas si aún no existen.
3. Si no está la cuenta de demostración, crearla con un hash de la contraseña acordada, su tablero, las cinco columnas y las ocho tarjetas de ejemplo descritas en el JSON.
4. No sobrescribir datos existentes al reiniciar.
5. En pruebas, utilizar una base SQLite temporal para comprobar inicialización, restricciones, referencias, orden, movimientos transaccionales y conservación de datos entre reinicios.

## Aprobación

Modelo aprobado para la Parte 6: cuatro tablas (`users`, `boards`, `columns`, `cards`), un tablero por usuario, cinco columnas iniciales fijas y orden mediante `position`.
