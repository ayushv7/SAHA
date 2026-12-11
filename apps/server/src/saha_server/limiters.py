"""Bounded concurrency and rate limiters shared across SAHA model/API endpoints."""

from __future__ import annotations

import asyncio
import time
from collections import deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager


class BoundedSlotLimiter:
    """Bounds concurrent executions and waiting queue depth for heavy local models."""

    def __init__(
        self,
        max_concurrent: int,
        max_queue: int,
        error_factory: Callable[[], Exception],
    ) -> None:
        self._semaphore = asyncio.Semaphore(max(1, max_concurrent))
        self._capacity = max(1, max_concurrent) + max(0, max_queue)
        self._active = 0
        self._error_factory = error_factory

    @asynccontextmanager
    async def slot(self) -> AsyncIterator[None]:
        if self._active >= self._capacity:
            raise self._error_factory()
        self._active += 1
        try:
            async with self._semaphore:
                yield
        finally:
            self._active -= 1


class SlidingWindowLimiter:
    """Bounded per-client rate limiter for API routes."""

    def __init__(
        self,
        *,
        max_requests: int = 30,
        window_seconds: float = 60.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_requests = max(1, max_requests)
        self.window_seconds = max(1.0, window_seconds)
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}

    def check(self, key: str) -> tuple[bool, int]:
        now = self._clock()
        cutoff = now - self.window_seconds
        bucket = self._hits.setdefault(key, deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            retry = max(1, int(bucket[0] + self.window_seconds - now + 0.999))
            return (False, retry)
        bucket.append(now)
        if len(self._hits) > 1024:
            stale = [k for k, v in self._hits.items() if not v or v[-1] <= cutoff]
            for k in stale:
                self._hits.pop(k, None)
        return (True, 0)
