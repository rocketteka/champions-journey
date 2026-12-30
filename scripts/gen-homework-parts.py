#!/usr/bin/env python3
"""
Домашние детали к урокам «Мир динозавров» — то, что ребёнок печатает дома.

    python3 scripts/gen-homework-parts.py && npm run parts

Кладёт STL в public/parts/dino-*.stl; манифест потом пересобирает scan-parts,
имена и подписи он берёт из старого манифеста и не затирает.

Как это устроено и почему именно так.

**Силуэт растром, а не кривыми.** Фигурки — плоские силуэты 4 мм толщиной
(солнце, пальма, рыба…), печатаются лёжа, без поддержек, за 20–40 минут.
Собирать такой силуэт из кругов и капсул удобно, если их можно складывать
(объединять). Без shapely объединение контуров — это отдельная библиотека,
которой здесь нет. Поэтому силуэт рисуется в битовую карту с шагом 0.2 мм
(круг — это просто «точки ближе радиуса»), потом обводится по границе,
контур упрощается до долей миллиметра и выдавливается в объём. Ступеньки в
0.2 мм после упрощения меньше слоя печати, их не видно.

**У каждой фигурки один и тот же хвостик снизу — 20×6 мм.** Он входит в
щель общей подставки `dino-stand`, которую печатают один раз на первом уроке.
Так фигурка стоит на столе перед датчиком сама, а не в руке у ребёнка, и её
можно поставить на нужном расстоянии и уйти смотреть, что сделает робот.

**Высота фигурок — по датчику робота.** Датчик у каждого динозавра стоит на
своей высоте (у зауропода в голове на длинной шее, у т-рекса в высокой
голове, у мейолании у самой земли), и фигурка ниже луча датчика просто не
будет замечена. Высота считалась по моделям в public/models: расстояние от
пола до датчика, плюс 10 мм подставки. Числа — в комментарии у каждой
фигурки. Датчик расстояния видит конус, а не точку, поэтому ±15 мм не важны.

Объёмные детали (подставка, горка, валун) собираются напрямую, без растра.
Голова Дино-X садится на пластину 2×6 из того же каталога (`plate-2x6-grip`):
пластина цепляется на шипы хаба, голова стоит на пластине. В одном STL это
две пересекающиеся оболочки — слайсер объединяет их сам.
"""
import math
import os
import struct
import sys

import numpy as np

RES = 0.2          # мм на клетку растра
THICK = 4.0        # толщина плоской фигурки
RELIEF = 1.2       # высота рельефа (глаз, спираль) над фигуркой
TAB_W, TAB_H = 20.0, 6.0   # хвостик под щель подставки
STAND_H, STAND_SLOT = 10.0, 4.6

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'parts')


# --------------------------------------------------------------------- растр

class Mask:
    """Битовая карта в миллиметрах. Все фигуры складываются (или вырезаются)."""

    def __init__(self, w, h, x0=None, y0=-TAB_H - 1):
        self.x0 = -w / 2 if x0 is None else x0
        self.y0 = y0
        self.nx = int(round(w / RES))
        self.ny = int(round(h / RES))
        ys, xs = np.mgrid[0:self.ny, 0:self.nx]
        self.X = self.x0 + (xs + 0.5) * RES
        self.Y = self.y0 + (ys + 0.5) * RES
        self.m = np.zeros((self.ny, self.nx), bool)

    def _put(self, sel, cut):
        if cut:
            self.m &= ~sel
        else:
            self.m |= sel

    def circle(self, cx, cy, r, cut=False):
        self._put((self.X - cx) ** 2 + (self.Y - cy) ** 2 <= r * r, cut)

    def ellipse(self, cx, cy, rx, ry, deg=0.0, cut=False):
        a = math.radians(deg)
        dx, dy = self.X - cx, self.Y - cy
        u = dx * math.cos(a) + dy * math.sin(a)
        v = -dx * math.sin(a) + dy * math.cos(a)
        self._put((u / rx) ** 2 + (v / ry) ** 2 <= 1, cut)

    def rect(self, x0, y0, x1, y1, cut=False):
        sel = (self.X >= min(x0, x1)) & (self.X <= max(x0, x1)) & (self.Y >= min(y0, y1)) & (self.Y <= max(y0, y1))
        self._put(sel, cut)

    def capsule(self, p0, p1, r, cut=False):
        (xa, ya), (xb, yb) = p0, p1
        dx, dy = xb - xa, yb - ya
        l2 = dx * dx + dy * dy or 1e-9
        t = np.clip(((self.X - xa) * dx + (self.Y - ya) * dy) / l2, 0, 1)
        px, py = xa + t * dx, ya + t * dy
        self._put((self.X - px) ** 2 + (self.Y - py) ** 2 <= r * r, cut)

    def taper(self, p0, r0, p1, r1, steps=12, cut=False):
        """Сужающаяся палка: цепочка капсул с радиусом от r0 до r1."""
        for i in range(steps):
            t0, t1 = i / steps, (i + 1) / steps
            a = (p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0)
            b = (p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1)
            self.capsule(a, b, r0 + (r1 - r0) * (t0 + t1) / 2, cut)

    def poly(self, pts, cut=False):
        inside = np.zeros_like(self.m)
        n = len(pts)
        for i in range(n):
            (xa, ya), (xb, yb) = pts[i], pts[(i + 1) % n]
            if yb == ya:
                continue
            cond = (ya > self.Y) != (yb > self.Y)
            xint = xa + (self.Y - ya) * (xb - xa) / (yb - ya)
            inside ^= cond & (self.X < xint)
        self._put(inside, cut)

    def tab(self):
        """Хвостик под щель подставки. Ставится в самом конце, поверх всего."""
        self.rect(-TAB_W / 2, -TAB_H, TAB_W / 2, 0.6)


