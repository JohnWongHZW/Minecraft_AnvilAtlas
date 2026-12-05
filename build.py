"""Convert the cropped world once; editing landmarks, courses and media reuses generated meshes."""
import gzip
import html
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from i18n import tr
from starter import prepare

ROOT = Path(__file__).resolve().parent


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf8")


def bounds(config, lang="zh"):
    poly = config.get("polygon", [])
    if len(poly) < 3 or not all(len(p) == 2 and all(type(i) == int for i in p) for p in poly):
        raise ValueError(tr(lang, "请先在俯视图上圈出闭合区域", "Please draw a closed crop boundary on the atlas first."))
    if abs(sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(poly, poly[1:] + poly[:1]))) < 8:
        raise ValueError(tr(lang, "选区过小，请重新圈选", "Selected area is too small. Please draw a larger boundary."))
    low, high = config.get("height", [-64, 188])
    if not all(type(i) == int for i in (low, high)) or low < -64 or high > 320 or not 4 <= high - low <= 252 or (high - low) % 4:
        raise ValueError(
            tr(
                lang,
                "高度范围须在 -64 到 320 内，跨度为 4 的倍数，最大 252 格",
                "Height range must be within [-64, 320], with a span divisible by 4 and at most 252 blocks.",
            )
        )
    return {"polygon": poly, "height": [low, high]}


def _crop_overhead_image(wdir, w, polygon):
    """Apply polygon transparency mask and crop tightly to the selected region with small padding."""
    width = w["maxX"] - w["minX"]
    depth = w["maxZ"] - w["minZ"]
    mask = Image.new("L", (width, depth), 0)
    ImageDraw.Draw(mask).polygon([(x - w["minX"], z - w["minZ"]) for x, z in polygon], fill=255)

    img = Image.open(wdir / "overhead.webp").convert("RGBA")
    img.putalpha(mask.resize(img.size, Image.Resampling.NEAREST))

    # Tight bounding box around the selected polygon in world coordinates (with 4% breathing room)
    pxs = [x for x, _ in polygon]
    pzs = [z for _, z in polygon]
    pad_x = max(8, round((max(pxs) - min(pxs)) * 0.04))
    pad_z = max(8, round((max(pzs) - min(pzs)) * 0.04))
    c_min_x = max(w["minX"], min(pxs) - pad_x)
    c_max_x = min(w["maxX"], max(pxs) + pad_x)
    c_min_z = max(w["minZ"], min(pzs) - pad_z)
    c_max_z = min(w["maxZ"], max(pzs) + pad_z)

    sx = img.width / width
    sz = img.height / depth
    left = max(0, int(math.floor((c_min_x - w["minX"]) * sx)))
    top = max(0, int(math.floor((c_min_z - w["minZ"]) * sz)))
    right = min(img.width, max(left + 1, int(math.ceil((c_max_x - w["minX"]) * sx))))
    bottom = min(img.height, max(top + 1, int(math.ceil((c_max_z - w["minZ"]) * sz))))

    cropped = img.crop((left, top, right, bottom))
    # Upscale small crops cleanly so the in-game map stays crisp
    max_side = max(cropped.width, cropped.height)
    if max_side < 512:
        scale = min(4, math.ceil(512 / max(1, max_side)))
        cropped = cropped.resize((cropped.width * scale, cropped.height * scale), Image.Resampling.NEAREST)
    cropped.save(wdir / "overhead.webp", lossless=True)

    # Exact world bounds corresponding to the saved pixels
    real_min_x = w["minX"] + left / sx
    real_max_x = w["minX"] + right / sx
    real_min_z = w["minZ"] + top / sz
    real_max_z = w["minZ"] + bottom / sz
    map_info = dict(
        image="assets/world/overhead.webp",
        width=real_max_x - real_min_x,
        height=real_max_z - real_min_z,
        minX=real_min_x,
        maxX=real_max_x,
        minZ=real_min_z,
        maxZ=real_max_z,
    )
    return mask, map_info


