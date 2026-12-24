import sqlite3

from app.security import hash_password

DEMO_USERNAME = "usuario"
DEMO_PASSWORD = "contraseña"  # noqa: S105 - credencial pública de demostración (AGENTS.md)
DEMO_USER_ID = "demo-user"
DEMO_BOARD_ID = "board-demo"
DEMO_BOARD_NAME = "Tablero Kanban"

INITIAL_COLUMNS = [
    ("col-backlog", "Pendiente"),
    ("col-discovery", "Análisis"),
    ("col-progress", "En curso"),
    ("col-review", "Revisión"),
    ("col-done", "Hecho"),
]

# (id, columna, título, descripción, posición); los ids son estables.
INITIAL_CARDS = [
    (
        "card-1",
        "col-backlog",
        "Definir los objetivos de la hoja de ruta",
        "Proponer los objetivos trimestrales con indicadores de impacto.",
        0,
    ),
    (
        "card-2",
        "col-backlog",
        "Recopilar opiniones de clientes",
        "Revisar las consultas de soporte, las notas de ventas y las bajas.",
        1,
    ),
    (
        "card-3",
        "col-discovery",
        "Crear un prototipo de analítica",
        "Diseñar la vista inicial del panel y sus datos principales.",
        0,
    ),
    (
        "card-4",
        "col-progress",
        "Unificar los nombres de estado",
        "Mantener etiquetas claras y coherentes en todo el tablero.",
        0,
    ),
    (
        "card-5",
        "col-progress",
        "Diseñar las tarjetas",
        "Mejorar la jerarquía y el espaciado para leer las tareas de un vistazo.",
        1,
    ),
    (
        "card-6",
        "col-review",
        "Revisar las interacciones",
        "Comprobar los estados al pasar el cursor, enfocar y cargar.",
        0,
    ),
    (
        "card-7",
        "col-done",
        "Publicar la página de marketing",
        "Texto aprobado y recursos gráficos listos para publicar.",
        0,
    ),
    (
        "card-8",
        "col-done",
        "Cerrar el ciclo de incorporación",
        "Documentar los cambios y compartirlos con el equipo.",
        1,
    ),
]


def seed_demo_data(connection: sqlite3.Connection) -> None:
    """Crea la cuenta de demostración, administradora, solo si no hay usuarios.

    Si un administrador la elimina, no debe reaparecer al reiniciar.
    """
    if connection.execute("SELECT 1 FROM users").fetchone() is not None:
        return

    connection.execute(
        "INSERT INTO users (id, username, password_hash, is_admin) VALUES (?, ?, ?, 1)",
        (DEMO_USER_ID, DEMO_USERNAME, hash_password(DEMO_PASSWORD)),
    )
    connection.execute(
        "INSERT INTO boards (id, user_id, name) VALUES (?, ?, ?)",
        (DEMO_BOARD_ID, DEMO_USER_ID, DEMO_BOARD_NAME),
    )
    connection.executemany(
        "INSERT INTO columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
        [
            (column_id, DEMO_BOARD_ID, title, position)
            for position, (column_id, title) in enumerate(INITIAL_COLUMNS)
        ],
    )
    connection.executemany(
        """
        INSERT INTO cards (id, column_id, title, details, position)
        VALUES (?, ?, ?, ?, ?)
        """,
        INITIAL_CARDS,
    )
