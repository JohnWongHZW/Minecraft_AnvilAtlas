"""Sparse top-down survey for choosing a build area before full conversion."""
import base64
import io
import re
from zipfile import ZipFile
from PIL import Image, ImageDraw
import numpy as np
from tools.anvil import read_chunk, unpack
from tools.block_colors import appearance
from i18n import tr


def survey(stream, lang="zh"):
    regions = {}
    chunk_count = 0
    with ZipFile(stream) as z:
        for n in z.namelist():
            m = re.search(r"(?:^|/)region/r\.(-?\d+)\.(-?\d+)\.mca$", n)
            if m and not any(d in n for d in ("DIM-1/", "DIM1/", "the_end/", "the_nether/")):
                regions[tuple(map(int, m.groups()))] = n
        if not regions:
            raise ValueError(tr(lang, "未找到 Java 主世界 region 数据", "No Java overworld region data found."))
        x0 = min(x for x, _ in regions) * 512
        z0 = min(z for _, z in regions) * 512
        x1 = (max(x for x, _ in regions) + 1) * 512
        z1 = (max(z for _, z in regions) + 1) * 512
        stride = max(1, round(max(x1 - x0, z1 - z0) / 768))
        img = Image.new("RGB", (max(1, (x1 - x0 + stride - 1) // stride), max(1, (z1 - z0 + stride - 1) // stride)), "#1c2420")
        draw = ImageDraw.Draw(img)
        for (rx, rz), path in regions.items():
            region = z.read(path)
            for slot in range(1024):
                chunk = read_chunk(region, slot)
                if not chunk:
                    continue
                chunk_count += 1
                pixels = np.zeros((16, 16, 3), dtype=np.uint8)
                filled = np.zeros((16, 16), bool)
                for sec in sorted(chunk.get("sections", []), key=lambda s: s["Y"], reverse=True):
                    state = sec.get("block_states", {})
                    pal = state.get("palette", [])
                    if not pal:
                        continue
                    names = [(p if isinstance(p, str) else p.get("Name") or p.get("id") or p[""]).split(":")[-1] for p in pal]
                    valid = np.array([n not in ("air", "cave_air", "void_air", "light", "barrier") for n in names])
                    if not valid.any():
                        continue
                    idx = unpack(state["data"], max(4, (len(pal) - 1).bit_length()), 4096).reshape(16, 16, 16) if len(pal) > 1 else np.zeros((16, 16, 16), int)
                    mask = valid[idx]
                    surface = ~filled & mask.any(axis=0)
                    if surface.any():
                        zz, xx = np.where(surface)
                        yy = 15 - mask[::-1, zz, xx].argmax(axis=0)
                        colors = np.array([appearance(n)[:3] for n in names])
                        pixels[zz, xx] = colors[idx[yy, zz, xx]]
                        filled |= surface
                    if filled.all():
                        break
                dx = rx * 512 + slot % 32 * 16 - x0
                dz = rz * 512 + slot // 32 * 16 - z0
                for iz in range(0, 16, stride):
                    for ix in range(0, 16, stride):
                        if filled[iz, ix]:
                            draw.point(((dx + ix) // stride, (dz + iz) // stride), fill=tuple(map(int, pixels[iz, ix])))
    buffer = io.BytesIO()
    img.save(buffer, "PNG")
    return dict(
        image="data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode(),
        bounds=[x0, z0, x1, z1],
        regions=len(regions),
        chunks=chunk_count,
        width=x1 - x0,
        depth=z1 - z0,
    )