def convert(world, client, site, config, log, lang="zh"):
    crop = bounds(config, lang=lang)
    with tempfile.TemporaryDirectory(dir=site.parent) as folder:
        job = Path(folder)
        dist = job / "dist"
        shutil.copytree(ROOT / "template", dist)
        prepare(dist, client)
        shutil.copytree(ROOT / "tools", job / "tools", ignore=shutil.ignore_patterns("__pycache__"))
        env = {
            **os.environ,
            "VOXEL_CONFIG": json.dumps(crop),
            "VOXEL_CACHE": str(job),
            "PYTHONUTF8": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
        }

        def run(script, *args):
            proc = subprocess.run(
                [sys.executable, str(job / "tools" / script), *map(str, args)],
                env=env,
                capture_output=True,
                text=True,
                encoding="utf8",
                errors="replace",
            )
            if proc.returncode != 0:
                if proc.stderr:
                    sys.stderr.write(proc.stderr)
                lines = [l.strip() for l in (proc.stderr or proc.stdout or "").splitlines() if l.strip()]
                detail = lines[-1] if lines else f"{script} exited with code {proc.returncode}"
                raise RuntimeError(tr(lang, f"转换步骤 {script} 失败：{detail}", f"Build step {script} failed: {detail}"))

        log(tr(lang, "正在解析方块数据并裁剪边界…", "Parsing blocks and cropping world boundary..."))
        run("convert_world.py", world)
        assets = dist / "assets"
        w = json.loads((assets / "world/world.json").read_text(encoding="utf8"))
        if not w["tiles"]:
            raise ValueError(tr(lang, "选区内没有可显示的地形，请调整边界或高度范围", "No visible terrain in selection. Adjust boundary or height range."))
        log(tr(lang, "正在生成近景方块模型与碰撞数据…", "Building close-range block models & collision shapes..."))
        run("state_export.py", world, client)
        log(tr(lang, "正在烘焙材质图集与俯视地图…", "Baking texture atlas and top-down map..."))
        cache_blocks = next(job.glob("anvil-atlas-*/blocks.json"))
        run("vanilla_assets.py", client, cache_blocks)

        wdir = assets / "world"
        width = w["maxX"] - w["minX"]
        depth = w["maxZ"] - w["minZ"]
        mask, map_info = _crop_overhead_image(wdir, w, crop["polygon"])

        heights = np.frombuffer(gzip.decompress((wdir / "heights.bin.gz").read_bytes()), np.uint8).reshape(depth, width)
        zs, xs = np.where((np.asarray(mask) > 0) & (heights > 0))
        if not len(xs):
            raise ValueError(tr(lang, "选区内没有检测到地表方块", "No surface blocks detected inside the selected boundary."))
        near = np.argmin((xs - xs.mean()) ** 2 + (zs - zs.mean()) ** 2)
        x, z = xs[near], zs[near]
        data = dict(
            landmarks=[],
            spawn=[int(x + w["minX"]), int(heights[z, x]) + w["minY"] + 18, int(z + w["minZ"])],
            map=map_info,
        )
        dump(assets / "landmarks.json", data)
        dump(assets / "visit-points.json", {})
        dist.rename(site)


def design(dist, config, lang="zh"):
    from course_export import write_courses

    assets = dist / "assets"
    w = json.loads((assets / "world/world.json").read_text(encoding="utf8"))
    data = json.loads((assets / "landmarks.json").read_text(encoding="utf8"))
    m = data["map"]

    w_width = w["maxX"] - w["minX"]
    w_depth = w["maxZ"] - w["minZ"]
    mask = Image.new("1", (w_width, w_depth), 0)
    ImageDraw.Draw(mask).polygon([(x - w["minX"], z - w["minZ"]) for x, z in config["polygon"]], fill=1)

    def check(p):
        x, y, z = [p[k] for k in ("x", "y", "z")]
        if not all(isinstance(i, (int, float)) and math.isfinite(i) for i in (x, y, z)):
            raise ValueError(tr(lang, "坐标必须为有效数字", "Coordinates must be valid numbers."))
        ix, iz = math.floor(x) - w["minX"], math.floor(z) - w["minZ"]
        if not (0 <= ix < w_width and 0 <= iz < w_depth and mask.getpixel((ix, iz))):
            raise ValueError(tr(lang, "点位位于裁剪范围外：", "Point is outside the cropped boundary: ") + str(p.get("name") or p.get("type") or ""))

    points = []
    for i, p in enumerate(config.get("landmarks", [])):
        check(p)
        points.append(
            dict(
                id=str(p.get("id") or f"place-{i}"),
                name=str(p.get("name") or tr(lang, f"地点 {i + 1}", f"Landmark {i + 1}")),
                description=str(p.get("description", "")),
                category=tr(lang, "地点", "Landmark"),
                x=p["x"],
                y=p["y"],
                z=p["z"],
                u=(p["x"] - m["minX"] + 0.5) / m["width"],
                v=(p["z"] - m["minZ"] + 0.5) / m["height"],
            )
        )
    data["landmarks"] = points
    dump(assets / "landmarks.json", data)

    courses = config.get("courses", []) if config.get("racing") else []
    for c in courses:
        for p in c.get("points", []):
            check(p)
    write_courses(dist, config, lang=lang)

    page = dist / "index.html"
    s = page.read_text(encoding="utf8")
    page.write_text(
        re.sub(
            r"<title>.*?</title>",
            lambda _: "<title>" + html.escape(str(config.get("title") or tr(lang, "世界实景", "World Showcase"))) + "</title>",
            s,
            count=1,
        ),
        encoding="utf8",
    )


def package(site, output, config, selection, include_offline=True, lang="zh"):
    from media import apply_media

    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as t:
        job = Path(t)
        dist = job / "dist"
        shutil.copytree(site, dist)
        design(dist, config, lang=lang)
        apply_media(dist, selection)
        if include_offline:
            tools = job / "tools"
            tools.mkdir()
            shutil.copyfile(ROOT / "tools/offline.py", tools / "offline.py")
            proc = subprocess.run(
                [sys.executable, str(tools / "offline.py")],
                capture_output=True,
                text=True,
                encoding="utf8",
                errors="replace",
            )
            if proc.returncode != 0:
                if proc.stderr:
                    sys.stderr.write(proc.stderr)
                lines = [l.strip() for l in (proc.stderr or proc.stdout or "").splitlines() if l.strip()]
                detail = lines[-1] if lines else f"offline.py exited with code {proc.returncode}"
                raise RuntimeError(tr(lang, f"离线包打包失败：{detail}", f"Offline bundle failed: {detail}"))
        dist.rename(output)
