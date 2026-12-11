"""Entry point: `saha-server [--reload]`."""

import argparse

import uvicorn

from saha_server.config import Settings


def run() -> None:
    parser = argparse.ArgumentParser(description="Run the SAHA school server.")
    parser.add_argument("--reload", action="store_true", help="restart on code changes (dev)")
    args = parser.parse_args()
    settings = Settings()

    url = f"http://{settings.public_host}:{settings.port}"
    print(f"\n  SAHA school server listening on {settings.host}:{settings.port}")  # noqa: T201
    print(f"  Devices on the school network: {url}\n")  # noqa: T201

    uvicorn.run(
        "saha_server.app:create_app",
        factory=True,
        host=settings.host,
        port=settings.port,
        reload=args.reload,
    )
