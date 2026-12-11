"""Runs live class sessions: speech -> captions on every connected device -> saved transcript."""

import asyncio
import contextlib
import logging
import time
import unicodedata
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import WebSocket

from saha_server.providers.speech import SpeechProvider
from saha_server.repository import Repository
from saha_server.schemas import TranscriptLine

log = logging.getLogger(__name__)


Role = Literal["teacher", "student"]

DEVICE_LABEL_MAX = 60


def clean_device_label(raw: str) -> str:
    """A short, printable description such as "Android phone · Chrome". Never a name."""
    # Control, format and separator characters become spaces; runs of space collapse to one.
    spaced = "".join(" " if unicodedata.category(ch)[0] in {"C", "Z"} else ch for ch in raw)
    return " ".join(spaced.split())[:DEVICE_LABEL_MAX] or "Unknown device"


@dataclass(frozen=True)
class Device:
    id: str
    label: str
    role: Role
    joined_at: str


@dataclass
class LiveSession:
    id: int
    started: float = field(default_factory=time.monotonic)
    subscribers: dict[WebSocket, Device] = field(default_factory=dict)
    task: asyncio.Task[None] | None = None


class SessionHub:
    def __init__(self, repo: Repository, speech_factory: Callable[[], SpeechProvider]) -> None:
        self.repo = repo
        self.speech_factory = speech_factory
        self.live: dict[int, LiveSession] = {}

    def start(self, session_id: int) -> None:
        session = LiveSession(id=session_id)
        self.live[session_id] = session
        session.task = asyncio.create_task(self._run(session), name=f"session-{session_id}")

    async def end(self, session_id: int) -> None:
        session = self.live.get(session_id)
        if session and session.task and not session.task.done():
            session.task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await session.task
        else:
            self.repo.end_session(session_id)

    async def shutdown(self) -> None:
        for session_id in list(self.live):
            await self.end(session_id)

    async def subscribe(
        self, session_id: int, websocket: WebSocket, role: Role = "student", device: str = ""
    ) -> bool:
        """Sends the saved lines, then registers for new ones. False if the session is over."""
        session = self.live.get(session_id)
        # Registering and reading the saved lines happen with no await in between, so every
        # final line is either in this hello or broadcast to us afterwards; never neither.
        if session is not None:
            session.subscribers[websocket] = Device(
                id=uuid.uuid4().hex[:8],
                label=clean_device_label(device),
                role=role,
                joined_at=datetime.now(UTC).isoformat(timespec="seconds"),
            )
        status = "live" if session is not None else "ended"
        await websocket.send_json(
            {
                "type": "hello",
                "session_id": session_id,
                "status": status,
                "lines": [line.model_dump() for line in self.repo.lines(session_id)],
            }
        )
        if session is not None:
            await self._broadcast_devices(session)
        return session is not None

    async def unsubscribe(self, session_id: int, websocket: WebSocket) -> None:
        session = self.live.get(session_id)
        if session and session.subscribers.pop(websocket, None) is not None:
            await self._broadcast_devices(session)

    async def _broadcast_devices(self, session: LiveSession) -> None:
        """Tells teacher screens which student devices are connected."""
        students = [
            {"id": d.id, "label": d.label, "joined_at": d.joined_at}
            for d in session.subscribers.values()
            if d.role == "student"
        ]
        teachers = [ws for ws, d in session.subscribers.items() if d.role == "teacher"]
        await self._send(session, teachers, {"type": "devices", "devices": students})

    async def _run(self, session: LiveSession) -> None:
        seq = 0
        try:
            async for event in self.speech_factory().stream():
                if not event.final:
                    await self._broadcast(session, {"type": "partial", "text": event.text})
                    continue
                seq += 1
                line = TranscriptLine(
                    seq=seq,
                    text=event.text,
                    offset_ms=round((time.monotonic() - session.started) * 1000),
                )
                self.repo.add_line(session.id, line)
                await self._broadcast(session, {"type": "final", "line": line.model_dump()})
        except asyncio.CancelledError:
            log.info("Session %s ended by the teacher", session.id)
            raise
        except Exception:
            log.exception("Speech provider failed in session %s", session.id)
        finally:
            self.repo.end_session(session.id)
            self.live.pop(session.id, None)
            await self._broadcast(session, {"type": "end"})
            for websocket in list(session.subscribers):
                with contextlib.suppress(Exception):
                    await websocket.close()

    async def _broadcast(self, session: LiveSession, message: dict[str, Any]) -> None:
        await self._send(session, list(session.subscribers), message)

    async def _send(
        self, session: LiveSession, sockets: list[WebSocket], message: dict[str, Any]
    ) -> None:
        for websocket in sockets:
            try:
                await websocket.send_json(message)
            except Exception:  # noqa: BLE001 - a dropped device must not stop the class
                session.subscribers.pop(websocket, None)
