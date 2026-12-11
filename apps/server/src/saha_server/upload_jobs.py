"""In-memory progress tracking for asynchronous chapter PDF/OCR uploads."""

from __future__ import annotations

import threading
import uuid
from collections import OrderedDict

from saha_server.schemas import ChapterDetail, UploadJobStatus

_MAX_JOBS = 64


class UploadJobStore:
    """Thread-safe ring buffer of recent chapter extraction jobs."""

    def __init__(self, max_jobs: int = _MAX_JOBS) -> None:
        self._max_jobs = max_jobs
        self._lock = threading.Lock()
        self._jobs: OrderedDict[str, UploadJobStatus] = OrderedDict()

    def create(
        self, total_pages: int = 0, message: str = "Queued for processing."
    ) -> UploadJobStatus:
        job_id = uuid.uuid4().hex
        job = UploadJobStatus(
            job_id=job_id,
            status="queued",
            stage="queued",
            current_page=0,
            total_pages=total_pages,
            ocr_pages=0,
            message=message,
        )
        with self._lock:
            self._jobs[job_id] = job
            while len(self._jobs) > self._max_jobs:
                self._jobs.popitem(last=False)
        return job

    def update(
        self,
        job_id: str,
        *,
        status: str | None = None,
        stage: str | None = None,
        current_page: int | None = None,
        total_pages: int | None = None,
        ocr_pages: int | None = None,
        message: str | None = None,
        chapter_id: int | None = None,
        chapter: ChapterDetail | None = None,
        error: str | None = None,
    ) -> UploadJobStatus | None:
        with self._lock:
            current = self._jobs.get(job_id)
            if current is None:
                return None
            updates: dict[str, object] = {}
            if status is not None:
                updates["status"] = status
            if stage is not None:
                updates["stage"] = stage
            if current_page is not None:
                updates["current_page"] = current_page
            if total_pages is not None:
                updates["total_pages"] = total_pages
            if ocr_pages is not None:
                updates["ocr_pages"] = ocr_pages
            if message is not None:
                updates["message"] = message
            if chapter_id is not None:
                updates["chapter_id"] = chapter_id
            if chapter is not None:
                updates["chapter"] = chapter
            if error is not None:
                updates["error"] = error
            updated = current.model_copy(update=updates)
            self._jobs[job_id] = updated
            return updated

    def get(self, job_id: str) -> UploadJobStatus | None:
        with self._lock:
            return self._jobs.get(job_id)
