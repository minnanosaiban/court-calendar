"""天海訴訟の手作り Twitterカード（1200x630）。scripts/case_card/make_card.py と同じ配色・フォント。
使い方: python make_amagai_card.py <public/fontsのパス> <出力png>"""
import sys
from PIL import Image, ImageDraw, ImageFont

FONTS, OUT = sys.argv[1], sys.argv[2]
BG, PAPER, INK, RED, GRAY, FAINT, RING = "#f3f2ee", "#fcfbf6", "#221f1a", "#b93226", "#6b695f", "#a8a59a", "#dedbd3"
MIN_B = FONTS + "/ShipporiMincho-Bold.ttf"
GO_M = FONTS + "/ZenKakuGothicNew-Medium.ttf"
GO_R = FONTS + "/ZenKakuGothicNew-Regular.ttf"
F = lambda p, s: ImageFont.truetype(p, s)
SS = 2


def stamp(size):
    s = size * 3
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = int(s * 0.07)
    d.rounded_rectangle((w, w, s - w, s - w), radius=int(s * 0.2), outline=RED, width=w)
    d.text((s / 2, s * 0.52), "傍聴", font=F(MIN_B, int(s * 0.36)), fill=RED, anchor="mm")
    im = im.rotate(-4, resample=Image.BICUBIC, expand=False)
    return im.resize((size, size), Image.LANCZOS)


def text(img, xy, t, font, fill, anchor="la", spacing=0):
    d = ImageDraw.Draw(img)
    x, y = xy
    if not spacing:
        d.text(xy, t, font=font, fill=fill, anchor=anchor)
        return x + d.textlength(t, font=font)
    for ch in t:
        d.text((x, y), ch, font=font, fill=fill, anchor=anchor)
        x += d.textlength(ch, font=font) + spacing
    return x


def runs(img, xy, parts, font, anchor="ls"):
    """[(文字列, 色), ...] を横に並べる"""
    x, y = xy
    for t, col in parts:
        x = text(img, (x, y), t, font, col, anchor=anchor)
    return x


