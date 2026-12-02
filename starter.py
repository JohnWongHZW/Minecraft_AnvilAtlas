"""Extract clean Minecraft UI icons, vanilla interaction audio (when available), and neutral assets."""
import io
import json
import re
import shutil
from pathlib import Path
from zipfile import ZipFile
from PIL import Image, ImageDraw

ICON_CANDIDATES = {
    "background": [
        "assets/minecraft/textures/gui/sprites/popup/background.png",
        "assets/minecraft/textures/gui/sprites/tooltip/background.png",
    ],
    "barrier": ["assets/minecraft/textures/item/barrier.png"],
    "book": ["assets/minecraft/textures/item/book.png"],
    "writable_book": ["assets/minecraft/textures/item/writable_book.png"],
    "button": ["assets/minecraft/textures/gui/sprites/widget/button.png"],
    "button_disabled": ["assets/minecraft/textures/gui/sprites/widget/button_disabled.png"],
    "button_highlighted": ["assets/minecraft/textures/gui/sprites/widget/button_highlighted.png"],
    "checkbox": ["assets/minecraft/textures/gui/sprites/widget/checkbox.png"],
    "checkbox_selected": ["assets/minecraft/textures/gui/sprites/widget/checkbox_selected.png"],
    "clock_00": ["assets/minecraft/textures/item/clock_00.png"],
    "comparator": ["assets/minecraft/textures/item/comparator.png"],
    "crosshair": ["assets/minecraft/textures/gui/sprites/hud/crosshair.png"],
    "dirt": ["assets/minecraft/textures/block/dirt.png"],
    "elytra": ["assets/minecraft/textures/item/elytra.png"],
    "experience_bar_background": ["assets/minecraft/textures/gui/sprites/hud/experience_bar_background.png"],
    "experience_bar_progress": ["assets/minecraft/textures/gui/sprites/hud/experience_bar_progress.png"],
    "filled_map": ["assets/minecraft/textures/item/filled_map.png"],
    "firework_rocket": ["assets/minecraft/textures/item/firework_rocket.png"],
    "hotbar": ["assets/minecraft/textures/gui/sprites/hud/hotbar.png"],
    "hotbar_selection": ["assets/minecraft/textures/gui/sprites/hud/hotbar_selection.png"],
    "oak_door": ["assets/minecraft/textures/item/oak_door.png"],
    "pink_background": ["assets/minecraft/textures/gui/sprites/boss_bar/pink_background.png"],
    "pink_progress": ["assets/minecraft/textures/gui/sprites/boss_bar/pink_progress.png"],
    "slider": ["assets/minecraft/textures/gui/sprites/widget/slider.png"],
    "slider_handle": ["assets/minecraft/textures/gui/sprites/widget/slider_handle.png"],
    "slot": ["assets/minecraft/textures/gui/sprites/container/slot.png"],
    "spyglass": ["assets/minecraft/textures/item/spyglass.png"],
}

FALLBACK_PREFIXES = (
    "assets/minecraft/textures/item/",
    "assets/minecraft/textures/gui/sprites/widget/",
    "assets/minecraft/textures/gui/sprites/hud/",
    "assets/minecraft/textures/gui/sprites/boss_bar/",
    "assets/minecraft/textures/gui/sprites/popup/",
    "assets/minecraft/textures/gui/sprites/container/",
    "assets/minecraft/textures/block/",
)

# Vanilla interaction sounds preserved automatically when local .minecraft/assets is available.
VANILLA_SOUNDS = {
    "click": ("minecraft/sounds/random/click.ogg",),
    "open1": ("minecraft/sounds/random/door_open.ogg", "minecraft/sounds/block/wooden_door/open1.ogg"),
    "close1": ("minecraft/sounds/random/door_close.ogg", "minecraft/sounds/block/wooden_door/close1.ogg"),
    "stone1": ("minecraft/sounds/step/stone1.ogg",),
    "stone2": ("minecraft/sounds/step/stone2.ogg",),
    "stone3": ("minecraft/sounds/step/stone3.ogg",),
    "grass1": ("minecraft/sounds/step/grass1.ogg",),
    "grass2": ("minecraft/sounds/step/grass2.ogg",),
    "grass3": ("minecraft/sounds/step/grass3.ogg",),
}


def _find_texture(names, name_set, icon):
    for exact in ICON_CANDIDATES.get(icon, ()):
        if exact in name_set:
            return exact
    suffix = "/" + icon + ".png"
    for prefix in FALLBACK_PREFIXES:
        for n in names:
            if n.startswith(prefix) and n.endswith(suffix):
                return n
    for n in names:
        if n.startswith("assets/minecraft/textures/") and n.endswith(suffix):
            return n
    return None


