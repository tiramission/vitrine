#!/usr/bin/env python3
"""Regenerates the committed fixture site (examples/fixture-site).

The fixture site is a tiny static site served with
``python -m http.server 8123 --bind 127.0.0.1 --directory examples/fixture-site``
and is consumed by ``examples/fixture-plugin``.

Assets are deterministic (no RNG seeds beyond fixed tables) so re-running the
script produces identical PNG/ZIP bytes. The only external tool needed is an
``ffmpeg`` binary (``FFMPEG`` env var or on PATH) to encode the 2 second sample
clip; PNG/ZIP files are written with the standard library only.
"""

from __future__ import annotations

import json
import os
import shutil
import struct
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "examples" / "fixture-site"
MEDIA = SITE / "media"
DOWNLOADS = SITE / "downloads"

W, H = 640, 400
TW, TH = 320, 200

# --------------------------------------------------------------------------- PNG


def write_png(path: Path, width: int, height: int, pixels: bytes) -> None:
    """Writes an 8-bit RGB PNG from raw ``width*height*3`` bytes."""

    def chunk(tag: bytes, data: bytes) -> bytes:
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    raw = bytearray()
    stride = width * 3
    for y in range(height):
        raw.append(0)
        raw.extend(pixels[y * stride : (y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def lerp(a: int, b: int, t: float) -> int:
    return int(a + (b - a) * t)


def paint(theme: dict, width: int, height: int, variant: int) -> bytes:
    """Renders a stylised landscape: gradient sky, sun/moon, layered hills or skyline."""
    top = hex_rgb(theme["skyTop"])
    bottom = hex_rgb(theme["skyBottom"])
    far = hex_rgb(theme["far"])
    near = hex_rgb(theme["near"])
    accent = hex_rgb(theme["accent"])
    buf = bytearray(width * height * 3)

    # deterministic hill profile: two sine layers + a few skyline bars for "city" themes
    import math

    sun_x = width * (0.22 + 0.14 * variant)
    sun_y = height * (0.28 + 0.05 * (variant % 2))
    sun_r = height * 0.11
    horizon = height * 0.62

    def far_h(x: int) -> float:
        t = x / width
        return height * 0.58 + height * 0.07 * math.sin(t * 6.3 + variant) + height * 0.03 * math.sin(t * 15.0 + 1.3)

    def near_h(x: int) -> float:
        t = x / width
        return height * 0.72 + height * 0.06 * math.sin(t * 4.4 + 2.0 + variant * 0.7)

    skyline = theme.get("skyline", False)
    bars = []
    if skyline:
        import random

        rng = random.Random(1000 + variant)
        x = 0
        while x < width:
            bw = int(width * rng.uniform(0.035, 0.08))
            bh = height * rng.uniform(0.12, 0.36)
            bars.append((x, bw, bh))
            x += bw + int(width * rng.uniform(0.004, 0.012))

    idx = 0
    for y in range(height):
        ty = y / max(1, height - 1)
        sr, sg, sb = lerp(top[0], bottom[0], ty), lerp(top[1], bottom[1], ty), lerp(top[2], bottom[2], ty)
        for x in range(width):
            r, g, b = sr, sg, sb
            # sun / moon disc with soft edge
            dx, dy = x - sun_x, y - sun_y
            d = math.sqrt(dx * dx + dy * dy)
            if d < sun_r:
                r, g, b = accent
            elif d < sun_r * 1.12:
                k = (d - sun_r) / (sun_r * 0.12)
                r, g, b = lerp(accent[0], sr, k), lerp(accent[1], sg, k), lerp(accent[2], sb, k)
            if y >= horizon:
                if skyline:
                    for bx, bw, bh in bars:
                        if bx <= x < bx + bw and y > height - bh:
                            r, g, b = near
                            # sparse lit windows
                            if (x - bx) % 7 == 3 and y % 9 == 4:
                                r, g, b = (
                                    min(255, near[0] + 60),
                                    min(255, near[1] + 50),
                                    min(255, near[2] + 20),
                                )
                            break
                    else:
                        # ground strip below horizon
                        if y > height * 0.86:
                            r, g, b = near
                        elif y > far_h(x):
                            r, g, b = far
                else:
                    if y > far_h(x):
                        shade = 0.5 + 0.5 * ((y - far_h(x)) / height) * 4
                        shade = min(1.0, shade)
                        r, g, b = (
                            lerp(sr, far[0], shade),
                            lerp(sg, far[1], shade),
                            lerp(sb, far[2], shade),
                        )
                    if y > near_h(x):
                        r, g, b = near
            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            idx += 3
    return bytes(buf)


THEMES = {
    "city": {
        "skyTop": "#0b1026",
        "skyBottom": "#3b2a5a",
        "far": "#2a2140",
        "near": "#141226",
        "accent": "#ffd27a",
        "skyline": True,
    },
    "dawn": {
        "skyTop": "#2b3a67",
        "skyBottom": "#f6b48a",
        "far": "#7a6a8f",
        "near": "#2f3b52",
        "accent": "#ffe3a3",
    },
    "forest": {
        "skyTop": "#123b4a",
        "skyBottom": "#9fd6c7",
        "far": "#3b7a6b",
        "near": "#1d3f36",
        "accent": "#fff2b0",
    },
    "coast": {
        "skyTop": "#14507a",
        "skyBottom": "#8fd0e8",
        "far": "#2f7fa8",
        "near": "#0f3b52",
        "accent": "#fff7d6",
    },
    "rain": {
        "skyTop": "#1b1f2e",
        "skyBottom": "#4a4f63",
        "far": "#343a4f",
        "near": "#151824",
        "accent": "#ffcf5c",
        "skyline": True,
    },
    "pixel": {
        "skyTop": "#1c1333",
        "skyBottom": "#7b3fa0",
        "far": "#3d2360",
        "near": "#201338",
        "accent": "#ff7ad9",
        "skyline": True,
    },
    "snow": {
        "skyTop": "#0d1a33",
        "skyBottom": "#4a6fa5",
        "far": "#8fa8c9",
        "near": "#dbe7f5",
        "accent": "#ffffff",
    },
    "winter": {
        "skyTop": "#26354a",
        "skyBottom": "#c9d8e8",
        "far": "#7f95ad",
        "near": "#3a4c63",
        "accent": "#fff1c9",
    },
}

# --------------------------------------------------------------------------- site data

# (id, title, date, theme, cats, media, extra)
# media kinds: "image" (renders main+thumb) or "video" (uses clip.mp4 + clip-thumb.png)
POSTS = [
    {
        "id": "p-001",
        "title": "城市夜景：霓虹与雨后的街道",
        "date": "2026-12-28",
        "excerpt": "十二月的城市夜色，霓虹倒映在湿漉漉的路面。",
        "categoryIds": ["cat-city", "tag-4k"],
        "theme": "city",
        "content": "这组图集记录了入冬后城市中心区的夜晚。\n\n雨停之后路面像一面镜子，霓虹灯被拉成长长的色带。图集包含 3 张照片与 1 段 2 秒的短视频。\n\n压缩包需要解压密码，密码见下载项。",
        "media": ["image", "image", "image", "video"],
        "downloads": [
            {
                "label": "下载完整图集 (ZIP)",
                "url": "/downloads/city-night.zip",
                "kind": "archive",
                "filename": "城市夜景.zip",
                "password": "vitrine",
            },
            {
                "label": "网盘镜像（需解析）",
                "url": "https://pan.fixture.test/s/city-night",
                "kind": "archive",
            },
        ],
        "links": [{"label": "原帖地址", "url": "http://127.0.0.1:8123/p/p-001.html"}],
    },
    {
        "id": "p-002",
        "title": "山间清晨：雾与第一缕阳光",
        "date": "2026-12-27",
        "excerpt": "清晨五点半的山脊线，雾气还没散去。",
        "categoryIds": ["cat-landscape", "tag-4k"],
        "theme": "dawn",
        "content": "四张清晨的山景，拍摄于日出前后二十分钟。\n\n光线变化非常快，从冷蓝到暖橙只用了不到十分钟。",
        "media": ["image", "image", "image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-003",
        "title": "夜行档案：未公开的三张底片",
        "date": "2026-12-26",
        "excerpt": "受密码保护的精选图集。",
        "categoryIds": ["cat-city", "tag-featured"],
        "theme": "rain",
        "locked": True,
        "password": "vitrine",
        "content": "解锁后可见三张未公开的夜行底片。\n\n密码由作者在发布页单独提供。",
        "media": ["image", "image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-004",
        "title": "老街巷口：胶片质感的插画练习",
        "date": "2026-12-24",
        "excerpt": "两张偏胶片色调的插画，画的是记忆里的巷口。",
        "categoryIds": ["cat-illustration", "tag-film"],
        "theme": "dawn",
        "content": "最近在练习胶片调色，这两张是同一场景的不同时间。",
        "media": ["image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-005",
        "title": "海岸线：退潮后的礁石与灯塔",
        "date": "2026-12-22",
        "excerpt": "三张海岸照片，安静得只剩海浪。",
        "categoryIds": ["cat-landscape", "tag-film"],
        "theme": "coast",
        "content": "退潮之后露出的礁石很适合长曝光。\n\n第三张是灯塔方向的逆光。",
        "media": ["image", "image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-006",
        "title": "像素教程：用 8 色画一张夜景",
        "date": "2026-12-20",
        "excerpt": "两页图文教程：限制调色板，先大块后细节。",
        "categoryIds": ["cat-tutorial"],
        "theme": "pixel",
        "content": "教程要点：\n\n1. 先把画面限制在 8 种颜色以内；\n2. 用大色块铺出天空与地面；\n3. 最后再点缀高光与窗户。",
        "media": ["image", "image"],
        "downloads": [],
        "links": [{"label": "教程讨论区", "url": "http://127.0.0.1:8123/p/p-006.html"}],
    },
    {
        "id": "p-007",
        "title": "雨夜便利店：窗外的车灯",
        "date": "2026-12-18",
        "excerpt": "便利店门口的雨夜，两张。",
        "categoryIds": ["cat-city", "tag-film"],
        "theme": "rain",
        "content": "雨天的便利店有一种特别的温度。",
        "media": ["image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-008",
        "title": "雪山星空延时（单视频）",
        "date": "2026-12-16",
        "excerpt": "一段 2 秒的雪山星空延时视频。",
        "categoryIds": ["cat-landscape", "tag-4k"],
        "theme": "snow",
        "content": "单视频帖：雪山上空的星轨，示例视频时长 2 秒。",
        "media": ["video"],
        "downloads": [
            {
                "label": "下载原视频 (MP4)",
                "url": "/media/clip.mp4",
                "kind": "video",
                "filename": "雪山星空延时.mp4",
            }
        ],
        "links": [],
    },
    {
        "id": "p-009",
        "title": "天台视角：黄昏的城市轮廓",
        "date": "2026-12-14",
        "excerpt": "两张从公司天台拍下的黄昏。",
        "categoryIds": ["cat-city"],
        "theme": "city",
        "content": "下班前十分钟的天台，云层刚好被染成金色。",
        "media": ["image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-010",
        "title": "高架桥下：车流与长曝光",
        "date": "2026-12-12",
        "excerpt": "两张长曝光，车灯拉成了光带。",
        "categoryIds": ["cat-city", "tag-featured"],
        "theme": "city",
        "content": "三脚架架在桥墩旁边，每张曝光 8 秒。",
        "media": ["image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-011",
        "title": "旧码头：集装箱与晚风",
        "date": "2026-12-10",
        "excerpt": "三张旧码头的傍晚。",
        "categoryIds": ["cat-city"],
        "theme": "coast",
        "content": "码头已经停用，只剩下彩色的集装箱和路灯。",
        "media": ["image", "image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-012",
        "title": "林间小径：清晨的薄雾",
        "date": "2026-12-08",
        "excerpt": "两张森林小径的薄雾照片，编辑精选。",
        "categoryIds": ["tag-featured"],
        "theme": "forest",
        "content": "起得很早才拍到的薄雾，太阳一出来就散了。",
        "media": ["image", "image"],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-013",
        "title": "站点公告：示例画廊使用说明",
        "date": "2026-12-01",
        "excerpt": "没有媒体也没有下载的纯文字公告。",
        "categoryIds": [],
        "content": "这是示例站点（Fixture）的公告帖。\n\n它不包含任何媒体与下载项，用来验证宿主对纯文字帖子的展示。\n\n示例密码：vitrine（帖子 p-003）；冬日窗景的密码是 winter-pass（帖子 p-014）。",
        "media": [],
        "downloads": [],
        "links": [],
    },
    {
        "id": "p-014",
        "title": "冬日窗景：雪落在玻璃上",
        "date": "2026-12-04",
        "excerpt": "受密码保护的冬日图集。",
        "categoryIds": ["cat-landscape", "tag-featured"],
        "theme": "winter",
        "locked": True,
        "password": "winter-pass",
        "content": "解锁后可见两张冬日窗景。\n\n下载项是一个需要解析的网盘链接，解压密码会在解析时给出。",
        "media": ["image", "image"],
        "downloads": [
            {
                "label": "网盘下载（解析后给出密码）",
                "url": "https://pan.fixture.test/s/winter-window",
                "kind": "archive",
            }
        ],
        "links": [],
    },
]

CATEGORIES = [
    {"id": "sec-collections", "name": "合辑", "kind": "section"},
    {"id": "cat-landscape", "name": "风景", "kind": "category", "parent": "sec-collections", "count": 4},
    {"id": "cat-city", "name": "城市", "kind": "category", "parent": "sec-collections", "count": 6},
    {"id": "cat-illustration", "name": "插画", "kind": "category", "parent": "sec-collections", "count": 1},
    {"id": "sec-topics", "name": "专题", "kind": "section"},
    {"id": "cat-tutorial", "name": "教程", "kind": "category", "parent": "sec-topics", "count": 1},
    {"id": "tag-4k", "name": "4K", "kind": "tag", "count": 3},
    {"id": "tag-featured", "name": "精选", "kind": "tag", "count": 4},
    {"id": "tag-film", "name": "胶片", "kind": "tag", "count": 3},
]

RESOLVES = {
    "https://pan.fixture.test/s/city-night": {
        "url": "/downloads/extra.zip",
        "filename": "额外图集.zip",
        "password": "vitrine",
    },
    "https://pan.fixture.test/s/winter-window": {
        "url": "/downloads/winter-window.zip",
        "filename": "冬日窗景.zip",
        "password": "winter-pass",
    },
}

# --------------------------------------------------------------------------- video / zips


def find_ffmpeg() -> str:
    env = os.environ.get("FFMPEG")
    if env and Path(env).exists():
        return env
    on_path = shutil.which("ffmpeg")
    if on_path:
        return on_path
    tmp = Path(os.environ.get("TEMP", "/tmp")) / "vitrine_tools"
    for cand in tmp.glob("imageio_ffmpeg/binaries/ffmpeg*"):
        return str(cand)
    sys.exit("ffmpeg not found: set FFMPEG or put ffmpeg on PATH")


def build_clip() -> None:
    ffmpeg = find_ffmpeg()
    thumb = MEDIA / "clip-thumb.png"
    frames = []
    # 4 still frames (one per half second) rendered from the "snow" theme, then looped by ffmpeg
    for i in range(4):
        p = MEDIA / f".frame-{i}.png"
        write_png(p, TW, TH, paint(THEMES["snow"], TW, TH, i))
        frames.append(p)
    shutil.copyfile(frames[0], thumb)
    listfile = MEDIA / ".frames.txt"
    lines = []
    for p in frames:
        lines.append(f"file '{p.name}'")
        lines.append("duration 0.5")
    lines.append(f"file '{frames[-1].name}'")
    listfile.write_text("\n".join(lines) + "\n", encoding="utf-8")
    out = MEDIA / "clip.mp4"
    cmd = [
        ffmpeg,
        "-y",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(listfile),
        "-vf",
        "fps=10,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "veryslow",
        "-crf",
        "30",
        "-movflags",
        "+faststart",
        "-t",
        "2",
        str(out),
    ]
    subprocess.run(cmd, check=True, cwd=MEDIA)
    for p in frames:
        p.unlink()
    listfile.unlink()


def build_zip(dest: Path, entries: list[tuple[str, Path]]) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for arcname, src in entries:
            zi = zipfile.ZipInfo(arcname, date_time=(2026, 12, 28, 12, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = 0o644 << 16
            zf.writestr(zi, src.read_bytes())


def main() -> None:
    MEDIA.mkdir(parents=True, exist_ok=True)
    DOWNLOADS.mkdir(parents=True, exist_ok=True)

    posts_json = []
    for post in POSTS:
        theme = THEMES.get(post.get("theme", "dawn"), THEMES["dawn"])
        post_no = int(post["id"].split("-")[1])
        media = []
        for i, kind in enumerate(post["media"]):
            if kind == "video":
                media.append(
                    {
                        "kind": "video",
                        "url": "/media/clip.mp4",
                        "thumb": "/media/clip-thumb.png",
                        "width": TW,
                        "height": TH,
                        "durationMs": 2000,
                        "caption": "雪山星空延时（示例视频）",
                    }
                )
                continue
            n = sum(1 for m in media if m["kind"] == "image") + 1
            name = f"{post['id']}-{n}.png"
            thumb = f"{post['id']}-{n}.thumb.png"
            main_path = MEDIA / name
            thumb_path = MEDIA / thumb
            if not main_path.exists() or "--force" in sys.argv:
                v = post_no + n
                write_png(main_path, W, H, paint(theme, W, H, v))
                write_png(thumb_path, TW, TH, paint(theme, TW, TH, v))
            media.append(
                {
                    "kind": "image",
                    "url": f"/media/{name}",
                    "thumb": f"/media/{thumb}",
                    "width": W,
                    "height": H,
                    "caption": f"{post['title']} · 图 {n}",
                }
            )
        entry = {
            "id": post["id"],
            "title": post["title"],
            "date": post["date"],
            "excerpt": post["excerpt"],
            "categoryIds": post["categoryIds"],
            "locked": post.get("locked", False),
            "password": post.get("password"),
            "content": post["content"],
            "media": media,
            "downloads": post["downloads"],
            "links": post["links"],
        }
        posts_json.append(entry)

    if not (MEDIA / "clip.mp4").exists() or "--force" in sys.argv:
        build_clip()

    # --- downloads ---------------------------------------------------------
    p1 = [MEDIA / f"p-001-{i}.png" for i in (1, 2, 3)]
    build_zip(
        DOWNLOADS / "city-night.zip",
        [("01-霓虹初上.png", p1[0]), ("02-雨后街道.png", p1[1]), ("03-天台远眺.png", p1[2]), ("clip.mp4", MEDIA / "clip.mp4")],
    )
    extra = [MEDIA / f"p-002-{i}.png" for i in (1, 2, 3, 4)] + [MEDIA / f"p-005-{i}.png" for i in (1, 2, 3)]
    build_zip(
        DOWNLOADS / "extra.zip",
        [(f"bonus-{i + 1:02d}.png", p) for i, p in enumerate(extra)],
    )
    winter = [MEDIA / f"p-014-{i}.png" for i in (1, 2)]
    build_zip(
        DOWNLOADS / "winter-window.zip",
        [("01-窗上的雪.png", winter[0]), ("02-雪落之后.png", winter[1])],
    )

    for key, value in RESOLVES.items():
        value["size"] = (DOWNLOADS / Path(value["url"]).name).stat().st_size
    for post in posts_json:
        for dl in post["downloads"]:
            if dl["url"].startswith("/downloads/"):
                dl["size"] = (SITE / dl["url"].lstrip("/")).stat().st_size
            elif dl["url"] == "/media/clip.mp4":
                dl["size"] = (MEDIA / "clip.mp4").stat().st_size

    data = {"categories": CATEGORIES, "posts": posts_json, "resolves": RESOLVES}
    (SITE / "posts.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"fixture site written: {len(posts_json)} posts, {len(list(MEDIA.glob('*.png')))} images")


if __name__ == "__main__":
    main()