def label(img, xy, t, s):
    f = F(MIN_B, 34 * s)
    d0 = ImageDraw.Draw(img)
    pad_x, pad_y, sp = 22 * s, 10 * s, 4 * s
    tw = sum(d0.textlength(c, font=f) + sp for c in t) - sp
    w, h = int(tw + pad_x * 2), int(f.size + pad_y * 2)
    tile = Image.new("RGBA", (w + 20, h + 20), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    d.rounded_rectangle((10, 10, 10 + w, 10 + h), radius=8 * s, outline=RED, width=4 * s)
    text(tile, (10 + pad_x, 10 + h / 2), t, f, RED, anchor="lm", spacing=sp)
    tile = tile.rotate(3, resample=Image.BICUBIC, expand=True)
    img.paste(tile, xy, tile)


def main():
    W, H, s = 1200, 630, SS
    img = Image.new("RGBA", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)
    m = 40 * s
    d.rounded_rectangle((m, m, W * s - m, H * s - m), radius=28 * s, fill=PAPER, outline=RING, width=2 * s)
    L = m + 56 * s
    R = W * s - m - 56 * s
    B = H * s - m - 40 * s

    label(img, (L - 10, m + 30 * s), "判決の日", s)
    # 審級の流れ（右上・小さく）
    fl = F(GO_M, 24 * s)
    flow = [("一審 敗訴", FAINT), ("  →  ", FAINT), ("二審 逆転勝訴", FAINT), ("  →  ", FAINT),
            ("最高裁 差戻し", FAINT), ("  →  ", FAINT), ("差戻し審 判決", RED)]
    fw = sum(d.textlength(t, font=fl) for t, _ in flow)
    runs(img, (R - fw, m + 74 * s), flow, fl)

    # 事件名
    ft = F(MIN_B, 52 * s)
    y = m + 112 * s
    for line in ["天海訴訟 ― 六十五歳の朝、", "支援が消えた"]:
        text(img, (L, y), line, ft, INK)
        y += int(52 * s * 1.3)

    # ひとこと（事実のみ）
    fh = F(GO_M, 28 * s)
    y += 22 * s
    runs(img, (L, y + 28 * s), [("65歳の誕生日を境に、障害福祉サービスを", GRAY), ("すべて打ち切られた", RED), ("。", GRAY)], fh)

    # 日時：数字と時刻は大きく、月・日・曜日は小さく
    big, small = F(MIN_B, 88 * s), F(MIN_B, 44 * s)
    base = y + 138 * s
    x = L
    for t, fnt, gap in [("2026", small, 4), ("年", small, 18), ("12", big, 0), ("月", small, 8), ("11", big, 0),
                        ("日", small, 26), ("金曜日", small, 36), ("14:00", big, 0)]:
        d.text((x, base), t, font=fnt, fill=INK, anchor="ls")
        x += d.textlength(t, font=fnt) + gap * s

    # 場所・抽選・報告会
    fp = F(GO_M, 32 * s)
    y2 = base + 54 * s
    text(img, (L, y2), "東京高裁　差戻し審の判決言渡し", fp, GRAY, anchor="ls")
    fr = F(MIN_B, 34 * s)
    text(img, (L, y2 + 46 * s), "報告会あります", fr, RED, anchor="ls", spacing=3 * s)

    # 右下：ハンコ＋サイト名
    fb = F(MIN_B, 34 * s)
    name, sp = "応援傍聴ナビ", 3 * s
    tw = sum(d.textlength(c, font=fb) + sp for c in name) - sp
    ic, gap = 52 * s, 14 * s
    x0 = R - tw - gap - ic
    st = stamp(ic)
    img.paste(st, (int(x0), int(B - ic)), st)
    text(img, (x0 + ic + gap, B - ic / 2), name, fb, INK, anchor="lm", spacing=sp)

    img.convert("RGB").resize((W, H), Image.LANCZOS).save(OUT, optimize=True)


def main_square(out):
    """正方形版（1200x1200）。LINE・Slack等は小さく中央トリミングして出すので、文字を大きめに"""
    W = H = 1200
    s = SS
    img = Image.new("RGBA", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)
    m = 60 * s
    d.rounded_rectangle((m, m, W * s - m, H * s - m), radius=36 * s, fill=PAPER, outline=RING, width=2 * s)
    L = m + 72 * s
    R = W * s - m - 72 * s
    B = H * s - m - 60 * s

    label(img, (L - 10, m + 56 * s), "判決の日", int(s * 1.25))

    ft = F(MIN_B, 68 * s)
    y = m + 220 * s
    for line in ["天海訴訟 ― 六十五歳の朝、", "支援が消えた"]:
        text(img, (L, y), line, ft, INK)
        y += int(68 * s * 1.3)

    fh = F(GO_M, 36 * s)
    y += 30 * s
    runs(img, (L, y + 36 * s), [("65歳の誕生日を境に、", GRAY)], fh)
    runs(img, (L, y + 36 * s + 54 * s), [("障害福祉サービスを", GRAY), ("すべて打ち切られた", RED), ("。", GRAY)], fh)

    fl = F(GO_M, 28 * s)
    flow = [("一審 敗訴", FAINT), (" → ", FAINT), ("二審 逆転勝訴", FAINT), (" → ", FAINT),
            ("最高裁 差戻し", FAINT), (" → ", FAINT), ("差戻し審 判決", RED)]
    runs(img, (L, m + 172 * s), flow, fl)

    big, small = F(MIN_B, 120 * s), F(MIN_B, 56 * s)
    base = y + 300 * s
    x = L
    for t, fnt, gap in [("12", big, 0), ("月", small, 10), ("11", big, 0), ("日", small, 30), ("金曜日", small, 0)]:
        d.text((x, base), t, font=fnt, fill=INK, anchor="ls")
        x += d.textlength(t, font=fnt) + gap * s
    base2 = base + 130 * s
    x = L
    for t, fnt, gap in [("14:00", big, 24), ("開廷", small, 0)]:
        d.text((x, base2), t, font=fnt, fill=INK, anchor="ls")
        x += d.textlength(t, font=fnt) + gap * s
    text(img, (L, base - 140 * s), "2026年", F(MIN_B, 40 * s), GRAY, anchor="ls")

    fp = F(GO_M, 40 * s)
    y2 = base2 + 80 * s
    text(img, (L, y2), "東京高裁　差戻し審の判決言渡し", fp, GRAY, anchor="ls")
    text(img, (L, y2 + 66 * s), "報告会あります", F(MIN_B, 44 * s), RED, anchor="ls", spacing=4 * s)

    fb = F(MIN_B, 40 * s)
    name, sp = "応援傍聴ナビ", 4 * s
    tw = sum(d.textlength(c, font=fb) + sp for c in name) - sp
    ic, gap = 62 * s, 16 * s
    x0 = R - tw - gap - ic
    st = stamp(ic)
    img.paste(st, (int(x0), int(B - ic)), st)
    text(img, (x0 + ic + gap, B - ic / 2), name, fb, INK, anchor="lm", spacing=sp)

    img.convert("RGB").resize((W, H), Image.LANCZOS).save(out, optimize=True)


main()
if len(sys.argv) > 3:
    main_square(sys.argv[3])
