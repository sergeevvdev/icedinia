from base64 import b64encode
from pathlib import Path
import re


PROJECT = Path(__file__).resolve().parents[1]
SOURCE = PROJECT / "src"
OUTPUT = PROJECT / "dist" / "vpered-raketa.html"
MIME = {".webp": "image/webp", ".woff2": "font/woff2"}


def data_url(path):
    encoded = b64encode(path.read_bytes()).decode("ascii")
    return f"data:{MIME[path.suffix]};base64,{encoded}"


def inline_stylesheet(match):
    path = SOURCE / match[1]
    css = path.read_text(encoding="utf-8")

    def inline_asset(asset):
        quote, filename = asset.groups()
        return f"url({quote}{data_url(path.parent / filename)}{quote})"

    css = re.sub(r'''url\((['"])([^'"]+)\1\)''', inline_asset, css)
    return f"<style>\n{css}</style>"


def inline_script(match):
    path = SOURCE / match[1]
    script = path.read_text(encoding="utf-8")
    if path.parent == SOURCE / "assets":
        script = re.sub(r"'(assets/sprites/[^']+\.webp)'",
                        lambda asset: repr(data_url(SOURCE / asset[1])), script)
    return f"<script>\n{script}</script>"


def main():
    html = (SOURCE / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_stylesheet, html)
    html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
    license_text = (SOURCE / "assets/fonts/Nunito-LICENSE.txt").read_text(encoding="utf-8")
    html = html.replace("</head>", f"<!--\n{license_text}\n-->\n</head>")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()
