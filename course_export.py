"""Validate ordered race markers and export the game definitions and route menu."""
import json
import math
import re
from pathlib import Path
from i18n import tr

RADII = {"start": 1, "checkpoint": 16, "powder": 7, "finish": 16}


def validate_courses(config, lang="zh"):
    if not config.get("racing"):
        return []
    definitions = []
    used_ids = set()
    for i, course in enumerate(config.get("courses", []), 1):
        cid = course.get("id") or f"route-{i}"
        if not isinstance(cid, str) or not re.fullmatch(r"[\w-]{1,100}", cid) or cid in used_ids:
            raise ValueError(tr(lang, f"赛道 {i} 的 ID 重复或无效", f"Course {i} has a duplicate or invalid ID."))
        used_ids.add(cid)
        name = str(course.get("name") or tr(lang, f"赛道 {i}", f"Course {i}"))
        points = []
        markers = course.get("points", [])
        if len(markers) < 2:
            raise ValueError(tr(lang, f"{name} 需要起点和终点", f"{name} needs at least a Start and Finish point."))
        for j, marker in enumerate(markers):
            kind = marker.get("type")
            expected = ("start",) if j == 0 else ("finish",) if j == len(markers) - 1 else ("checkpoint", "powder")
            if kind not in expected:
                raise ValueError(tr(lang, f"{name} 第 {j + 1} 点的类型或顺序无效", f"{name}: point #{j + 1} has an invalid type or order."))
            point = {"type": kind, "name": str(marker.get("name") or "")}
            for key in ("x", "y", "z", "radius"):
                value = marker.get(key, RADII[kind] if key == "radius" else None)
                if type(value) not in (float, int) or not math.isfinite(value):
                    raise ValueError(tr(lang, f"{name} 第 {j + 1} 点的 {key} 须为有限数值", f"{name}: point #{j + 1} {key} must be a finite number."))
                point[key] = value
            if point["radius"] <= 0:
                raise ValueError(tr(lang, f"{name} 第 {j + 1} 点的判定半径须大于零", f"{name}: point #{j + 1} radius must be > 0."))
            if points and all(points[-1][k] == point[k] for k in ("x", "y", "z")):
                raise ValueError(tr(lang, f"{name} 存在连续重叠的赛道点", f"{name} has overlapping consecutive waypoints."))
            points.append(point)
        definitions.append({"id": cid, "name": name, "points": points})
    return definitions


def write_courses(dist, config, lang="zh"):
    dist = Path(dist)
    definitions = validate_courses(config, lang=lang)
    (dist / "course-data.js").write_text(
        "export const courses = " + json.dumps(definitions, ensure_ascii=False, allow_nan=False) + ";\n",
        encoding="utf8",
    )
    menu = []
    for course in definitions:
        positions = [[p[k] for k in ("x", "y", "z")] for p in course["points"]]
        checkpoints = sum(p["type"] == "checkpoint" for p in course["points"])
        menu.append(
            {
                "id": course["id"],
                "name": course["name"],
                "subtitle": tr(lang, "按顺序经过检查点，抵达终点", "Fly through all checkpoints in order to reach the finish"),
                "count": checkpoints + 1,
                "color": "#82bf99",
                "length": round(sum(math.dist(a, b) for a, b in zip(positions, positions[1:]))),
            }
        )
    (dist / "assets/routes.json").write_text(json.dumps({"routes": menu}, ensure_ascii=False), encoding="utf8")
    return menu
