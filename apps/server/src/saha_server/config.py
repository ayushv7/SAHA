"""Server settings, read from the environment and an optional .env file."""

from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    host: str = "0.0.0.0"  # noqa: S104 - the school server must be reachable on the LAN
    # Student server (open on the LAN) and teacher server (SPEC "Servers").
    port: int = 8000
    teacher_port: int = 8001
    # Port in student join links, if students reach the app elsewhere (the Vite dev server).
    student_public_port: int | None = None
    # Address shown in join links. Auto-detected when unset; set it when running in Docker.
    lan_host: str | None = None
    data_dir: Path = Path("data")
    fixtures_dir: Path = REPO_ROOT / "fixtures"
    # Built web app to serve in school-server mode (docker compose). Unset in development.
    web_dist: Path | None = None
    teacher_web_dist: Path | None = None
    # Mark the teacher cookie Secure when the teacher server sits behind HTTPS.
    secure_cookie: bool = False
    # How often the student server checks the database for classes started or ended.
    watch_interval_s: float = 0.5

    speech: Literal["scripted"] = "scripted"
    lecture_script: str = "lecture/electric-circuits.json"
    # Seconds the scripted lecture spends on each line.
    lecture_pace_seconds: float = 4.0

    tutor: Literal["cached"] = "cached"
    tutor_dir: str = "tutor"
    quiz_dir: str = "quiz"

    diagram: Literal["preverified"] = "preverified"
    diagram_dir: str = "diagrams"

    max_upload_bytes: int = 20 * 1024 * 1024

    @property
    def database_path(self) -> Path:
        return self.data_dir / "saha.sqlite3"

    @property
    def files_dir(self) -> Path:
        return self.data_dir / "files"