def _extract_vanilla_sounds(client, audio_dir):
    """If client JAR resides in a standard .minecraft/versions/<ver>/ folder, pull authentic MC UI/door/step sounds."""
    client_path = Path(client).resolve()
    assets_root = None
    for parent in client_path.parents:
        cand = parent / "assets"
        if (cand / "indexes").is_dir() and (cand / "objects").is_dir():
            assets_root = cand
            break
    if not assets_root:
        return

    # Find matching version json's assetIndex, or fall back to newest index JSON
    index_file = None
    ver_json = client_path.with_suffix(".json")
    if ver_json.is_file():
        try:
            meta = json.loads(ver_json.read_text(encoding="utf8"))
            idx_id = meta.get("assetIndex", {}).get("id") or meta.get("assets")
            if idx_id:
                cand = assets_root / "indexes" / f"{idx_id}.json"
                if cand.is_file():
                    index_file = cand
        except Exception:
            pass
    if not index_file:
        indexes = sorted((assets_root / "indexes").glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
        if indexes:
            index_file = indexes[0]
    if not index_file:
        return

    try:
        objects = json.loads(index_file.read_text(encoding="utf8")).get("objects", {})
    except Exception:
        return

    for slot, keys in VANILLA_SOUNDS.items():
        for obj_key in keys:
            entry = objects.get(obj_key)
            if not entry or "hash" not in entry:
                continue
            h = entry["hash"]
            src = assets_root / "objects" / h[:2] / h
            if src.is_file():
                shutil.copyfile(src, audio_dir / f"vanilla-{slot}.ogg")
                break


def _make_powder_outline(jar, name_set, dest):
    src_path = "assets/minecraft/textures/item/gunpowder.png"
    if src_path in name_set:
        src = Image.open(io.BytesIO(jar.read(src_path))).convert("RGBA")
        w, h = src.size
        out = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
        px = src.load()
        op = out.load()
        solid = lambda x, y: 0 <= x < w and 0 <= y < h and px[x, y][3] > 100
        for y in range(h + 2):
            for x in range(w + 2):
                i, j = x - 1, y - 1
                if solid(i, j):
                    continue
                if any(solid(i + dx, j + dy) for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1))):
                    op[x, y] = (255, 238, 154, 255)
        out.save(dest)
        return
    img = Image.new("RGBA", (18, 18), (0, 0, 0, 0))
    ImageDraw.Draw(img).ellipse((3, 3, 14, 14), outline=(255, 238, 154, 255), width=2)
    img.save(dest)


def _make_firework_sparks(dest):
    sheet = Image.new("RGBA", (64, 8), (0, 0, 0, 0))
    px = sheet.load()
    for frame in range(8):
        radius = 3.7 - frame * 0.34
        alpha = max(60, 255 - frame * 26)
        for y in range(8):
            for x in range(8):
                dist = abs(x - 3.5) + abs(y - 3.5)
                if dist <= radius:
                    warm = 255 if dist < 1.6 else 235
                    px[frame * 8 + x, y] = (255, warm, 210 if dist < 2.1 else 160, alpha)
    sheet.save(dest)


def _make_atlas_icon(dest):
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rectangle((4, 4, 27, 27), fill=(116, 83, 56, 255), outline=(24, 30, 22, 255), width=2)
    draw.rectangle((6, 6, 25, 13), fill=(115, 174, 72, 255))
    draw.rectangle((6, 12, 11, 16), fill=(115, 174, 72, 255))
    draw.rectangle((16, 12, 21, 15), fill=(115, 174, 72, 255))
    draw.rectangle((10, 18, 14, 22), fill=(138, 102, 70, 255))
    draw.rectangle((19, 20, 23, 24), fill=(96, 67, 45, 255))
    img.save(dest)


def prepare(dist, client):
    assets = dist / "assets"
    gui = dist / "gui"
    gui.mkdir(exist_ok=True)
    (assets / "minecraft").mkdir(parents=True, exist_ok=True)
    (assets / "audio").mkdir(parents=True, exist_ok=True)

    refs = set(
        re.findall(
            r"gui/([\w-]+)\.png",
            (dist / "index.html").read_text(encoding="utf8")
            + (dist / "style.css").read_text(encoding="utf8")
            + (dist / "app.js").read_text(encoding="utf8"),
        )
    )
    refs.update(("writable_book", "button", "button_disabled", "button_highlighted"))

    with ZipFile(client) as jar:
        names = sorted(jar.namelist())
        name_set = set(names)
        for icon in sorted(refs):
            hit = _find_texture(names, name_set, icon)
            if hit:
                (gui / (icon + ".png")).write_bytes(jar.read(hit))
            else:
                img = Image.new("RGB", (18, 18), "#425555")
                ImageDraw.Draw(img).rectangle((0, 0, 17, 17), outline="#a5b6a1")
                img.save(gui / (icon + ".png"))
        _make_powder_outline(jar, name_set, assets / "minecraft/powder-outline.png")

    _extract_vanilla_sounds(client, assets / "audio")
    _make_firework_sparks(assets / "minecraft/firework-sparks.png")
    for name in ("club", "pixel-logo"):
        _make_atlas_icon(assets / (name + ".png"))

    css = dist / "style.css"
    s = css.read_text(encoding="utf8")
    css.write_text(re.sub(r"@font-face\s*\{[^}]*\}", "", s), encoding="utf8")