# ------------------------------------------------------------------- контур

def outline(mask: Mask):
    """Внешний контур самого большого пятна, в миллиметрах, против часовой."""
    m = np.pad(mask.m, 1)
    filled = np.argwhere(m)
    edges = {}

    def add(a, b):
        edges.setdefault(a, []).append(b)

    # Рёбра клеток, за которыми пусто. Заполненное всегда слева от направления
    # обхода, тогда внешний контур получается против часовой стрелки.
    for i, j in filled:
        if not m[i - 1, j]:
            add((j, i), (j + 1, i))
        if not m[i, j + 1]:
            add((j + 1, i), (j + 1, i + 1))
        if not m[i + 1, j]:
            add((j + 1, i + 1), (j, i + 1))
        if not m[i, j - 1]:
            add((j, i + 1), (j, i))

    loops = []
    while edges:
        start = next(iter(edges))
        loop = [start]
        cur = start
        prev_dir = None
        while True:
            outs = edges.get(cur)
            if not outs:
                break
            if len(outs) == 1 or prev_dir is None:
                nxt = outs.pop(0)
            else:
                # В точке касания двух пятен уходим в самый левый поворот —
                # так контур остаётся границей одного пятна.
                def turn(p):
                    d = (p[0] - cur[0], p[1] - cur[1])
                    return prev_dir[0] * d[1] - prev_dir[1] * d[0]
                outs.sort(key=turn, reverse=True)
                nxt = outs.pop(0)
            if not outs:
                del edges[cur]
            prev_dir = (nxt[0] - cur[0], nxt[1] - cur[1])
            cur = nxt
            if cur == start:
                break
            loop.append(cur)
        if len(loop) >= 4:
            loops.append(loop)

    def area(loop):
        s = 0.0
        for k in range(len(loop)):
            (xa, ya), (xb, yb) = loop[k], loop[(k + 1) % len(loop)]
            s += xa * yb - xb * ya
        return s / 2

    loops = [l for l in loops if area(l) > 0]  # дырки идут по часовой — выбрасываем
    if not loops:
        raise SystemExit('пустая маска')
    best = max(loops, key=area)
    pts = [((x - 1) * RES + mask.x0, (y - 1) * RES + mask.y0) for x, y in best]
    return simplify(pts, 0.28)


def simplify(pts, tol):
    """Дуглас–Пекер по замкнутому контуру: разрезаем в двух самых далёких точках."""
    pts = np.array(pts, float)
    n = len(pts)
    i0 = 0
    i1 = int(np.argmax(((pts - pts[0]) ** 2).sum(1)))
    a = dp(pts[i0:i1 + 1], tol)
    b = dp(np.vstack([pts[i1:], pts[:1]]), tol)
    out = np.vstack([a[:-1], b[:-1]])
    # Совпадающие соседи после склейки — убрать.
    keep = [0]
    for k in range(1, len(out)):
        if np.hypot(*(out[k] - out[keep[-1]])) > 1e-6:
            keep.append(k)
    return out[keep]


