"""Default audio pack and pixel skins shared by studio previews and static exports.

Customizable slots are intentionally scoped to: background music, world boundary alert,
race SFX, and checkpoint/finish skins. Core Minecraft interaction SFX (button click,
doors, footsteps) are preserved automatically from the user's local Minecraft assets
or the bundled default Minecraft SFX files.
"""
import json
import shutil
from pathlib import Path

from flask import Blueprint, abort, jsonify, send_file
from PIL import Image
from i18n import tr

blueprint = Blueprint("world_media", __name__)
ROOT = Path(__file__).resolve().parent
DEFAULTS_AUDIO = ROOT / "defaults" / "audio"
DEFAULTS_SKINS = ROOT / "defaults" / "skins"

MUSIC = (
    "sweden",
    "dry_hands",
    "wet_hands",
    "living_mice",
    "haggstrom",
    "subwoofer_lullaby",
)
LEGACY_MUSIC = {"meadow", "lantern"}
CUSTOM_EFFECTS = ("boundary", "pickup", "checkpoint", "boost", "emptyBoost", "miss", "crash")
VANILLA_EFFECTS = ("click", "open1", "close1", "stone1", "stone2", "stone3", "grass1", "grass2", "grass3")
EFFECTS = CUSTOM_EFFECTS + VANILLA_EFFECTS
SKINS = ("checkpointSkin", "finishSkin")
AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".ogg"}

DEFAULT_FILES = {
    "sweden": DEFAULTS_AUDIO / "sweden.mp3",
    "dry_hands": DEFAULTS_AUDIO / "dry_hands.mp3",
    "wet_hands": DEFAULTS_AUDIO / "wet_hands.mp3",
    "living_mice": DEFAULTS_AUDIO / "living_mice.mp3",
    "haggstrom": DEFAULTS_AUDIO / "haggstrom.mp3",
    "subwoofer_lullaby": DEFAULTS_AUDIO / "subwoofer_lullaby.mp3",
    "boundary": DEFAULTS_AUDIO / "paimon-boundary.wav",
    "pickup": DEFAULTS_AUDIO / "orb.ogg",
    "checkpoint": DEFAULTS_AUDIO / "levelup.ogg",
    "boost": DEFAULTS_AUDIO / "launch.wav",
    "emptyBoost": DEFAULTS_AUDIO / "pig.ogg",
    "miss": DEFAULTS_AUDIO / "missed-ring.mp3",
    "crash": DEFAULTS_AUDIO / "collision.mp3",
    "click": DEFAULTS_AUDIO / "click.wav",
    "open1": DEFAULTS_AUDIO / "open1.wav",
    "close1": DEFAULTS_AUDIO / "close1.wav",
    "stone1": DEFAULTS_AUDIO / "stone1.wav",
    "stone2": DEFAULTS_AUDIO / "stone2.wav",
    "stone3": DEFAULTS_AUDIO / "stone3.wav",
    "grass1": DEFAULTS_AUDIO / "grass1.wav",
    "grass2": DEFAULTS_AUDIO / "grass2.wav",
    "grass3": DEFAULTS_AUDIO / "grass3.wav",
    "checkpointSkin": DEFAULTS_SKINS / "axolotl.png",
    "finishSkin": DEFAULTS_SKINS / "axolotl.png",
}

MIME_BY_EXT = {
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".png": "image/png",
}

CATALOG = {
    "music": [
        {"key": "sweden", "name": "C418 - Sweden（默认）", "hint": "Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播"},
        {"key": "dry_hands", "name": "C418 - Dry Hands（默认）", "hint": "Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播"},
        {"key": "wet_hands", "name": "C418 - Wet Hands（默认）", "hint": "Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播"},
        {"key": "living_mice", "name": "C418 - Living Mice（默认）", "hint": "Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播"},
        {"key": "haggstrom", "name": "C418 - Haggstrom（默认）", "hint": "Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播"},
        {"key": "subwoofer_lullaby", "name": "C418 - Subwoofer Lullaby（默认）", "hint": "Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播"},
    ],
    "boundary": [
        {"key": "boundary", "name": "世界边界提示音", "hint": "靠近裁剪出的世界边界、屏幕泛红并弹出「前面的区域，以后再来探索吧」时播放"},
    ],
    "raceEffects": [
        {"key": "pickup", "name": "收集火药", "hint": "竞速模式拾取空中火药并增加积分时播放"},
        {"key": "checkpoint", "name": "通过检查点 / 完赛", "hint": "竞速模式依次穿过检查点或冲过终点线时播放"},
        {"key": "boost", "name": "烟花加速", "hint": "集齐 3 份火药后按 Shift 燃放烟花加速时播放"},
        {"key": "emptyBoost", "name": "加速能量不足", "hint": "尚未集齐 3 份火药却按下 Shift 尝试加速时播放"},
        {"key": "miss", "name": "错过检查点", "hint": "偏离或飞过当前目标检查点触发警告时播放"},
        {"key": "crash", "name": "撞击地形", "hint": "竞速模式撞到地面或建筑、退回上一检查点时播放"},
    ],
    "skins": [
        {"key": "checkpointSkin", "name": "检查点贴图", "hint": "竞速检查点环绕模型的贴图（64×64 或整数倍正方形 PNG；火药与金色描边保持固定）"},
        {"key": "finishSkin", "name": "终点标志贴图", "hint": "竞速终点巨型头顶标志的贴图（64×64 或整数倍正方形 PNG）"},
    ],
}


