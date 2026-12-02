import sys, json, os, numpy as np, math, time
sys.path.insert(0, os.path.dirname(__file__))
OUT = 'assets'
mode = sys.argv[1]
if mode == 'car':
    import render as R
    W, H, SC, GY = 1600, 620, 292, 606
    wm = R.wheel_mask(-1)
    near_w = [w for w in R.WHEELS if w['side'] == -1]
    fwc = max(near_w, key=lambda w: w['c'][2])
    front = np.hypot(R.cen[:, 1] - fwc['c'][1], R.cen[:, 2] - fwc['c'][2]) < fwc['r'] * 1.05
    meta = json.load(open(f'{OUT}/car/meta.json'))
    fw = meta['wheels'][1]
    for name in sys.argv[2:]:
        t = time.time()
        R.XRAY = name == 'xray'
        e = R.ENVS['led' if R.XRAY else name]
        body, _ = R.render(90, 0, e, W, H, SC, ss=2, ground_y=GY, sel_fn=lambda: ~wm)
        R.save(f'{OUT}/car/body_{name}.webp', body, 90)
        wimg, _ = R.render(90, 0, e, W, H, SC, ss=3, ground_y=GY, sel_fn=lambda: wm & front)
        Rr = int(math.ceil(fw['r'] + 3)); cx, cy = int(round(fw['x'])), int(round(fw['y']))
        R.save(f'{OUT}/car/wheel_{name}.webp', wimg[cy - Rr:cy + Rr, cx - Rr:cx + Rr], 92)
        print(name, round(time.time() - t, 1))
else:
    import rtruck as R
    os.makedirs(f'{OUT}/truck', exist_ok=True)
    TS = 170; W = int(9.6 * TS + 120); H = int(2.75 * TS + 40); GY = H - 14
    cen = R.cen
    near = [w for w in R.WHEELS if w['side'] == -1]
    wm = R.wheel_mask(-1)
    X = lambda z: W / 2 + z * TS; Y = lambda y: GY - y * TS
    meta = {'w': W, 'h': H, 'ground': GY, 'scale': TS, 'wheels': []}
    for w in sorted(near, key=lambda w: w['c'][2]):
        meta['wheels'].append({'x': round(X(w['c'][2]), 1), 'y': round(Y(w['c'][1]), 1), 'r': round(w['r'] * TS, 1), 'sprite': 'front' if w['front'] else 'rear'})
    # платформа: верх настила
    pm = (R.MAT == R.MI['tow_platform'])
    up = (R.N[:, :, 1].mean(1) > .9) & pm & (cen[:, 1] < 1.5) & (cen[:, 1] > .6)
    ys = cen[up, 1]; zs = cen[up, 2]
    deck = float(np.percentile(ys, 90))
    meta['deck'] = {'y': round(Y(deck), 1), 'x0': round(X(zs.min()), 1), 'x1': round(X(zs.max()), 1)}
    fl = R.MAT == R.MI['flash_lights_glass']
    meta['flashers'] = [[round(X(z), 1), round(Y(y), 1)] for z, y in [(cen[fl & (cen[:, 0] < 0), 2].mean(), cen[fl, 1].mean())]]
    hl = R.MAT == R.MI['kenworth_headligh']; meta['headlight'] = [round(X(cen[hl, 2].max()), 1), round(Y(cen[hl, 1].mean()), 1)]
    meta['taillight'] = [round(X(cen[:, 2].min() + .05), 1), round(Y(.55), 1)]
    print(meta)
    for name in sys.argv[2:]:
        t = time.time(); e = R.ENVS[name]
        body, _ = R.render(90, 0, e, W, H, TS, ss=2, ground_y=GY, sel_fn=lambda: ~wm)
        R.save(f'{OUT}/truck/body_{name}.webp', body, 90)
        for kind in ('front', 'rear'):
            w = [w for w in near if w['front'] == (kind == 'front')][0]
            wimg, _ = R.render(90, 0, e, W, H, TS, ss=3, ground_y=GY, sel_fn=lambda: R.NODE == w['node'])
            r = int(math.ceil(w['r'] * TS + 3)); cx, cy = int(round(X(w['c'][2]))), int(round(Y(w['c'][1])))
            R.save(f'{OUT}/truck/wheel_{kind}_{name}.webp', wimg[cy - r:cy + r, cx - r:cx + r], 92)
            meta[f'sprite_{kind}'] = {'size': 2 * r, 'c': w['c'][2] * TS + W / 2 - (cx - r), 'cy': Y(w['c'][1]) - (cy - r)}
        print(name, round(time.time() - t, 1))
    json.dump(meta, open(f'{OUT}/truck/meta.json', 'w'), indent=1)
