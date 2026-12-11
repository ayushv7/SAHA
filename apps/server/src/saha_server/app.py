"""Application factory."""

import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse

from saha_server.api import router
from saha_server.config import Settings
from saha_server.db import Database
from saha_server.providers.diagram import create_diagram_extractor
from saha_server.providers.speech import SpeechProvider, create_speech_provider
from saha_server.providers.tutor import create_tutor_provider
from saha_server.quiz import QuizBank
from saha_server.repository import Repository
from saha_server.sessions import SessionHub

log = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    speech_factory: Callable[[], SpeechProvider] | None = None,
) -> FastAPI:
    settings = settings or Settings()
    db = Database(settings.database_path)
    repo = Repository(db)
    make_speech = speech_factory or (lambda: create_speech_provider(settings))
    hub = SessionHub(repo, make_speech)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        db.initialize()
        if ended := repo.end_orphaned_sessions():
            log.warning("Ended %d session(s) left live by a previous run", ended)
        yield
        await hub.shutdown()

    app = FastAPI(title="SAHA school server", lifespan=lifespan)
    app.state.settings = settings
    app.state.repo = repo
    app.state.hub = hub
    app.state.speech_factory = make_speech
    app.state.tutor = create_tutor_provider(settings)
    app.state.diagrams = create_diagram_extractor(settings)
    app.state.quizzes = QuizBank.from_dir(settings.fixtures_dir / settings.quiz_dir)
    app.include_router(router)
    if settings.web_dist is not None:
        _serve_web(app, settings.web_dist)
    return app


def _serve_web(app: FastAPI, dist: Path) -> None:
    """Serves the built PWA, falling back to index.html for client-side routes."""
    root = dist.resolve()
    index = root / "index.html"
    if not index.is_file():
        raise FileNotFoundError(f"WEB_DIST={dist} has no index.html; run npm run build first")

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str) -> FileResponse:
        if path.startswith(("api/", "files/", "ws/")):
            raise HTTPException(status.HTTP_404_NOT_FOUND)
        candidate = (root / path).resolve()
        if candidate.is_relative_to(root) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index)
