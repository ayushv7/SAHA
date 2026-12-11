"""Server settings, read from the environment and an optional .env file."""

from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

from saha_server.lan import lan_address

REPO_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    host: str = "0.0.0.0"  # noqa: S104 - the school server must be reachable on the LAN
    port: int = 8000
    # Address shown in join links. Auto-detected when unset; set it when running in Docker.
    lan_host: str | None = None
    data_dir: Path = Path("data")
    fixtures_dir: Path = REPO_ROOT / "fixtures"
    # Built web app to serve in school-server mode (docker compose). Unset in development.
    web_dist: Path | None = None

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
    def public_host(self) -> str:
        return self.lan_host or lan_address()

    @property
    def database_path(self) -> Path:
        return self.data_dir / "saha.sqlite3"

    @property
    def files_dir(self) -> Path:
        return self.data_dir / "files"