def dp(pts, tol):
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    ab = b - a
    l2 = ab @ ab
    if l2 == 0:
        d = np.hypot(*(pts - a).T)
    else:
        t = np.clip(((pts - a) @ ab) / l2, 0, 1)
        proj = a + t[:, None] * ab
        d = np.hypot(*(pts - proj).T)
    k = int(np.argmax(d))
    if d[k] > tol:
        left = dp(pts[:k + 1], tol)
        right = dp(pts[k:], tol)
        return np.vstack([left[:-1], right])
    return np.array([a, b])


# ------------------------------------------------------------ триангуляция

def triangulate(poly):
    """Отрезание ушей. Полигон простой, без дырок, против часовой."""
    pts = [tuple(p) for p in poly]
    if signed_area(pts) < 0:
        pts.reverse()
    idx = list(range(len(pts)))
    tris = []

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    def inside(p, a, b, c):
        return cross(a, b, p) >= -1e-9 and cross(b, c, p) >= -1e-9 and cross(c, a, p) >= -1e-9

    guard = 0
    while len(idx) > 3 and guard < 100000:
        guard += 1
        found = False
        n = len(idx)
        for k in range(n):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % n]
            a, b, c = pts[i], pts[j], pts[l]
            if cross(a, b, c) <= 1e-9:
                continue
            ok = True
            for o in idx:
                if o in (i, j, l):
                    continue
                if inside(pts[o], a, b, c):
                    ok = False
                    break
            if ok:
                tris.append((a, b, c))
                idx.pop(k)
                found = True
                break
        if not found:
            # Вырожденный случай (коллинеарные точки): убираем самую «плоскую».
            n = len(idx)
            flat = min(range(n), key=lambda k: abs(cross(pts[idx[k - 1]], pts[idx[k]], pts[idx[(k + 1) % n]])))
            idx.pop(flat)
    if len(idx) == 3:
        tris.append((pts[idx[0]], pts[idx[1]], pts[idx[2]]))
    return tris


def signed_area(pts):
    s = 0.0
    for k in range(len(pts)):
        (xa, ya), (xb, yb) = pts[k], pts[(k + 1) % len(pts)]
        s += xa * yb - xb * ya
    return s / 2


# ----------------------------------------------------------------- объём

def extrude(poly, z0, z1):
    """Выдавить полигон (против часовой) от z0 до z1. Нормали наружу."""
    pts = [tuple(p) for p in poly]
    if signed_area(pts) < 0:
        pts.reverse()
    out = []
    for a, b, c in triangulate(pts):
        out.append(((a[0], a[1], z1), (b[0], b[1], z1), (c[0], c[1], z1)))
        out.append(((a[0], a[1], z0), (c[0], c[1], z0), (b[0], b[1], z0)))
    n = len(pts)
    for k in range(n):
        p, q = pts[k], pts[(k + 1) % n]
        p0, p1 = (p[0], p[1], z0), (p[0], p[1], z1)
        q0, q1 = (q[0], q[1], z0), (q[0], q[1], z1)
        out.append((p0, q0, q1))
        out.append((p0, q1, p1))
    return out


def remap(tris, order, flip=False):
    """Переставить оси: order — откуда брать x, y, z. flip — если перестановка нечётная."""
    out = []
    for tri in tris:
        t = [tuple(v[i] for i in order) for v in tri]
        out.append((t[0], t[2], t[1]) if flip else tuple(t))
    return out


def translate(tris, dx=0.0, dy=0.0, dz=0.0):
    return [tuple((v[0] + dx, v[1] + dy, v[2] + dz) for v in tri) for tri in tris]


def write_stl(path, tris):
    with open(path, 'wb') as f:
        f.write(b'CJ homework part'.ljust(80, b'\0'))
        f.write(struct.pack('<I', len(tris)))
        for a, b, c in tris:
            a, b, c = np.array(a), np.array(b), np.array(c)
            n = np.cross(b - a, c - a)
            l = np.linalg.norm(n)
            n = n / l if l > 0 else n
            f.write(struct.pack('<3f', *n))
            f.write(struct.pack('<9f', *a, *b, *c))
            f.write(struct.pack('<H', 0))


