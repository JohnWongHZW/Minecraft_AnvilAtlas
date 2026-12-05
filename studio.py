"""Local visual studio for converting Minecraft Java worlds into web 3D showcases."""
import atexit
import json
import os
import re
import secrets
import socket
import tempfile
import threading
import traceback
import webbrowser
from datetime import datetime
from pathlib import Path
from flask import Flask, abort, jsonify, render_template, request, send_from_directory
from build import bounds, convert, design, package
from i18n import detect_os_lang, request_lang, tr
from import_world import normalize
from preview import survey
import media

ROOT = Path(__file__).resolve().parent
app = Flask(__name__)
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0
app.register_blueprint(media.blueprint)
token = secrets.token_urlsafe(32)
storage = tempfile.TemporaryDirectory(prefix="anvil-atlas-")
atexit.register(storage.cleanup)
root = Path(storage.name)
worlds = {}
sites = {}
tasks = {}
lock = threading.Lock()


def _version_sort_key(name):
    """Sort version folder names naturally so 1.21.11 ranks ahead of 1.9.4."""
    parts = re.findall(r"\d+|\D+", name)
    return tuple((1, int(p)) if p.isdigit() else (0, p.lower()) for p in parts)


def discover_client_jars():
    """Scan standard Minecraft Java launcher directories (Vanilla / Prism / MultiMC) for client JARs."""
    candidates = []
    home = Path.home()
    appdata = Path(os.environ.get("APPDATA", "")) if os.environ.get("APPDATA") else None
    version_roots = [
        appdata / ".minecraft" / "versions" if appdata else None,
        home / "Library" / "Application Support" / "minecraft" / "versions",
        home / ".minecraft" / "versions",
    ]
    lib_roots = [
        appdata / "PrismLauncher" / "libraries" / "com" / "mojang" / "minecraft" if appdata else None,
        home / "Library" / "Application Support" / "PrismLauncher" / "libraries" / "com" / "mojang" / "minecraft",
        home / ".local" / "share" / "PrismLauncher" / "libraries" / "com" / "mojang" / "minecraft",
    ]
    seen = set()
    for base in version_roots:
        if not base or not base.is_dir():
            continue
        dirs = [d for d in base.iterdir() if d.is_dir()]
        for version_dir in sorted(dirs, key=lambda d: _version_sort_key(d.name), reverse=True):
            jar = version_dir / (version_dir.name + ".jar")
            if jar.is_file() and str(jar) not in seen:
                seen.add(str(jar))
                candidates.append({"name": version_dir.name, "path": str(jar)})
            if len(candidates) >= 24:
                return candidates
    for base in lib_roots:
        if not base or not base.is_dir():
            continue
        dirs = [d for d in base.iterdir() if d.is_dir()]
        for version_dir in sorted(dirs, key=lambda d: _version_sort_key(d.name), reverse=True):
            jar = version_dir / f"minecraft-{version_dir.name}-client.jar"
            if jar.is_file() and str(jar) not in seen:
                seen.add(str(jar))
                candidates.append({"name": f"{version_dir.name} (Prism)", "path": str(jar)})
            if len(candidates) >= 24:
                return candidates
    return candidates


def _pick_free_port(preferred):
    for port in range(preferred, preferred + 30):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return preferred


@app.before_request
def local_action():
    if request.method == "POST" and request.form.get("token") != token:
        abort(403)


@app.get("/")
def home():
    return render_template("studio.html", token=token, default_lang=request_lang(request))


@app.get("/clients")
def clients():
    return jsonify(clients=discover_client_jars())


@app.post("/survey")
def upload():
    lang = request_lang(request)
    name = secrets.token_hex(8)
    path = root / (name + ".zip")
    try:
        normalize(request.files.getlist("world"), path, lang=lang)
        result = survey(path, lang=lang)
        worlds[name] = path
        return jsonify(**result, worldId=name)
    except Exception as e:
        path.unlink(missing_ok=True)
        return str(e), 400


