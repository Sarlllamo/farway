# Машина: MODEL=car.glb python tools/build_assets.py
"""Софтверный рендерер GLB -> PNG/WebP со спрайтами для сайта.
Z-буфер, интерполяция нормалей/UV, отражения окружения (studio/night/day/sunset),
лак на кузове (clearcoat), стекло поверх, эмиссия фар.
"""
import numpy as np, cv2, json, sys, math, time
from gl import load, acc, instances

import os
j, B = load(os.environ.get('MODEL', 'model.glb'))

# ---------- текстуры ----------
TEX = []
for im in j['images']:
    bv = j['bufferViews'][im['bufferView']]
    raw = np.frombuffer(B, np.uint8, bv['byteLength'], bv.get('byteOffset', 0))
    t = cv2.imdecode(raw, cv2.IMREAD_UNCHANGED)
    if t.ndim == 2: t = cv2.cvtColor(t, cv2.COLOR_GRAY2BGR)
    t = t[:, :, :3][:, :, ::-1].astype(np.float32) / 255.0  # RGB
    TEX.append(t)

MATS = []
for m in j['materials']:
    p = m.get('pbrMetallicRoughness', {})
    ext = m.get('extensions', {})
    es = ext.get('KHR_materials_emissive_strength', {}).get('emissiveStrength', 1.0)
    MATS.append(dict(
        name=m['name'],
        bc=np.array(p.get('baseColorFactor', [1, 1, 1, 1]), np.float32),
        tex=(j['textures'][p['baseColorTexture']['index']]['source'] if 'baseColorTexture' in p else None),
        met=p.get('metallicFactor', 1.0) if p.get('metallicFactor') is not None else 1.0,
        rough=p.get('roughnessFactor', 1.0) if p.get('roughnessFactor') is not None else 1.0,
        em=np.array(m.get('emissiveFactor', [0, 0, 0]), np.float32) * es,
        blend=m.get('alphaMode') == 'BLEND',
    ))
MI = {m['name']: i for i, m in enumerate(MATS)}

