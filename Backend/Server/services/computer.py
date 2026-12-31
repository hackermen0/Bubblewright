"""How much memory this computer has, to tell the user which models fit."""

import ctypes
import re
import subprocess
import sys


def memory() -> dict | None:
    """In bytes: all of it, and what is free now. None if the system doesn't say."""
    try:
        read = {"win32": _windows, "darwin": _mac}.get(sys.platform, _linux)
        total, free = read()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        return None
    return {"total": total, "free": free}


def _windows() -> tuple[int, int]:
    class Status(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
            (name, ctypes.c_ulonglong)
            for name in ("total", "free", "page_total", "page_free", "own", "own_free", "extended")
        ]

    status = Status(length=ctypes.sizeof(Status))
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise OSError("Windows did not say how much memory there is")
    return status.total, status.free


def _linux() -> tuple[int, int]:
    with open("/proc/meminfo", encoding="ascii") as file:
        sizes = {name: int(size) * 1024 for name, size in re.findall(r"(\w+):\s+(\d+) kB", file.read())}
    return sizes["MemTotal"], sizes["MemAvailable"]


def _mac() -> tuple[int, int]:
    def ask(*command: str) -> str:
        return subprocess.run(command, capture_output=True, text=True, check=True, timeout=5).stdout

    pages = dict(re.findall(r"Pages (free|inactive|speculative):\s+(\d+)", ask("vm_stat")))
    size = int(ask("sysctl", "-n", "hw.pagesize"))
    return int(ask("sysctl", "-n", "hw.memsize")), sum(map(int, pages.values())) * size
