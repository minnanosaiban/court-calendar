# -*- coding: utf-8 -*-
"""
HTMLで書いたスライド（<名前>/slides.html、1枚=1920x1080の<section>）を、事件ページの写真欄に載せる
JPEG（1600x900）にする。国葬文書訴訟(cmvkzfy09n2wpl)のスライドと同じ型（C:/minnanosaiban/slides/Tansa）。
  python render_html_slides.py amagai
→ <名前>/slides.pdf と <名前>/out/pNN.jpg ができる。依存: Chrome、PyMuPDF(fitz)、Pillow。
"""
import os, subprocess, sys, io
import fitz
from PIL import Image

CHROME = r"C:/Program Files/Google/Chrome/Application/chrome.exe"
base = os.path.join(os.path.dirname(os.path.abspath(__file__)), sys.argv[1])
html, pdf, out = os.path.join(base, "slides.html"), os.path.join(base, "slides.pdf"), os.path.join(base, "out")
os.makedirs(out, exist_ok=True)
subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                "--print-to-pdf=" + pdf, "file:///" + html.replace(os.sep, "/")], check=True)
doc = fitz.open(pdf)
for i, pg in enumerate(doc, 1):
    pix = pg.get_pixmap(matrix=fitz.Matrix(1600 / pg.rect.width, 900 / pg.rect.height), alpha=False)
    im = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
    im.save(os.path.join(out, "p%02d.jpg" % i), "JPEG", quality=88, optimize=True)
print(len(doc), "pages ->", out)
