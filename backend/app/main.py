from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Project Manager API")
STATIC_DIR = Path(__file__).parent.parent / "static"
static_files = StaticFiles(directory=STATIC_DIR, html=True, check_dir=False)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


app.mount("/", static_files, name="frontend")