# ---------- геометрия ----------
P, N, UV, MAT, NODE = [], [], [], [], []
for ni, mi, M in instances(j):
    R = M[:3, :3]; Ninv = np.linalg.inv(R).T
    for pr in j['meshes'][mi]['primitives']:
        pos = acc(j, B, pr['attributes']['POSITION']).astype(np.float64)
        pos = pos @ R.T + M[:3, 3]
        nrm = acc(j, B, pr['attributes']['NORMAL']).astype(np.float64) @ Ninv.T if 'NORMAL' in pr['attributes'] else None
        uv = acc(j, B, pr['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in pr['attributes'] else np.zeros((len(pos), 2))
        idx = acc(j, B, pr['indices']).ravel() if 'indices' in pr else np.arange(len(pos))
        tri = idx.reshape(-1, 3)
        tp = pos[tri]
        if nrm is None:
            fn = np.cross(tp[:, 1] - tp[:, 0], tp[:, 2] - tp[:, 0]); tn = np.repeat(fn[:, None], 3, 1)
        else: tn = nrm[tri]
        P.append(tp); N.append(tn); UV.append(uv[tri]); MAT.append(np.full(len(tri), pr['material'])); NODE.append(np.full(len(tri), ni))
P = np.concatenate(P); N = np.concatenate(N); UV = np.concatenate(UV).astype(np.float32); MAT = np.concatenate(MAT); NODE = np.concatenate(NODE)
N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
# нормируем: длина машины = 5.15 условных метра, низ на y=0, центр по x/z
lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
ext = hi - lo
LONG = int(np.argmax([ext[0], -1, ext[2]]))  # ось длины
k = 5.15 / ext[LONG]
ctr = (lo + hi) / 2; ctr[1] = lo[1]
P = (P - ctr) * k
if LONG == 0:  # приводим к длине по z
    P = P[..., [2, 1, 0]]; N = N[..., [2, 1, 0]]
# где перед? по передним фарам
fz = P[MAT == MI['Front_Lights_emissive']].reshape(-1, 3)[:, 2].mean()
if fz < 0:
    P[..., 2] *= -1; P[..., 0] *= -1; N[..., 2] *= -1; N[..., 0] *= -1
print('tris', len(P), 'size', (P.reshape(-1, 3).max(0) - P.reshape(-1, 3).min(0)).round(2))

# ---------- колёса ----------
cen = P.mean(1)
tire = MAT == MI['baked_Tire']
tc = cen[tire]
WHEELS = []
for sx in (-1, 1):
    for sz in (-1, 1):
        sel = tire.copy(); sel[tire] = (np.sign(tc[:, 0]) == sx) & (np.sign(tc[:, 2]) == sz)
        v = P[sel].reshape(-1, 3)
        c = (v.min(0) + v.max(0)) / 2
        r = (v[:, 1].max() - v[:, 1].min()) / 2
        WHEELS.append(dict(side=sx, front=sz > 0, c=c, r=r, xin=v[:, 0].min(), xout=v[:, 0].max()))
for w in WHEELS: print('wheel', w['side'], 'front' if w['front'] else 'rear', w['c'].round(3), round(w['r'], 3))
ROT_MATS = {MI[n] for n in ['baked_Tire', 'MEtal_R', 'Chome_R', 'Chrome_S', 'Koleso_tormoz_disk_mat']}

def wheel_mask(side):
    """треугольники вращающихся частей колёс на стороне side (шина+диск+гайки)"""
    m = np.zeros(len(P), bool)
    rot = np.isin(MAT, list(ROT_MATS))
    for w in WHEELS:
        if w['side'] != side: continue
        d = np.hypot(cen[:, 1] - w['c'][1], cen[:, 2] - w['c'][2])
        if side < 0: xs = cen[:, 0] < (w['c'][0] + 0.02)
        else: xs = cen[:, 0] > (w['c'][0] - 0.02)
        m |= rot & (d < w['r'] * 1.02) & xs
    return m

XRAY = False
PAINT = [.012, .013, .017]  # глубокий чёрный металлик
# ---------- окружение ----------
ENVS = {
    'cool':   dict(zen=(.02, .025, .04), hor=(.35, .42, .55), gnd=(.012, .014, .02), box=(3.4, 3.8, 4.6), boxy=(.4, .8), line=(1.2, 1.4, 1.7), key=(.9, 1.0, 1.15), amb=.2),
    'sodium': dict(zen=(.03, .02, .015), hor=(1.0, .55, .22), gnd=(.02, .012, .008), box=(2.6, 1.5, .6), boxy=(.3, .65), line=(1.9, 1.0, .4), key=(1.1, .65, .3), amb=.22),
    'led':    dict(zen=(.04, .05, .07), hor=(.5, .56, .66), gnd=(.03, .03, .035), box=(4.5, 4.7, 5.0), boxy=(.55, .95), line=(1.3, 1.4, 1.6), key=(1.1, 1.12, 1.2), amb=.25),
    'dusk':   dict(zen=(.05, .06, .16), hor=(1.0, .5, .38), gnd=(.02, .02, .03), box=(.9, 1.0, 1.6), boxy=(.3, .6), line=(1.8, .9, .65), key=(.9, .7, .6), amb=.22),
    'studio': dict(zen=(.02, .02, .025), hor=(.55, .42, .32), gnd=(.015, .015, .02), box=(5.0, 4.8, 4.5), boxy=(.35, .75), line=(1.6, 1.4, 1.2), key=(1.2, 1.15, 1.1), amb=.25),
    'night':  dict(zen=(.03, .03, .09), hor=(1.1, .3, .75), gnd=(.01, .01, .025), box=(.6, 1.6, 2.4), boxy=(.3, .55), line=(1.8, .5, 1.2), key=(.35, .4, .7), amb=.18),
    'day':    dict(zen=(.55, .62, .72), hor=(1.25, 1.25, 1.25), gnd=(.18, .18, .19), box=(1.6, 1.65, 1.7), boxy=(.45, .85), line=(1.4, 1.4, 1.4), key=(1.1, 1.1, 1.1), amb=.45),
    'sunset': dict(zen=(.18, .14, .38), hor=(1.9, .85, .45), gnd=(.08, .05, .05), box=(1.8, 1.0, .6), boxy=(.25, .55), line=(2.4, 1.2, .6), key=(1.3, .8, .55), amb=.3),
}
def env(Rv, e, blur):
    """Rv — направление отражения в мировых осях (y вверх). Возвращает (n,3)"""
    y = Rv[:, 1][:, None]
    bl = np.broadcast_to(np.asarray(blur, np.float32).reshape(-1, 1), y.shape)
    zen, hor, gnd = (np.array(e[k], np.float32) for k in ('zen', 'hor', 'gnd'))
    up = np.clip(y, 0, 1)
    col = np.where(y > 0, hor + (zen - hor) * np.power(up, .45), gnd + (hor * .25 - gnd) * np.exp(np.minimum(y, 0) * 10))
    w = .015 + bl * .2
    col = col + np.array(e['line'], np.float32) * np.exp(-(y / w) ** 2) * (1 - bl * .6)
    a, b = e['boxy']
    sb = np.clip(1 - np.abs((y - (a + b) / 2) / ((b - a) / 2)), 0, 1) ** (2 + 6 * (1 - bl))
    col = col + np.array(e['box'], np.float32) * sb * (1 - bl * .5)
    return col

# ---------- растеризация ----------
def raster(vs, sel, Wp, Hp):
    """vs: (T,3,3) экранные координаты (x,y px; z глубина, больше = ближе). возвращает tri id, барицентрики"""
    zb = np.full((Hp, Wp), -1e9, np.float32)
    tid = np.full((Hp, Wp), -1, np.int32)
    b1 = np.zeros((Hp, Wp), np.float32); b2 = np.zeros((Hp, Wp), np.float32)
    ids = np.nonzero(sel)[0]
    V = vs[ids]
    x0 = np.floor(V[:, :, 0].min(1)).astype(int); x1 = np.ceil(V[:, :, 0].max(1)).astype(int)
    y0 = np.floor(V[:, :, 1].min(1)).astype(int); y1 = np.ceil(V[:, :, 1].max(1)).astype(int)
    ok = (x1 >= 0) & (y1 >= 0) & (x0 < Wp) & (y0 < Hp)
    for t, (ax, ay, az), (bx, by, bz), (cx, cy, cz), X0, X1, Y0, Y1 in zip(ids[ok], *V[ok].transpose(1, 0, 2), x0[ok], x1[ok], y0[ok], y1[ok]):
        X0 = max(X0, 0); Y0 = max(Y0, 0); X1 = min(X1, Wp - 1); Y1 = min(Y1, Hp - 1)
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9: continue
        xs = np.arange(X0, X1 + 1) + .5; ys = np.arange(Y0, Y1 + 1)[:, None] + .5
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
        l3 = 1 - l1 - l2
        m = (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
        if not m.any(): continue
        z = l1 * az + l2 * bz + l3 * cz
        sl = (slice(Y0, Y1 + 1), slice(X0, X1 + 1))
        m &= z > zb[sl]
        if not m.any(): continue
        zb[sl][m] = z[m]; tid[sl][m] = t; b1[sl][m] = l1[m]; b2[sl][m] = l2[m]
    return tid, b1, b2, zb

def sample_tex(ti, uv):
    t = TEX[ti]; h, w = t.shape[:2]
    u = (uv[:, 0] % 1) * (w - 1); v = (uv[:, 1] % 1) * (h - 1)
    x0 = np.floor(u).astype(int); y0 = np.floor(v).astype(int); fx = (u - x0)[:, None]; fy = (v - y0)[:, None]
    x1 = np.minimum(x0 + 1, w - 1); y1 = np.minimum(y0 + 1, h - 1)
    return (t[y0, x0] * (1 - fx) + t[y0, x1] * fx) * (1 - fy) + (t[y1, x0] * (1 - fx) + t[y1, x1] * fx) * fy

def shade(tid, b1, b2, Rw, e, V_world):
    """Rw: матрица мир->вид; V_world: направление на камеру в мире"""
    msk = tid >= 0
    t = tid[msk]; l1 = b1[msk][:, None]; l2 = b2[msk][:, None]; l3 = 1 - l1 - l2
    n = N[t, 0] * l1 + N[t, 1] * l2 + N[t, 2] * l3
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    # нормаль к камере (двусторонние меши)
    flip = (n @ V_world) < 0
    n[flip] *= -1
    uv = UV[t, 0] * l1 + UV[t, 1] * l2 + UV[t, 2] * l3
    mid = MAT[t]
    base = np.zeros((len(t), 3), np.float32); alpha = np.ones(len(t), np.float32)
    met = np.zeros(len(t), np.float32); rough = np.zeros(len(t), np.float32); em = np.zeros((len(t), 3), np.float32)
    coat = np.zeros(len(t), np.float32)
    for k in np.unique(mid):
        s = mid == k; m = MATS[k]
        c = np.tile(m['bc'][:3], (s.sum(), 1))
        if m['tex'] is not None: c = c * sample_tex(m['tex'], uv[s])
        base[s] = c; alpha[s] = m['bc'][3]; met[s] = m['met']; rough[s] = m['rough']; em[s] = m['em']
        if m['name'] in ('carpaint', 'Kuzov_1', 'Kuzov_black'): coat[s] = 1
        if m['name'] in ('carpaint',): base[s] = np.array(PAINT)
    NdV = np.clip(n @ V_world, 0, 1)
    if XRAY:
        g = (1 - NdV) ** 2.2 * 1.6 + .05
        return msk, np.array([.25, .8, 1.0], np.float32) * g[:, None], np.ones(len(t), np.float32) * .5, mid
    R = 2 * NdV[:, None] * n - V_world
    F0 = .04 * (1 - met[:, None]) + base * met[:, None]
    F = F0 + (1 - F0) * ((1 - NdV) ** 5)[:, None]
    blur = np.clip(rough * 2.2, 0, 1)
    spec = env(R, e, blur)
    # диффуз: небо/земля + ключевой свет сверху-спереди
    L = np.array([.25, .85, .45]); L /= np.linalg.norm(L)
    sky = np.clip(n[:, 1] * .5 + .5, 0, 1)[:, None]
    amb = (np.array(e['gnd']) * 2 + (np.array(e['hor']) * .3 + np.array(e['zen'])) * sky) * e['amb'] * 2
    diff = base * (1 - met[:, None]) * (amb + np.array(e['key']) * np.clip(n @ L, 0, 1)[:, None] * .9)
    col = diff + spec * F * (1 - .6 * blur[:, None])
    # лак
    Fc = (.04 + .96 * (1 - NdV) ** 5)[:, None]
    col = col + env(R, e, np.zeros(len(t)) + .02) * Fc * coat[:, None] * 1.1
    # блик ключевого света
    Hh = (L + V_world); Hh /= np.linalg.norm(Hh)
    sp = np.clip(n @ Hh, 0, 1) ** (20 + 400 * (1 - rough))
    col = col + np.array(e['key'])[None] * sp[:, None] * (F.mean(1, keepdims=True) * 3 + coat[:, None] * .6)
    col = col + em * 2.5
    return msk, col, alpha, mid

def tonemap(c):
    a, b, cc, d, ee = 2.51, .03, 2.43, .59, .14
    c = np.clip((c * (a * c + b)) / (c * (cc * c + d) + ee), 0, 1)
    return np.power(c, 1 / 2.2)

def render(yaw, elev, e, Wout, Hout, scale, ss=2, persp=0.0, sel_fn=None, offset=(0, 0), ground_y=None):
    """yaw в градусах: 90 = вид слева, морда вправо. scale — px на метр (в выходном размере)."""
    a, b = math.radians(yaw), math.radians(elev)
    Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    Rw = Rx @ Ry
    Vw = Rw.T @ np.array([0, 0, 1.0])  # направление на камеру в мире
    Wp, Hp = Wout * ss, Hout * ss
    v = P @ Rw.T
    sc = scale * ss
    if persp:
        D = persp; f = D / (D - v[..., 2])
    else: f = 1
    gy = Hp * .5 if ground_y is None else ground_y * ss
    sx = Wp / 2 + (v[..., 0] * f) * sc + offset[0] * ss
    sy = gy - (v[..., 1] * f) * sc + offset[1] * ss
    vs = np.stack([sx, sy, v[..., 2]], -1)
    sel = np.ones(len(P), bool) if sel_fn is None else sel_fn()
    blend = np.array([MATS[k]['blend'] for k in range(len(MATS))])[MAT]
    tid, b1, b2, zb = raster(vs, sel & ~blend, Wp, Hp)
    msk, col, al, mid = shade(tid, b1, b2, Rw, e, Vw)
    img = np.zeros((Hp, Wp, 3), np.float32); A = np.zeros((Hp, Wp), np.float32)
    img[msk] = col; A[msk] = 1
    # прозрачные поверхности (стёкла, фары) поверх
    tid2, c1, c2, zb2 = raster(vs, sel & blend, Wp, Hp)
    front = (tid2 >= 0) & (zb2 >= zb - 1e-6)
    tid2[~front] = -1
    if (tid2 >= 0).any():
        m2, gcol, gal, gmid = shade(tid2, c1, c2, Rw, e, Vw)
        names = [MATS[k]['name'] for k in gmid]
        isem = np.array([('emissive' in nm.lower()) for nm in names])
        opa = np.where(isem, .0, np.clip(gal * 2.6, 0, .85))
        under = img[m2]
        img[m2] = under * (1 - opa[:, None]) + gcol * np.where(isem[:, None], 1, 1) * 1.0 + 0 * opa[:, None]
        img[m2] = np.where(isem[:, None], under + gcol, under * (1 - opa[:, None]) + gcol)
        A[m2] = np.maximum(A[m2], np.where(isem, .9, np.maximum(opa, .6)))
    out = tonemap(img)
    out = cv2.resize(out, (Wout, Hout), interpolation=cv2.INTER_AREA)
    A = cv2.resize(A, (Wout, Hout), interpolation=cv2.INTER_AREA)
    rgba = np.dstack([out * 255, A * 255]).clip(0, 255).astype(np.uint8)
    return rgba, dict(sx=sx, sy=sy)

def save(path, rgba, q=92):
    bgra = rgba[:, :, [2, 1, 0, 3]]
    if path.endswith('.webp'): cv2.imwrite(path, bgra, [cv2.IMWRITE_WEBP_QUALITY, q])
    else: cv2.imwrite(path, bgra)