def read_stl(path):
    data = open(path, 'rb').read()
    n = struct.unpack('<I', data[80:84])[0]
    arr = np.frombuffer(data[84:84 + n * 50], dtype=np.dtype([('n', '<3f4'), ('v', '<9f4'), ('a', '<u2')]))
    v = arr['v'].reshape(-1, 3, 3)
    return [tuple(tuple(map(float, p)) for p in tri) for tri in v]


def volume(tris):
    s = 0.0
    for a, b, c in tris:
        s += np.dot(a, np.cross(b, c))
    return s / 6


def bbox(tris):
    v = np.array(tris).reshape(-1, 3)
    return v.min(0), v.max(0)


# --------------------------------------------------------------- фигурки

def flat(mask: Mask, relief: Mask | None = None):
    """Плоская фигурка: силуэт 4 мм, сверху — рельеф, если есть."""
    tris = extrude(outline(mask), 0, THICK)
    if relief is not None and relief.m.any():
        tris += extrude(outline(relief), THICK, THICK + RELIEF)
    return tris


def sun():
    """Диметродон: датчик в голове, ~51 мм от пола. Центр солнца — 44 + 10 мм подставки."""
    m = Mask(84, 96)
    m.rect(-12, 0, 12, 10)
    m.capsule((0, 8), (0, 24), 4)
    cx, cy = 0, 46
    m.circle(cx, cy, 20)
    for k in range(12):
        a = math.radians(k * 30)
        b = math.radians(k * 30 + 12)
        c = math.radians(k * 30 - 12)
        m.poly([(cx + 18 * math.cos(b), cy + 18 * math.sin(b)),
                (cx + 33 * math.cos(a), cy + 33 * math.sin(a)),
                (cx + 18 * math.cos(c), cy + 18 * math.sin(c))])
    m.tab()
    r = Mask(84, 96)
    r.circle(-7, 50, 2.4)
    r.circle(7, 50, 2.4)
    for k in range(8):
        t0, t1 = math.pi * (1.15 + 0.7 * k / 8), math.pi * (1.15 + 0.7 * (k + 1) / 8)
        r.capsule((cx + 10 * math.cos(t0), cy + 10 * math.sin(t0)), (cx + 10 * math.cos(t1), cy + 10 * math.sin(t1)), 1.3)
    return flat(m, r)


def palm():
    """Зауропод: датчик в голове на шее, ~85 мм от пола. Крона на 70–90 мм."""
    m = Mask(96, 110)
    m.rect(-14, 0, 14, 8)
    m.taper((0, 6), 5.0, (6, 66), 3.4)
    top = (6, 66)
    for deg in (200, 165, 130, 95, 60, 25, -5):
        a = math.radians(deg)
        m.ellipse(top[0] + 22 * math.cos(a), top[1] + 22 * math.sin(a) * 0.85, 24, 5.2, deg)
    for dx, dy in ((-4, 62), (4, 61), (0, 58)):
        m.circle(top[0] + dx, dy, 3.6)
    m.tab()
    return flat(m)


def ammonite():
    """Плезиозавр: датчик на спине у основания шеи, ~54 мм от пола. Ракушка на 26–74 мм."""
    m = Mask(96, 84)
    m.rect(-14, 0, 14, 8)
    cx, cy = 4, 42
    m.circle(cx, cy, 24)
    m.ellipse(cx - 24, cy - 10, 15, 9, -30)
    for k, (dx, dy) in enumerate(((-34, 22), (-38, 18), (-40, 12), (-36, 8))):
        m.taper((cx - 24, cy - 10), 3.2, (dx, dy), 1.4)
    m.capsule((0, 6), (2, 20), 5)
    m.tab()
    r = Mask(96, 84)
    prev = None
    for k in range(0, 121):
        t = k / 120 * 4 * math.pi
        rad = 2.5 + 4.6 * t / math.pi
        p = (cx + rad * math.cos(t), cy + rad * math.sin(t))
        if prev:
            r.capsule(prev, p, 1.2)
        prev = p
    return flat(m, r)


