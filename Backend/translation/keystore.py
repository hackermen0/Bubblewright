"""Encrypts API keys with the protection built into Windows (DPAPI).

Only the same Windows account on the same computer can decrypt them, so a copy of the settings
file is worthless anywhere else. It can't stop a program that runs as the user.
Other systems have nothing like it without another package, so AVAILABLE is False there.
"""

from __future__ import annotations

import base64
import ctypes
import sys

AVAILABLE = sys.platform == "win32"
NEVER_ASK = 0x1  # CRYPTPROTECT_UI_FORBIDDEN: fail instead of opening a window


class _Blob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.c_void_p)]


def _convert(function: str, data: bytes) -> bytes:
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32")
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    buffer = ctypes.create_string_buffer(data, len(data))
    source, result = _Blob(len(data), ctypes.addressof(buffer)), _Blob()
    if not getattr(crypt32, function)(
        ctypes.byref(source), None, None, None, None, NEVER_ASK, ctypes.byref(result)
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        kernel32.LocalFree(result.data)


def encrypt(text: str) -> str:
    return base64.b64encode(_convert("CryptProtectData", text.encode())).decode()


def decrypt(text: str) -> str:
    """Raises OSError or ValueError if another account or computer encrypted it, or it is damaged."""
    if not AVAILABLE:
        raise OSError("This was encrypted on Windows.")
    return _convert("CryptUnprotectData", base64.b64decode(text, validate=True)).decode()
