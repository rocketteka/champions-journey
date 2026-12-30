#!/usr/bin/env python3
"""Tile labelled images into one review sheet (the same look as the approved
Dimetrodon character and storyboard sheets: navy label bars, white bold text).

  python3 scripts/lesson-films/film/contact-sheet.py <out.jpg> --cols 2 --width 1100 "label=path.png" "label=path.png" ...

--width is the width of one tile; tiles keep their aspect ratio (padded to 16:9).
"""
import sys
from PIL import Image, ImageDraw, ImageFont

def main(argv):
    out = argv[0]
    cols, width = 2, 1100
    items = []
    i = 1
    while i < len(argv):
        a = argv[i]
        if a == '--cols': cols = int(argv[i + 1]); i += 2; continue
        if a == '--width': width = int(argv[i + 1]); i += 2; continue
        label, _, p = a.partition('=')
        items.append((label, p)); i += 1
    if not items: raise SystemExit('no images')
    height = round(width * 9 / 16)
    bar = round(width * 0.052)
    try: font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', round(bar * 0.62))
    except OSError: font = ImageFont.load_default()
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * width, rows * (height + bar)), (18, 40, 74))
    draw = ImageDraw.Draw(sheet)
    for n, (label, p) in enumerate(items):
        x, y = (n % cols) * width, (n // cols) * (height + bar)
        draw.text((x + round(bar * 0.3), y + round(bar * 0.16)), label, fill='white', font=font)
        try:
            im = Image.open(p).convert('RGB')
            im.thumbnail((width, height))
            tile = Image.new('RGB', (width, height), (232, 226, 220))
            tile.paste(im, ((width - im.width) // 2, (height - im.height) // 2))
        except (OSError, FileNotFoundError):
            tile = Image.new('RGB', (width, height), (120, 120, 120))
            ImageDraw.Draw(tile).text((20, 20), 'missing: ' + p, fill='white', font=font)
        sheet.paste(tile, (x, y + bar))
    sheet.save(out, quality=88)
    print(out, sheet.size)

if __name__ == '__main__':
    main(sys.argv[1:])
