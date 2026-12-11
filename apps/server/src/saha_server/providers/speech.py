"""SpeechProvider: turns the teacher's voice into caption text.

Implementations:
- ScriptedLecture (default, simulated): plays a fixed lecture script at a natural pace.
- BrowserWebSpeech and Whisper: planned; see the README roadmap.
"""

import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from saha_server.config import Settings

PARTIAL_EVERY_WORDS = 3


@dataclass(frozen=True)
class SpeechEvent:
    text: str
    final: bool


class SpeechProvider(Protocol):
    name: str
    simulated: bool

    def stream(self) -> AsyncIterator[SpeechEvent]:
        """Yields growing partial text for the current line, then the final line."""
        ...


class ScriptedLecture:
    name = "Scripted lecture"
    simulated = True

    def __init__(self, lines: list[str], pace_seconds: float) -> None:
        self.lines = lines
        self.pace_seconds = pace_seconds

    @classmethod
    def from_file(cls, path: Path, pace_seconds: float) -> "ScriptedLecture":
        script = json.loads(path.read_text(encoding="utf-8"))
        lines = [str(line) for line in script["lines"]]
        if not lines:
            raise ValueError(f"Lecture script {path} has no lines")
        return cls(lines, pace_seconds)

    async def stream(self) -> AsyncIterator[SpeechEvent]:
        for line in self.lines:
            words = line.split()
            steps = range(PARTIAL_EVERY_WORDS, len(words), PARTIAL_EVERY_WORDS)
            delay = self.pace_seconds / (len(steps) + 1)
            for end in steps:
                await asyncio.sleep(delay)
                yield SpeechEvent(text=" ".join(words[:end]), final=False)
            await asyncio.sleep(delay)
            yield SpeechEvent(text=line, final=True)


def create_speech_provider(settings: Settings) -> SpeechProvider:
    match settings.speech:
        case "scripted":
            return ScriptedLecture.from_file(
                settings.fixtures_dir / settings.lecture_script, settings.lecture_pace_seconds
            )
