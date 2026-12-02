"""Local visual studio for converting Minecraft Java worlds into web 3D showcases."""
import json
import os
import secrets
import tempfile
import threading
import traceback
from datetime import datetime
from pathlib import Path
from flask import Flask, abort, jsonify, render_template, request, send_from_directory
from build import bounds, convert, design, package
from import_world import normalize
from preview import survey
import media

app = Flask(__name__)
app.register_blueprint(media.blueprint)
token = secrets.token_urlsafe(32)
storage = tempfile.TemporaryDirectory(prefix="anvil-atlas-")
root = Path(storage.name)
worlds = {}
sites = {}
tasks = {}
lock = threading.Lock()


def discover_client_jars():
    """Scan standard local Minecraft Java launcher directories for client JARs."""
    candidates = []
    home = Path.home()
    roots = [
        Path(os.environ.get("APPDATA", "")) / ".minecraft" / "versions",
        home / "Library" / "Application Support" / "minecraft" / "versions",
        home / ".minecraft" / "versions",
    ]
    seen = set()
    for base in roots:
        if not base.is_dir():
            continue
        for version_dir in sorted(base.iterdir(), reverse=True):
            if not version_dir.is_dir():
                continue
            jar = version_dir / (version_dir.name + ".jar")
            if jar.is_file() and str(jar) not in seen:
                seen.add(str(jar))
                candidates.append({"name": version_dir.name, "path": str(jar)})
            if len(candidates) >= 20:
                break
    return candidates


@app.before_request
def local_action():
    if request.method == "POST" and request.form.get("token") != token:
        abort(403)


@app.get("/")
def home():
    return render_template("studio.html", token=token)


@app.get("/clients")
def clients():
    return jsonify(clients=discover_client_jars())


@app.post("/survey")
def upload():
    name = secrets.token_hex(8)
    path = root / (name + ".zip")
    try:
        normalize(request.files.getlist("world"), path)
        result = survey(path)
        worlds[name] = path
        return jsonify(**result, worldId=name)
    except Exception as e:
        path.unlink(missing_ok=True)
        return str(e), 400


@app.post("/preview-sync")
def preview_sync():
    """Fast sync of landmarks, courses and media into the converted preview site without re-meshing."""
    if not lock.acquire(False):
        return "正在执行转换任务，请稍候再同步", 409
    try:
        key = request.form.get("previewId", "")
        base = sites.get(key)
        if not base:
            raise ValueError("请先点击「转换选区并预览」生成实景")
        cfg = json.loads(request.form["config"])
        crop = bounds(cfg)
        if base[2] != crop:
            raise ValueError("裁剪边界或高度已修改，请重新点击「转换选区并预览」")
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            selection = media.read_media(request, Path(tmp))
            design(base[0], cfg)
            media.apply_media(base[0], selection)
        return jsonify(ok=True, url=f"/view/{key}/index.html?v={secrets.token_hex(4)}")
    except Exception as e:
        return str(e), 400
    finally:
        lock.release()


@app.post("/build")
def submit():
    if not lock.acquire(False):
        return "正在转换，请等待当前任务结束", 409
    try:
        cfg = json.loads(request.form["config"])
        crop = bounds(cfg)
        source = request.form.get("worldId")
        path = worlds.get(source)
        if not path:
            raise ValueError("请先上传存档并生成俯视图")
        task = secrets.token_hex(8)
        folder = root / task
        folder.mkdir()
        selection = media.read_media(request, folder)
        mode = request.form.get("mode")
        base = sites.get(request.form.get("previewId"))
        client = Path(request.form.get("client", "")).expanduser().resolve()
        if not base and not client.is_file():
            raise ValueError("请填写有效的本机 Minecraft Java 客户端 JAR 路径")
        if mode == "export" and (not base or base[1:] != (source, crop)):
            raise ValueError("选区尚未转换或已改变，请先点击「转换选区并预览」")
        include_offline = request.form.get("offline", "1") != "0"
        output = (
            Path(request.form.get("output") or "../world-releases").expanduser().resolve()
            / datetime.now().strftime("world-%Y%m%d-%H%M%S-%f")
        )
        status = tasks[task] = {"message": "准备转换…", "done": False}

        def log(msg):
            status["message"] = msg

        def worker():
            try:
                if mode == "export":
                    log("正在打包静态网页" + ("与离线双击包…" if include_offline else "…"))
                    package(base[0], output, cfg, selection, include_offline=include_offline)
                    status.update(output=str(output / "index.html"), folder=str(output))
                else:
                    site = folder / "site"
                    convert(path, client, site, cfg, log)
                    # Try applying current landmarks/courses if valid; otherwise fall back to empty preview
                    try:
                        design(site, cfg)
                    except Exception:
                        design(site, {**cfg, "racing": False, "landmarks": []})
                    media.apply_media(site, selection)
                    sites[task] = (site, source, crop)
                    status.update(previewId=task, url="/view/" + task + "/index.html")
                log("完成")
            except Exception as e:
                traceback.print_exc()
                status.update(error=str(e))
            finally:
                status["done"] = True
                lock.release()

        threading.Thread(target=worker, daemon=True).start()
        return {"task": task}, 202
    except Exception as e:
        lock.release()
        return str(e), 400


@app.get("/status/<task>")
def status(task):
    return tasks.get(task) or abort(404)


@app.get("/view/<key>/<path:name>")
def view(key, name):
    if key not in sites:
        abort(404)
    resp = send_from_directory(sites[key][0], name)
    resp.headers["Cache-Control"] = "no-store"
    return resp


if __name__ == "__main__":
    port = int(os.environ.get("ANVIL_ATLAS_PORT", "8770"))
    print(f"Minecraft_AnvilAtlas 工坊已启动：http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=False)
