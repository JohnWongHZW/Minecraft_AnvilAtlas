"""Lightweight EN/ZH localization helpers with OS & browser language auto-detection."""
import locale
import os


def _normalize_lang(code):
    if not code:
        return None
    low = str(code).strip().lower()
    if low.startswith("zh"):
        return "zh"
    if low.startswith("en"):
        return "en"
    return None


def detect_os_lang():
    """Detect system default language ('zh' for Chinese locales, otherwise 'en')."""
    for env_key in ("ANVIL_ATLAS_LANG", "LC_ALL", "LC_MESSAGES", "LANG"):
        val = os.environ.get(env_key)
        if val:
            norm = _normalize_lang(val)
            if norm:
                return norm
    try:
        if os.name == "nt":
            import ctypes
            lcid = ctypes.windll.kernel32.GetUserDefaultUILanguage()
            # Primary language ID 0x04 is Chinese (Simplified/Traditional)
            return "zh" if (lcid & 0x3FF) == 0x04 else "en"
    except Exception:
        pass
    try:
        loc = locale.getlocale()[0] or ""
        if "chinese" in loc.lower() or loc.lower().startswith("zh"):
            return "zh"
    except Exception:
        pass
    return "en"


def request_lang(req=None):
    """Resolve active UI language for a Flask request: explicit form/query -> Accept-Language -> OS."""
    if req is not None:
        explicit = _normalize_lang(req.form.get("lang") or req.args.get("lang"))
        if explicit:
            return explicit
        accept = req.headers.get("Accept-Language", "")
        for part in accept.split(","):
            code = part.split(";")[0].strip().lower()
            if not code:
                continue
            if code.startswith("zh"):
                return "zh"
            if code.startswith("en"):
                return "en"
    return detect_os_lang()


def tr(lang, zh, en):
    return zh if lang == "zh" else en