@app.post("/preview-sync")
def preview_sync():
    """Fast sync of landmarks, courses and media into the converted preview site without re-meshing."""
    lang = request_lang(request)
    if not lock.acquire(False):
        return tr(lang, "正在执行转换任务，请稍候再同步", "A conversion task is currently running. Please wait."), 409
    try:
        key = request.form.get("previewId", "")
        base = sites.get(key)
        if not base:
            raise ValueError(tr(lang, "请先点击「转换选区并预览」生成实景", 'Please click "Convert & Preview" first.'))
        cfg = json.loads(request.form["config"])
        crop = bounds(cfg, lang=lang)
        if base[2] != crop:
            raise ValueError(tr(lang, "裁剪边界或高度已修改，请重新点击「转换选区并预览」", 'Boundary or height changed. Please click "Convert & Preview" again.'))
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            selection = media.read_media(request, Path(tmp), lang=lang)
            design(base[0], cfg, lang=lang)
            media.apply_media(base[0], selection)
        return jsonify(ok=True, url=f"/view/{key}/index.html?v={secrets.token_hex(4)}")
    except Exception as e:
        return str(e), 400
    finally:
        lock.release()


@app.post("/build")
def submit():
    lang = request_lang(request)
    if not lock.acquire(False):
        return tr(lang, "正在转换，请等待当前任务结束", "A conversion task is already in progress. Please wait."), 409
    try:
        cfg = json.loads(request.form["config"])
        crop = bounds(cfg, lang=lang)
        source = request.form.get("worldId")
        path = worlds.get(source)
        if not path:
            raise ValueError(tr(lang, "请先上传存档并生成俯视图", "Please upload a Java world and generate the atlas first."))
        task = secrets.token_hex(8)
        folder = root / task
        folder.mkdir()
        selection = media.read_media(request, folder, lang=lang)
        mode = request.form.get("mode")
        base = sites.get(request.form.get("previewId"))
        raw_client = request.form.get("client", "").strip()
        client = Path(raw_client).expanduser().resolve() if raw_client else Path()
        if mode != "export" and (not raw_client or not client.is_file()):
            raise ValueError(tr(lang, "请填写有效的本机 Minecraft Java 客户端 JAR 路径", "Please provide a valid local Minecraft Java client JAR path."))
        if mode == "export" and (not base or base[1:] != (source, crop)):
            raise ValueError(tr(lang, "选区尚未转换或已改变，请先点击「转换选区并预览」", 'Boundary changed or not converted yet. Click "Convert & Preview" first.'))
        include_offline = request.form.get("offline", "1") != "0"
        raw_out = (request.form.get("output") or "../world-releases").strip()
        out_base = Path(raw_out).expanduser()
        if not out_base.is_absolute():
            out_base = (ROOT / out_base).resolve()
        output = out_base / datetime.now().strftime("world-%Y%m%d-%H%M%S-%f")
        status = tasks[task] = {"message": tr(lang, "准备转换…", "Preparing conversion..."), "done": False}

        def log(msg):
            status["message"] = msg

        def worker():
            try:
                if mode == "export":
                    log(
                        tr(
                            lang,
                            "正在打包静态网页" + ("与离线双击包…" if include_offline else "…"),
                            "Packaging static webpage" + (" & offline bundle..." if include_offline else "..."),
                        )
                    )
                    package(base[0], output, cfg, selection, include_offline=include_offline, lang=lang)
                    status.update(output=str(output / "index.html"), folder=str(output))
                else:
                    site = folder / "site"
                    convert(path, client, site, cfg, log, lang=lang)
                    # Try applying current landmarks/courses if valid; otherwise fall back to empty preview
                    try:
                        design(site, cfg, lang=lang)
                    except Exception:
                        design(site, {**cfg, "racing": False, "landmarks": []}, lang=lang)
                    media.apply_media(site, selection)
                    sites[task] = (site, source, crop)
                    status.update(previewId=task, url="/view/" + task + "/index.html")
                log(tr(lang, "完成", "Done"))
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
    os_lang = detect_os_lang()
    preferred = int(os.environ.get("ANVIL_ATLAS_PORT", "8770"))
    port = _pick_free_port(preferred)
    url = f"http://127.0.0.1:{port}"
    if port != preferred:
        print(tr(os_lang, f"端口 {preferred} 已被占用，已自动切换至 {port}", f"Port {preferred} is in use; switched to port {port}."))
    print(tr(os_lang, f"Minecraft_AnvilAtlas 工坊已启动：{url}", f"Minecraft_AnvilAtlas Studio running at: {url}"))
    if os.environ.get("ANVIL_ATLAS_OPEN", "0") == "1":
        threading.Timer(0.9, lambda: webbrowser.open(url)).start()
    app.run(host="127.0.0.1", port=port, debug=False)