def preset_path(key):
    path = DEFAULT_FILES.get(key)
    if not path or not path.is_file():
        raise FileNotFoundError(f"缺少默认素材文件：{key}")
    return path


@blueprint.get("/media/catalog")
def catalog():
    return jsonify(CATALOG)


@blueprint.get("/media/preset/<key>")
def preview(key):
    if key not in DEFAULT_FILES:
        abort(404)
    path = preset_path(key)
    mime = MIME_BY_EXT.get(path.suffix.lower(), "application/octet-stream")
    return send_file(path, mimetype=mime, max_age=86400)


def read_media(request, tempdir, lang="zh"):
    spec = json.loads(request.form.get("mediaSpec") or "{}")
    if not isinstance(spec, dict):
        raise ValueError(tr(lang, "素材配置格式错误", "Invalid media configuration format."))
    raw_music = spec.get("music", list(MUSIC))
    slots = spec.get("slots", {})
    if not isinstance(raw_music, list) or not isinstance(slots, dict):
        raise ValueError(tr(lang, "素材配置格式错误", "Invalid media configuration format."))

    # Backwards-compat: older project files saved with legacy synth keys migrate to default pack.
    if raw_music and all(isinstance(v, str) and v in LEGACY_MUSIC for v in raw_music):
        raw_music = list(MUSIC)

    def select(value, key, choices):
        if value is None or value in choices:
            return value
        if not isinstance(value, dict) or not value.get("file"):
            raise ValueError(tr(lang, "未知素材：", "Unknown media item: ") + key)
        f = request.files.get("media_" + key)
        if not f or not f.filename:
            raise ValueError(tr(lang, "请重新选择本地素材：", "Please re-select local file: ") + str(value["file"]))
        ext = Path(f.filename).suffix.lower()
        if ext not in ({".png"} if key in SKINS else AUDIO_EXTS):
            raise ValueError(tr(lang, "不支持的素材格式：", "Unsupported media format: ") + ext)
        dest = Path(tempdir) / ("world-media-" + key + ext)
        if key in SKINS:
            with Image.open(f.stream) as img:
                if img.format != "PNG" or img.width != img.height or img.width % 64 or img.width > 2048:
                    raise ValueError(tr(lang, "贴图请使用 64×64 或其整数倍的正方形 PNG", "Skin must be a square PNG with size a multiple of 64×64 (up to 2048×2048)."))
                img.convert("RGBA").save(dest)
        else:
            f.save(dest)
        return dest

    music_items = []
    for i, v in enumerate(raw_music):
        if isinstance(v, str) and v in LEGACY_MUSIC:
            continue
        music_items.append(select(v, "music" + str(i), MUSIC))

    return {
        "music": music_items,
        "slots": {k: select(slots.get(k, k), k, (k,)) for k in CUSTOM_EFFECTS + SKINS},
    }


def apply_media(dist, selection=None):
    selection = selection or {}
    dest = Path(dist) / "assets"
    for folder in ("audio", "minecraft"):
        (dest / folder).mkdir(parents=True, exist_ok=True)
        for old in (dest / folder).glob("studio-*"):
            old.unlink(missing_ok=True)

    def write(value, key, skin=False):
        if value is None:
            return None
        src = value if isinstance(value, Path) else preset_path(value)
        filename = "studio-" + key + src.suffix.lower()
        target = dest / ("minecraft" if skin else "audio") / filename
        shutil.copyfile(src, target)
        return filename

    tracks = [write(v, "music-" + str(i)) for i, v in enumerate(selection.get("music", MUSIC)) if v is not None]
    slots = selection.get("slots", {})
    effects = {k: write(slots.get(k, k), k) for k in CUSTOM_EFFECTS}

    # Preserve authentic vanilla MC interaction sounds extracted by starter.py; fall back to bundled MC WAVs.
    for k in VANILLA_EFFECTS:
        vanilla_ogg = dest / "audio" / f"vanilla-{k}.ogg"
        if vanilla_ogg.is_file():
            effects[k] = vanilla_ogg.name
        else:
            effects[k] = write(k, k)

    skins = {k: write(slots.get(k, k), k, True) for k in SKINS}
    source = (
        "export const playlist=" + json.dumps(tracks) + ";\n"
        + "export const effectNames=" + json.dumps(effects) + ";\n"
        + "export const skins=" + json.dumps(skins) + ";\n"
    )
    (Path(dist) / "media-config.js").write_text(source, encoding="utf8")