def allosaurus():
    """Стегозавр: датчик в голове, ~69 мм от пола. Хищник ростом до 76 мм, тело на 30–60."""
    m = Mask(110, 90)
    m.rect(-18, 0, 18, 6)
    m.ellipse(-2, 34, 26, 13, 5)
    m.taper((-22, 36), 6, (-52, 26), 2.2)
    m.capsule((10, 40), (22, 56), 5.5)
    m.ellipse(28, 60, 15, 8, 8)
    m.poly([(30, 58), (46, 60), (46, 52), (32, 53)], cut=True)   # пасть
    for x in (33, 37, 41):
        m.poly([(x - 1.5, 60), (x + 1.5, 60), (x, 55.5)])           # зубы
    m.taper((0, 28), 5.5, (-6, 6), 4)
    m.taper((10, 28), 5.5, (12, 6), 4)
    m.rect(-12, 0, 2, 6)
    m.rect(6, 0, 20, 6)
    m.capsule((14, 38), (20, 30), 2.2)                            # лапка
    m.tab()
    r = Mask(110, 90)
    r.circle(26, 62, 2)
    return flat(m, r)


def fish():
    """Птеранодон: датчик в голове, ~54 мм от пола. Рыба выпрыгивает: тело на 38–70 мм."""
    m = Mask(96, 86)
    m.rect(-16, 0, 16, 8)
    for x in (-12, 0, 12):
        m.circle(x, 8, 9)
    m.taper((-10, 14), 3.5, (-8, 36), 2.2)                        # струя
    m.ellipse(2, 48, 22, 11, 35)
    m.poly([(-14, 30), (-26, 24), (-22, 38), (-24, 46), (-12, 40)])  # хвост
    m.poly([(0, 58), (6, 70), (14, 62)])                           # спинной плавник
    m.tab()
    r = Mask(96, 86)
    r.circle(16, 58, 2.4)
    return flat(m, r)


def flower():
    """Меганевра: датчик в голове, ~47 мм от пола. Цветок на 30–60 мм."""
    m = Mask(84, 76)
    m.poly([(-13, 0), (13, 0), (10, 10), (-10, 10)])                # горшок
    m.capsule((0, 8), (0, 30), 2.6)
    m.ellipse(8, 18, 9, 3.6, 35)
    m.ellipse(-7, 14, 8, 3.2, 145)
    cx, cy = 0, 42
    for k in range(8):
        a = k * 45
        m.ellipse(cx + 12 * math.cos(math.radians(a)), cy + 12 * math.sin(math.radians(a)), 10, 5.4, a)
    m.circle(cx, cy, 8)
    m.tab()
    r = Mask(84, 76)
    r.circle(cx, cy, 5.5)
    return flat(m, r)


def megalania():
    """Мейолания: датчик в голове у земли, ~60 мм от пола. Ящер: тело на 32–52, голова до 62."""
    s = 1.15
    m = Mask(130, 70)
    m.rect(-30, 0, 30, 6)
    m.ellipse(0, 30 * s, 27 * s, 9.5 * s, 3)
    m.taper((-24 * s, 28 * s), 5 * s, (-60, 10), 1.5)
    m.capsule((18 * s, 32 * s), (30 * s, 37 * s), 5 * s)
    m.ellipse(37 * s, 38 * s, 12 * s, 6 * s, 15)
    for (x0, x1) in ((-18, -24), (-8, -3), (8, 5), (18, 24)):
        m.taper((x0 * s, 24 * s), 3.8, (x1, 4), 3)
    m.rect(-30, 0, -18, 6)
    m.rect(-8, 0, 2, 6)
    m.rect(0, 0, 10, 6)
    m.rect(18, 0, 30, 6)
    m.tab()
    r = Mask(130, 70)
    r.circle(40 * s, 40 * s, 1.9)
    return flat(m, r)


def bone():
    """Тираннозавр: датчик в голове высоко, ~99 мм от пола. Кость стоймя, верх на 100 мм."""
    m = Mask(60, 100)
    m.rect(-16, 0, 16, 6)
    m.capsule((0, 8), (0, 82), 6)
    for y in (12, 82):
        m.circle(-7, y, 8)
        m.circle(7, y, 8)
    m.tab()
    return flat(m)


