"""Application factories: the student server and the teacher server (SPEC "Servers").

Both open the same SQLite database (WAL mode). Teacher routes exist only on the teacher server.
"""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.responses import FileResponse

from saha_server.auth import LoginLimiter, require_teacher
from saha_server.config import Settings
from saha_server.db import Database
from saha_server.providers.diagram import create_diagram_extractor
from saha_server.providers.speech import SpeechProvider, create_speech_provider
from saha_server.providers.tutor import create_tutor_provider
from saha_server.quiz import QuizBank
from saha_server.repository import Repository
from saha_server.routes import read, student, teacher
from saha_server.sessions import SessionHub, SessionWatcher

log = logging.getLogger(__name__)


def _shared_state(app: FastAPI, settings: Settings, repo: Repository) -> None:
    app.state.settings = settings
    app.state.repo = repo
    app.state.tutor = create_tutor_provider(settings)
    app.state.diagrams = create_diagram_extractor(settings)
    app.state.quizzes = QuizBank.from_dir(settings.fixtures_dir / settings.quiz_dir)


def create_student_app(
    settings: Settings | None = None,
    speech_factory: Callable[[], SpeechProvider] | None = None,
) -> FastAPI:
    """Student server (:8000, open on the LAN): the student app, reads, joining and quiz sync."""
    settings = settings or Settings()
    db = Database(settings.database_path)
    repo = Repository(db)
    make_speech = speech_factory or (lambda: create_speech_provider(settings))
    hub = SessionHub(repo, make_speech)
    watcher = SessionWatcher(hub, settings.watch_interval_s)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        db.initialize()
        # Classes left live by a previous run of this server have no caption runner any more.
        if ended := repo.end_orphaned_sessions():
            log.warning("Ended %d class(es) left live by a previous run", ended)
        watching = asyncio.create_task(watcher.run(), name="session-watcher")
        yield
        watching.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await watching
        await hub.shutdown()

    app = FastAPI(title="SAHA student server", lifespan=lifespan)
    _shared_state(app, settings, repo)
    app.state.hub = hub
    app.state.speech_factory = make_speech
    app.include_router(read.router)
    app.include_router(student.router)
    if settings.web_dist is not None:
        _serve_web(app, settings.web_dist)
    return app


def create_teacher_app(settings: Settings | None = None) -> FastAPI:
    """Teacher server (:8001): the teacher console and every write, behind the teacher PIN."""
    settings = settings or Settings()
    db = Database(settings.database_path)
    repo = Repository(db)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        db.initialize()
        yield

    app = FastAPI(title="SAHA teacher server", lifespan=lifespan)
    _shared_state(app, settings, repo)
    app.state.limiter = LoginLimiter()
    app.include_router(teacher.public)
    app.include_router(teacher.router)
    app.include_router(read.router, dependencies=[Depends(require_teacher)])
    if settings.teacher_web_dist is not None:
        _serve_web(app, settings.teacher_web_dist)
    return app


def _serve_web(app: FastAPI, dist: Path) -> None:
    """Serves a built app, falling back to index.html for client-side routes."""
    root = dist.resolve()
    index = root / "index.html"
    if not index.is_file():
        raise FileNotFoundError(f"{dist} has no index.html; run npm run build first")

    # Unknown API paths are "not found" for every method (the page route below only does GET).
    @app.api_route(
        "/api/{rest:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        include_in_schema=False,
    )
    def unknown_api(rest: str) -> None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No API route /api/{rest}")

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str) -> FileResponse:
        if path.startswith(("api/", "files/", "ws/")):
            raise HTTPException(status.HTTP_404_NOT_FOUND)
        candidate = (root / path).resolve()
        if candidate.is_relative_to(root) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index)
