import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from render import *
import os
OUT = 'assets/car'
os.makedirs(OUT, exist_ok=True)
ENVS['studio'].update(hor=(.42, .42, .46), line=(1.5, 1.5, 1.55))
ENVS['night'].update(hor=(.55, .3, .6), line=(.9, .6, 1.3), box=(.4, 1.1, 1.6), amb=.15)
import sys
ONLY = sys.argv[1:] or None

W, H, SC, GY = 1600, 620, 292, 606   # кузов сбоку
near = -1
near_w = [w for w in WHEELS if w['side'] == near]
wm = wheel_mask(near)
meta = {'body': {'w': W, 'h': H, 'ground': GY}, 'wheels': [], 'envs': list(ENVS)}

# позиции колёс в пикселях (вид yaw=90: экранный x = z)
for w in sorted(near_w, key=lambda w: w['c'][2]):
    meta['wheels'].append({'x': round(W / 2 + w['c'][2] * SC, 1), 'y': round(GY - w['c'][1] * SC, 1), 'r': round(w['r'] * SC, 1)})
def proj(mask):
    c = cen[mask]; c = c[c[:, 0] < 0] if (c[:, 0] < 0).any() else c
    return [round(W / 2 + c[:, 2].mean() * SC, 1), round(GY - c[:, 1].mean() * SC, 1)]
meta['headlight'] = proj(MAT == MI['Front_Lights_emissive'])
meta['taillight'] = proj(MAT == MI['Back_lights_emissive'])
print(meta)

for name, e in ENVS.items():
    if ONLY and name not in ONLY: continue
    t = time.time()
    body, _ = render(90, 0, e, W, H, SC, ss=2, ground_y=GY, sel_fn=lambda: ~wm)
    save(f'{OUT}/body_{name}.webp', body, 90)
    # колесо: рендер только ближнего переднего колеса, вырезаем квадрат
    fw = meta['wheels'][1]
    front = np.hypot(cen[:, 1] - near_w[0]['c'][1], cen[:, 2] - max(w['c'][2] for w in near_w)) < near_w[0]['r'] * 1.05
    wimg, _ = render(90, 0, e, W, H, SC, ss=3, ground_y=GY, sel_fn=lambda: wm & front)
    R = int(math.ceil(fw['r'] + 3))
    cx, cy = int(round(fw['x'])), int(round(fw['y']))
    crop = wimg[cy - R:cy + R, cx - R:cx + R]
    save(f'{OUT}/wheel_{name}.webp', crop, 92)
    meta['wheelSprite'] = {'size': 2 * R, 'cx': fw['x'] - (cx - R), 'cy': fw['y'] - (cy - R)}
    print(name, round(time.time() - t, 1))

# разворот 360° для салона
SW, SH, SS, SG = 1000, 600, 150, 470
N_SPIN = 36
for k in (range(N_SPIN) if not ONLY else []):
    yaw = 90 - k * (360 / N_SPIN)
    img, _ = render(yaw, 6, ENVS['studio'], SW, SH, SS, ss=2, persp=16, ground_y=SG)
    save(f'{OUT}/spin_{k:02d}.webp', img, 86)
meta['spin'] = {'n': N_SPIN, 'w': SW, 'h': SH, 'ground': SG, 'scale': SS, 'bodyScale': SC}
json.dump(meta, open(f'{OUT}/meta.json', 'w'), indent=1)
open('js/car-meta.js', 'w').write('window.CAR_META = ' + json.dumps(meta) + ';\n')
print('done')