def dino_x_head():
    """Дино-X: без датчиков и без головы. Голова стоит на пластине 2×6, пластина — на хабе."""
    m = Mask(64, 60, y0=-2)
    m.poly([(-22, 2), (-25, 20), (-17, 34), (-2, 39), (12, 35), (26, 27), (30, 16), (22, 12), (18, 9), (26, 5), (14, 1), (-6, 1)])
    m.poly([(10, 15), (31, 13), (31, 8), (12, 8)], cut=True)     # открытая пасть
    for x in (14, 19, 24):
        m.poly([(x - 1.6, 15), (x + 1.6, 15), (x, 10.5)])          # зубы сверху
    m.poly([(-10, 33), (-5, 54), (2, 36)])                        # гребень
    m.poly([(-1, 36), (4, 50), (10, 34)])
    m.rect(-12, -1.5, 12, 4)                                      # опора, уходит в пластину
    r = Mask(64, 60, y0=-2)
    r.circle(-2, 25, 2.6)
    head = flat(m, r)
    # Силуэт нарисован в XY, толщина по Z. Ставим стоймя: XY → XZ, толщина по Y.
    head = remap(head, (0, 2, 1), flip=True)
    head = translate(head, dy=THICK / 2)
    plate = read_stl(os.path.join(OUT, 'plate-2x6-grip.stl'))
    return plate + head


# ------------------------------------------------------------- объёмные

def stand():
    """Подставка: брусок 44×16×10 со щелью 4.6 под хвостик фигурки."""
    w, d, h = 44.0, 16.0, STAND_H
    s = STAND_SLOT / 2
    profile = [(-d / 2, 0), (d / 2, 0), (d / 2, h), (s, h), (s, h - TAB_H), (-s, h - TAB_H), (-s, h), (-d / 2, h)]
    tris = extrude(profile, -w / 2, w / 2)     # профиль в (y, z), длина по x
    return remap(tris, (2, 0, 1))              # (u, v, w) → (w, u, v): чётная перестановка


def ramp():
    """Паразауролоф: горка 70 мм шириной, 90 длиной, 22 высотой, наверху площадка 12 мм."""
    profile = [(0, 0), (90, 0), (90, 22), (78, 22)]
    tris = extrude(profile, -35, 35)          # профиль в (x, z), ширина по y
    return remap(tris, (0, 2, 1), flip=True)


def rock():
    """Трицератопс: валун — низкополигональный купол с плоским дном, ~46 мм."""
    rng = np.random.default_rng(7)
    r, h, rings, segs = 23.0, 19.0, 6, 11
    top = (0.0, 0.0, h * 1.04)
    ring = []
    for k in range(1, rings + 1):
        phi = k / rings * math.pi / 2
        row = []
        for s_ in range(segs):
            th = s_ / segs * 2 * math.pi + (k % 2) * math.pi / segs
            j = 1 + 0.11 * rng.uniform(-1, 1)
            z = 0.0 if k == rings else h * math.cos(phi) * j
            row.append((r * math.sin(phi) * math.cos(th) * j, r * math.sin(phi) * math.sin(th) * j, z))
        ring.append(row)
    tris = []
    for s_ in range(segs):
        tris.append((top, ring[0][s_], ring[0][(s_ + 1) % segs]))
    for k in range(rings - 1):
        up, lo = ring[k], ring[k + 1]
        for s_ in range(segs):
            a, b = up[s_], up[(s_ + 1) % segs]
            d, c = lo[s_], lo[(s_ + 1) % segs]
            tris.append((a, d, b))
            tris.append((b, d, c))
    bottom = ring[-1]
    for s_ in range(segs):
        tris.append(((0.0, 0.0, 0.0), bottom[(s_ + 1) % segs], bottom[s_]))
    return tris


PARTS = {
    'dino-stand': stand,
    'dino-sun': sun,
    'dino-palm': palm,
    'dino-ammonite': ammonite,
    'dino-allosaurus': allosaurus,
    'dino-fish': fish,
    'dino-ramp': ramp,
    'dino-flower': flower,
    'dino-rock': rock,
    'dino-megalania': megalania,
    'dino-bone': bone,
    'dino-x-head': dino_x_head,
}


def main():
    wanted = sys.argv[1:] or list(PARTS)
    for name in wanted:
        tris = PARTS[name]()
        path = os.path.join(OUT, f'{name}.stl')
        write_stl(path, tris)
        lo, hi = bbox(tris)
        size = hi - lo
        print(f'{name:16s} {len(tris):6d} тр.  {size[0]:5.1f} × {size[1]:5.1f} × {size[2]:5.1f} мм  {volume(tris) / 1000:5.1f} см³')


if __name__ == '__main__':
    main()
