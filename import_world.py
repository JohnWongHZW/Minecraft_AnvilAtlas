"""Normalize one selected Java overworld to a terrain-only archive."""
import re
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZIP_STORED, ZipFile

REGION = re.compile(r"r\.-?\d+\.-?\d+\.mca$")
BEDROCK = "检测到基岩版存档。请用 Chunker 将副本导出为现代 Java Anvil 主世界，再导入导出目录。"
STRUCTURE = "这是建筑蓝图或结构。请用对应版本的 WorldEdit、Litematica 或结构方块将它放入 Java 世界，保存后导入该世界。"


def normalize(files, destination):
    if not files:
        raise ValueError("请选择世界文件或存档目录")
    first = files[0]
    suffix = PurePosixPath(first.filename.lower()).suffix
    seen = {}

    def copy_region(z, path, read, loose=False):
        p = PurePosixPath(path.replace("\\", "/"))
        if not REGION.fullmatch(p.name):
            return
        if not loose and p.parent.name != "region":
            return
        if any(v in p.parts for v in ("DIM-1", "DIM1", "the_nether", "the_end")):
            return
        if "dimensions" in p.parts and p.parent.parent.name != "overworld":
            return
        if p.name in seen:
            raise ValueError("存在同坐标的多个区域，请只选择一个世界的主世界目录")
        seen[p.name] = path
        z.writestr("region/" + p.name, read())

    with ZipFile(destination, "w", compression=ZIP_STORED) as dest:
        if len(files) == 1 and suffix in (".zip", ".mcworld", ".mctemplate"):
            # Save upload to a real file first: Python 3.10 SpooledTemporaryFile lacks .seekable()
            # required by zipfile.ZipFile, and streaming to disk avoids high RAM use on large worlds.
            with tempfile.TemporaryDirectory(prefix="anvil-upload-") as tmpdir:
                tmp_zip = Path(tmpdir) / ("upload" + suffix)
                first.save(tmp_zip)
                try:
                    with ZipFile(tmp_zip) as src:
                        names = src.namelist()
                        if any("db" in PurePosixPath(n).parts and n.endswith((".ldb", "CURRENT", ".log")) for n in names):
                            raise ValueError(BEDROCK)
                        for name in names:
                            copy_region(dest, name, lambda n=name: src.read(n), len(PurePosixPath(name).parts) == 1)
                        if not seen and any(n.endswith(".mcr") for n in names):
                            raise ValueError("旧版 Region 存档请先在兼容 Java 版本中升级副本，再保存为现代 Anvil。")
                except BadZipFile:
                    raise ValueError("存档包无法读取，请重新导出 ZIP")
        else:
            if suffix in (".schem", ".schematic", ".litematic", ".nbt", ".mcstructure"):
                raise ValueError(STRUCTURE)
            if any("db" in PurePosixPath(f.filename).parts for f in files):
                raise ValueError(BEDROCK)
            for f in files:
                copy_region(dest, f.filename, f.stream.read, len(PurePosixPath(f.filename).parts) == 1)

    if not seen:
        raise ValueError("没有检测到主世界地形。请选择含 region 的 Java 世界、ZIP 或 r.X.Z.mca 区域文件。")
