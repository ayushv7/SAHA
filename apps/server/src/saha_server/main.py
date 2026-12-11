"""Entry points: `saha-server` (student, :8000) and `saha-teacher` (teacher, :8001)."""

import argparse

import uvicorn

from saha_server.config import Settings
from saha_server.db import Database
from saha_server.lan import lan_address
from saha_server.repository import Repository


def run() -> None:
    """Student server: open on the school network."""
    parser = argparse.ArgumentParser(description="Run the SAHA student server.")
    parser.add_argument("--reload", action="store_true", help="restart on code changes (dev)")
    args = parser.parse_args()
    settings = Settings()
    host = settings.lan_host or lan_address()
    print(f"\n  SAHA student server on {settings.host}:{settings.port}")  # noqa: T201
    print(f"  Students open: http://{host}:{settings.port}\n")  # noqa: T201
    uvicorn.run(
        "saha_server.app:create_student_app",
        factory=True,
        host=settings.host,
        port=settings.port,
        reload=args.reload,
    )


def run_teacher() -> None:
    """Teacher server, or `saha-teacher reset-pin` to clear the PIN (run on the server itself)."""
    parser = argparse.ArgumentParser(description="Run the SAHA teacher server.")
    parser.add_argument("command", nargs="?", choices=["serve", "reset-pin"], default="serve")
    parser.add_argument("--reload", action="store_true", help="restart on code changes (dev)")
    args = parser.parse_args()
    settings = Settings()
    if args.command == "reset-pin":
        db = Database(settings.database_path)
        db.initialize()
        Repository(db).reset_pin()
        print("Teacher PIN cleared and everyone logged out.")  # noqa: T201
        print("Open the teacher console to set a new PIN.")  # noqa: T201
        return
    host = settings.lan_host or lan_address()
    print(f"\n  SAHA teacher server on {settings.host}:{settings.teacher_port}")  # noqa: T201
    print(f"  Teacher console: http://{host}:{settings.teacher_port}\n")  # noqa: T201
    uvicorn.run(
        "saha_server.app:create_teacher_app",
        factory=True,
        host=settings.host,
        port=settings.teacher_port,
        reload=args.reload,
    )
