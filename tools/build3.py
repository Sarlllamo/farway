"""Доп. ассеты: размытые колёса (машина, эвакуатор) и подъезд в салоне в проекции разворота."""
import sys, os, json, math, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
A = 'assets'
mode = sys.argv[1]

def rd(p): return cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32)
def wr(p, im, q=92): cv2.imwrite(p, np.clip(im, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])

def rot_blur(im, cx, cy, sx=1.0, steps=90):
    """размытие вращения вокруг (cx,cy); sx — сжатие по x (эллипс колеса)"""
    h, w = im.shape[:2]
    # растягиваем эллипс в круг
    S = np.array([[1 / sx, 0, cx - cx / sx], [0, 1, 0]], np.float32)
    big = cv2.warpAffine(im, S, (w, h), flags=cv2.INTER_LINEAR)
    pm = big.copy(); pm[:, :, :3] *= pm[:, :, 3:] / 255  # премультипликация
    acc = np.zeros_like(pm)
    for k in range(steps):
        M = cv2.getRotationMatrix2D((cx, cy), 360 * k / steps, 1)
        acc += cv2.warpAffine(pm, M, (w, h), flags=cv2.INTER_LINEAR)
    acc /= steps
    a = acc[:, :, 3:]
    acc[:, :, :3] = np.where(a > 1, acc[:, :, :3] / np.maximum(a, 1e-3) * 255, 0)
    Si = np.array([[sx, 0, cx - cx * sx], [0, 1, 0]], np.float32)
    return cv2.warpAffine(acc, Si, (w, h), flags=cv2.INTER_LINEAR)

if mode == 'blur':
    cm = json.load(open(f'{A}/car/meta.json')); ws = cm['wheelSprite']
    for e in cm['envs']:
        im = rd(f'{A}/car/wheel_{e}.webp')
        wr(f'{A}/car/wheel_{e}_blur.webp', rot_blur(im, ws['cx'], ws['cy']))
    tm = json.load(open(f'{A}/truck/meta.json'))
    for kind in ('front', 'rear'):
        im = rd(f'{A}/truck/wheel_{kind}_dusk.webp'); sp = tm['sprite_' + kind]
        al = im[:, :, 3] > 40
        ys, xs = np.nonzero(al)
        sx = (xs.max() - xs.min()) / max(1, (ys.max() - ys.min()))  # эллипс повёрнутого колеса
        cx, cy = (xs.max() + xs.min()) / 2, (ys.max() + ys.min()) / 2
        print(kind, 'ellipse', round(sx, 3), 'center', cx, cy, 'meta', sp['c'], sp['cy'])
        wr(f'{A}/truck/wheel_{kind}_dusk_blur.webp', rot_blur(im, cx, cy, sx=min(sx, 1)))
        tm['sprite_' + kind].update(c=float(cx), cy=float(cy))
    json.dump(tm, open(f'{A}/truck/meta.json', 'w'), indent=1)
    print('blur done')

if mode == 'arrive':
    import render as R
    cm = json.load(open(f'{A}/car/meta.json')); sp = cm['spin']
    SW, SH, SS, SG, D, EL = sp['w'], sp['h'], sp['scale'], sp['ground'], 16, 6
    wm = R.wheel_mask(-1)
    body, _ = R.render(90, EL, R.ENVS['studio'], SW, SH, SS, ss=2, persp=D, ground_y=SG, sel_fn=lambda: ~wm)
    R.save(f'{A}/car/arrive_body.webp', body, 90)
    a, b = math.radians(90), math.radians(EL)
    Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    Rw = Rx @ Ry
    wheels = []
    near = sorted([w for w in R.WHEELS if w['side'] == -1], key=lambda w: w['c'][2])
    for i, w in enumerate(near):
        v = Rw @ w['c']; f = D / (D - v[2])
        x, y, r = SW / 2 + v[0] * f * SS, SG - v[1] * f * SS, w['r'] * f * SS
        d = np.hypot(R.cen[:, 1] - w['c'][1], R.cen[:, 2] - w['c'][2]) < w['r'] * 1.05
        img, _ = R.render(90, EL, R.ENVS['studio'], SW, SH, SS, ss=3, persp=D, ground_y=SG, sel_fn=lambda: wm & d)
        rr = int(math.ceil(r + 3)); cx, cy = int(round(x)), int(round(y))
        crop = img[cy - rr:cy + rr, cx - rr:cx + rr]
        R.save(f'{A}/car/arrive_wheel{i}.webp', crop, 92)
        wr(f'{A}/car/arrive_wheel{i}_blur.webp', rot_blur(crop.astype(np.float32)[:, :, [2, 1, 0, 3]] if False else cv2.imread(f'{A}/car/arrive_wheel{i}.webp', cv2.IMREAD_UNCHANGED).astype(np.float32), x - (cx - rr), y - (cy - rr)))
        wheels.append({'x': x, 'y': y, 'r': r, 'size': 2 * rr, 'cx': x - (cx - rr), 'cy': y - (cy - rr)})
    cm['arrive'] = {'wheels': wheels}
    json.dump(cm, open(f'{A}/car/meta.json', 'w'), indent=1)
    print(wheels)
