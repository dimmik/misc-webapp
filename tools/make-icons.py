#!/usr/bin/env python3
"""Рисует PNG-значки корня и приложений (нужны Pillow и шрифт Liberation Serif): python3 tools/make-icons.py"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs')
S = 1024


def speedread(k=1.0):
    im = Image.new('RGB', (S, S), (243, 240, 229))
    d = ImageDraw.Draw(im)
    c = S / 2
    line, ax = (150, 144, 122), c - 20 * k
    for sgn in (-1, 1):
        y = c + sgn * 300 * k
        d.rectangle([0, y - 14 * k, S, y + 14 * k], fill=line)
        y2 = y - sgn * 110 * k
        d.rectangle([ax - 14 * k, min(y, y2), ax + 14 * k, max(y, y2)], fill=line)
    f = ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf', int(400 * k))
    wc, we, wl = (d.textlength(t, font=f) for t in 'Чел')
    x, y = ax - we / 2 - wc, c + 125 * k
    for t, col, dx in (('Ч', (20, 18, 16), 0), ('е', (180, 40, 52), wc), ('л', (20, 18, 16), wc + we)):
        d.text((x + dx, y), t, font=f, fill=col, anchor='ls')
    return im


def root(k=1.0):
    im = Image.new('RGB', (S, S), (43, 106, 143))
    d = ImageDraw.Draw(im)
    for i, col in enumerate([(255, 255, 255), (178, 214, 232), (178, 214, 232), (240, 190, 90)]):
        x = S / 2 + (-300 + 320 * (i % 2)) * k
        y = S / 2 + (-300 + 320 * (i // 2)) * k
        d.rounded_rectangle([x, y, x + 280 * k, y + 280 * k], radius=int(64 * k), fill=col)
    return im


def save(draw, folder):
    os.makedirs(folder, exist_ok=True)
    for name, k, n in (('icon-192', 1, 192), ('icon-512', 1, 512), ('apple-touch-icon', 1, 180), ('icon-maskable-512', .75, 512)):
        draw(k).resize((n, n), Image.LANCZOS).save(os.path.join(folder, name + '.png'))


save(speedread, os.path.join(ROOT, 'speedread', 'icons'))
save(root, os.path.join(ROOT, 'icons'))
