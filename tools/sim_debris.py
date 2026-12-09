"""The farm and how it comes apart. Builds the house and barn from boards, flies every piece through the
tornado's wind, and writes assets/parts.json (what each piece is) and assets/anim.bin (where it is, 30 Hz).
   python tools/sim_debris.py      (after timeline.py)"""
import json, math, os
import numpy as np
from numba import njit, prange

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = json.load(open(os.path.join(ROOT, 'web', 'beats.json')))
K = B['track']
HZ = B['hz']
DUR = B['dur']
FPS = 30
NF = int(DUR * FPS) + 1
rng = np.random.default_rng(5)

# material ids, shared with web/farm.js
PAINT, SHINGLE, METAL, GLASS, BARN, TRIM, DOOR, DECK, LAMP, RUBBLE = range(10)
parts = []
impacts = []


def quat(axis, ang):
    a = np.array(axis, float)
    a /= np.linalg.norm(a)
    s = math.sin(ang / 2)
    return np.array([a[0] * s, a[1] * s, a[2] * s, math.cos(ang / 2)])


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def qrot(q, v):
    u = q[:3]
    return v + 2 * np.cross(u, np.cross(u, v) + q[3] * v)


def add(p, q, dim, col, mat, rel, drag, kick=0.0, vis=0.0):
    parts.append(dict(p=np.array(p, float), q=np.array(q, float), dim=list(map(float, dim)), col=list(map(float, col)),
                      mat=int(mat), rel=float(rel), drag=float(drag), kick=float(kick), vis=float(vis)))


I = np.array([0, 0, 0, 1.0])
J = lambda a: rng.uniform(-a, a)


# ------------------------------------------------------------------ the farmhouse (front faces +z and a little +x)
def house(origin):
    O = np.array(origin)
    turn = quat((0, 1, 0), 0.30)

    def put(local, q, dim, col, mat, rel, drag, kick=0.0):
        add(O + qrot(turn, np.array(local, float)), qmul(turn, q), dim, col, mat, rel, drag, kick)

    white = (.78, .74, .66)
    W, Dp, H = 9.6, 7.4, 5.6
    T0 = B['farm']['thouse']
    # stone footing and the floor stay
    put((0, .2, 0), I, (W + .2, .4, Dp + .2), (.22, .17, .12), DECK, 99, 0)
    rows = 17
    for side in range(4):
        length = W if side % 2 == 0 else Dp
        yaw = quat((0, 1, 0), side * math.pi / 2)
        out = (Dp if side % 2 == 0 else W) / 2
        for r in range(rows):
            y = .42 + (r + .5) * (H - .42) / rows
            x = -length / 2
            while x < length / 2 - .05:
                w = min(rng.uniform(1.0, 2.4), length / 2 - x)
                cx = x + w / 2
                x += w
                c = np.array(white) * rng.uniform(.9, 1.06)
                low = r < 4
                rel = T0 + .55 + (1 - r / rows) * 1.15 + J(.22) + (side == 2) * -.15
                if low and rng.random() < .5:
                    rel = 99
                put(qrot(yaw, np.array((cx, y, out))), yaw, (w - .025, (H - .42) / rows - .018, .085), c, PAINT, rel,
                    .006 if low else .019, 1.0 if low else 4.0)
    # windows: front and the side toward the road
    for side, xs in ((0, (-3.2, -1.15, 3.05)), (1, (-1.8, 1.8))):
        yaw = quat((0, 1, 0), side * math.pi / 2)
        out = (Dp if side == 0 else W) / 2 + .075
        for x in xs:
            for y in (1.75, 4.2):
                lamp = side == 0 and x == -1.15 and y == 1.75
                rel = T0 + .75 + J(.3)
                put(qrot(yaw, np.array((x, y, out))), yaw, (.92, 1.32, .045), (1.0, .55, .18) if lamp else (.05, .07, .09), LAMP if lamp else GLASS, rel, .014, 3)
                for dx, dy, ww, hh in ((0, .72, 1.14, .12), (0, -.72, 1.2, .14), (-.54, 0, .12, 1.34), (.54, 0, .12, 1.34), (0, 0, .045, 1.32), (0, .02, .92, .045)):
                    put(qrot(yaw, np.array((x + dx, y + dy, out + .04))), yaw, (ww, hh, .06), (.86, .84, .78), TRIM, rel + J(.08), .02, 3)
    # the red front door
    put((1.05, 1.44, Dp / 2 + .09), I, (1.06, 2.08, .07), (.50, .055, .035), DOOR, 99, 0)
    for dx in (-.62, .62):
        put((1.05 + dx, 1.48, Dp / 2 + .11), I, (.14, 2.2, .07), (.86, .84, .78), TRIM, T0 + 1.2, .02, 2)
    # corner boards
    for sx in (-1, 1):
        for sz in (-1, 1):
            put((sx * W / 2, H / 2 + .2, sz * Dp / 2), I, (.2, H - .35, .2), (.86, .84, .78), TRIM, T0 + 1.5 + J(.2), .008, 2)
    # gable ends
    rise = 2.65
    for sx in (-1, 1):
        for r in range(8):
            f = (r + .5) / 8
            w = Dp * (1 - f)
            put((sx * (W / 2 - .02), H + f * rise, 0), quat((0, 1, 0), math.pi / 2), (w, rise / 8 - .015, .09),
                np.array(white) * rng.uniform(.9, 1.04), PAINT, T0 + .35 + (1 - f) * .5 + J(.15), .02, 5)
    # roof: slabs of shingle in courses
    slope = math.atan2(rise, Dp / 2)
    L = math.hypot(rise, Dp / 2) + .45
    ncol, nrow = 9, 6
    for sz in (-1, 1):
        q = quat((1, 0, 0), sz * slope)
        for c in range(ncol):
            for r in range(nrow):
                u = (r + .5) / nrow * L
                x = -W / 2 - .35 + (c + .5) * (W + .7) / ncol
                y = H + rise + .09 - math.sin(slope) * u
                z = sz * math.cos(slope) * u
                shade = rng.uniform(.8, 1.15)
                put((x, y, z), q, ((W + .7) / ncol - .02, .075, L / nrow + .07), np.array((.115, .092, .085)) * shade, SHINGLE,
                    T0 + .05 + r * .09 + (c / ncol) * .35 * (1 if sz > 0 else .6) + J(.17), .034, 7)
        for c in range(7):
            put((-W / 2 + (c + .5) * W / 7, H + rise * .45, sz * Dp * .24), q, (.12, .16, L * .95), (.33, .21, .12), DECK, T0 + .75 + J(.3), .012, 3)
    put((0, H + rise + .14, 0), I, (W + .75, .14, .3), (.14, .10, .09), SHINGLE, T0 + .3, .028, 6)
    # porch
    for c in range(12):
        x = -W / 2 + (c + .5) * W / 12
        put((x, .36, Dp / 2 + 1.12), I, (W / 12 - .035, .1, 2.2), np.array((.30, .21, .13)) * rng.uniform(.85, 1.15), DECK, 99 if c % 3 else T0 + 1.6, .008, 1)
        put((x, 2.86, Dp / 2 + 1.12), quat((1, 0, 0), .17), (W / 12 - .02, .09, 2.55), np.array((.125, .10, .092)) * rng.uniform(.85, 1.15), SHINGLE,
            T0 - .18 + c * .035 + J(.1), .036, 7)
    for x in (-4.7, -2.35, 0, 2.35, 4.7):
        put((x, 1.5, Dp / 2 + 2.16), I, (.17, 2.35, .17), (.85, .83, .77), TRIM, T0 + .55 + J(.35), .01, 2)
        put((x + 1.17, 1.18, Dp / 2 + 2.16), I, (2.2, .09, .09), (.85, .83, .77), TRIM, T0 + .2 + J(.3), .02, 3)
        for k in range(6):
            put((x + .3 + k * .33, .8, Dp / 2 + 2.16), I, (.06, .72, .06), (.85, .83, .77), TRIM, T0 + .3 + J(.4), .02, 3)


# ------------------------------------------------------------------ the barn
def barn(origin):
    O = np.array(origin)
    turn = quat((0, 1, 0), -0.42)

    def put(local, q, dim, col, mat, rel, drag, kick=0.0):
        add(O + qrot(turn, np.array(local, float)), qmul(turn, q), dim, col, mat, rel, drag, kick)

    red = np.array((.36, .062, .035))
    W, Dp, H = 12.4, 15.0, 5.4
    T0 = B['farm']['tbarn']
    for side in range(4):
        length = W if side % 2 == 0 else Dp
        yaw = quat((0, 1, 0), side * math.pi / 2)
        out = (Dp if side % 2 == 0 else W) / 2
        n = int(length / .62)
        for c in range(n):
            x = -length / 2 + (c + .5) * length / n
            door = side == 0 and abs(x) < 1.9
            col = red * rng.uniform(.72, 1.18) * (.55 if door else 1)
            for lvl in range(2):
                rel = T0 + .65 + (1 - lvl) * .55 + J(.4)
                if lvl == 0 and rng.random() < .33:
                    rel = 99
                put(qrot(yaw, np.array((x, .05 + (lvl + .5) * H / 2, out))), yaw, (length / n - .035, H / 2 - .02, .08), col, BARN, rel,
                    .007 if lvl == 0 else .017, 1.5 if lvl == 0 else 4)
        for y in (.15, H - .05):
            put(qrot(yaw, np.array((0, y, out + .08))), yaw, (length, .18, .07), (.84, .81, .74), TRIM, T0 + .9 + J(.3), .018, 3)
    # white braces on the big doors
    for sx in (-1, 1):
        for a in (.93, -.93):
            put((sx * .95, 1.75, Dp / 2 + .13), quat((0, 0, 1), a), (3.0, .13, .06), (.84, .81, .74), TRIM, T0 + 1.1 + J(.2), .02, 3)
    # gambrel gables
    prof = [(W / 2, H), (W * .33, H + 2.55), (0, H + 3.8)]
    for sz in (-1, 1):
        n = 20
        for c in range(n):
            x = -W / 2 + (c + .5) * W / n
            ax = abs(x)
            top = np.interp(ax, [0, prof[1][0], prof[0][0]], [prof[2][1], prof[1][1], prof[0][1]])
            put((x, H + (top - H) / 2, sz * (Dp / 2 - .03)), I, (W / n - .03, max(top - H, .15), .08), red * rng.uniform(.75, 1.15), BARN, T0 + .35 + J(.3), .019, 5)
    # tin roof in sheets
    for sx in (-1, 1):
        for (x0, y0), (x1, y1) in ((prof[0], prof[1]), (prof[1], prof[2])):
            L = math.hypot(x0 - x1, y1 - y0)
            a = math.atan2(y1 - y0, x0 - x1)
            q = quat((0, 0, 1), -sx * a)
            for c in range(11):
                z = -Dp / 2 - .25 + (c + .5) * (Dp + .5) / 11
                for r in range(2):
                    f = (r + .5) / 2
                    x = sx * (x0 + (x1 - x0) * f)
                    y = y0 + (y1 - y0) * f + .07
                    put((x, y, z), q, (L / 2 + .09, .045, (Dp + .5) / 11 - .02), np.array((.42, .39, .36)) * rng.uniform(.65, 1.15), METAL,
                        T0 + (0 if y > H + 2.4 else .3) + c * .035 + J(.18), .052, 8)
    for c in range(16):
        put((J(4), H - .2 + J(.2), J(6)), quat((0, 1, 0), J(.2)), (rng.uniform(4, 8), .18, .2), (.26, .15, .08), DECK, T0 + 1.2 + J(.5), .006, 3)
    # straw bales
    for c in range(22):
        put((J(4.5), .35 + (c % 3) * .66, J(5.5)), quat((0, 1, 0), J(.5)), (1.2, .62, .72), np.array((.60, .43, .13)) * rng.uniform(.8, 1.1), RUBBLE,
            T0 + 1.45 + J(.35), .012, 6)


house(B['farm']['house'])
barn(B['farm']['barn'])
n_built = len(parts)

# ------------------------------------------------------------------ what it carries in and drops round you
COLS = [((.36, .062, .035), BARN), ((.74, .70, .62), PAINT), ((.115, .09, .085), SHINGLE), ((.42, .39, .36), METAL), ((.32, .21, .12), DECK)]


def litter(pos, t0, size=1.0, from_h=(5, 18), drag=.012, tag=None):
    c, m = COLS[rng.integers(len(COLS))]
    long = rng.uniform(.35, 2.3) * size
    dim = (long, .04 if m in (SHINGLE, METAL) else .06, rng.uniform(.1, .22) if m != METAL else rng.uniform(.5, .9))
    if m == SHINGLE:
        dim = (.42 * size, .03, .34 * size)
    h = rng.uniform(*from_h)
    q = quat(rng.standard_normal(3), rng.uniform(0, 6.28))
    add((pos[0], h, pos[1]), q, dim, np.array(c) * rng.uniform(.7, 1.1), m, t0, drag, 0.0, t0)
    if tag:
        parts[-1]['tag'] = tag


for i in range(190):
    r = 4.5 + 55 * rng.random() ** 1.5
    a = rng.uniform(0, 6.283)
    x, z = r * math.cos(a), r * math.sin(a)
    if abs(x) < 3 and -9 < z < 3:
        continue
    litter((x, z), rng.uniform(16.2, 20.2), rng.uniform(.7, 1.0), (3, 14), .006)
# and what comes down out of the sky afterwards, where you are looking
for t0, ang, r, size in [(32.15, -8, 11, 1.2), (32.7, 12, 16, 1.0), (34.9, 112, 13, 1.1), (36.2, 160, 9.5, .9), (37.35, 128, 20, 1.4), (38.75, 170, 14, .8), (39.9, 134, 8, .7)]:
    x, z = r * math.sin(math.radians(ang)), -r * math.cos(math.radians(ang))
    litter((x, z), t0, size, (7, 11), .004, 'late')
for i in range(70):     # lying along the road ahead and behind in the aftermath
    z = rng.uniform(-75, 90)
    x = rng.uniform(-14, 14)
    if abs(z) < 7 and abs(x) < 4:
        continue
    litter((x, z), rng.uniform(17.0, 20.3) if z < 30 else rng.uniform(26.5, 28.0), 1.0, (.5, 3), .002)

N = len(parts)
print('pieces', N, ' built', n_built)

# ------------------------------------------------------------------ flight
cx = np.array(K['cx']); cz = np.array(K['cz'])


@njit(cache=True)
def wind(px, py, pz, ccx, ccz):
    rx, rz = px - ccx, pz - ccz
    r = math.sqrt(rx * rx + rz * rz) + 1e-6
    Rm = 92.0
    vt = 76.0 * (r / Rm if r < Rm else (Rm / r) ** 1.12)
    if r < 62:
        vt *= (r / 62.0) ** 3
    u = min(max((r - 240.0) / (112.0 - 240.0), 0.0), 1.0)
    vt *= .14 + .86 * u * u * (3 - 2 * u)
    tx, tz = rz / r, -rx / r
    vin = .42 * vt * min(max((r - 55.0) / 45.0, 0.0), 1.0)
    up = 30.0 * math.exp(-((r - 82.0) / 42.0) ** 2) * min(.25 + py / 14.0, 1.0)
    return tx * vt - rx / r * vin, up, tz * vt - rz / r * vin


@njit(cache=True)
def fly(p0, q0, drag, kick, rel, half, thin, w0, cx, cz, hz, out, sub):
    n = out.shape[0]
    p = p0.copy(); q = q0.copy()
    v = np.zeros(3)
    w = np.zeros(3)
    loose = False
    dt = 1.0 / (30.0 * sub)
    hit_t = -1.0
    for f in range(n):
        t = f / 30.0
        out[f, 0:3] = p; out[f, 3] = 1.0 if loose else 0.0
        out[f, 4:8] = q
        for s in range(sub):
            tt = t + s * dt
            if tt < rel:
                continue
            i = min(int(tt * hz), len(cx) - 1)
            if not loose:
                loose = True
                ux, uy, uz = wind(p[0], p[1], p[2], cx[i], cz[i])
                v[0] = ux * .06; v[1] = kick; v[2] = uz * .06
                w[:] = w0
            ux, uy, uz = wind(p[0], p[1], p[2], cx[i], cz[i])
            dx, dy, dz = ux - v[0], uy - v[1], uz - v[2]
            s_ = math.sqrt(dx * dx + dy * dy + dz * dz)
            k = min(drag * s_, 6.0)
            v[0] += k * dx * dt; v[1] += (k * dy - 9.81) * dt; v[2] += k * dz * dt
            p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt
            floor = thin + .015
            grounded = p[1] <= floor + .01
            if p[1] < floor:
                p[1] = floor
                sp = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)
                if hit_t < 0 and sp > 2:
                    hit_t = tt
                v[1] = -v[1] * .22
                fr = math.exp(-9.0 * dt) if sp < 22 else math.exp(-1.5 * dt)
                v[0] *= fr; v[2] *= fr
            spin = s_ * drag * 5.0
            for a in range(3):
                w[a] += (math.sin(tt * (3.1 + a * 1.7) + w0[a] * 9.0) * spin * 2.4 - w[a] * .35) * dt
            if grounded and s_ * drag < .16:
                # settle flat
                w *= math.exp(-14.0 * dt)
                ax = 2 * (q[0] * q[1] - q[2] * q[3]); ay = 1 - 2 * (q[0] ** 2 + q[2] ** 2); az = 2 * (q[1] * q[2] + q[0] * q[3])
                sg = 1.0 if ay >= 0 else -1.0
                tx, tz = -az * sg, ax * sg
                w[0] += tx * 38.0 * dt; w[2] += tz * 38.0 * dt
            wx, wy, wz = w[0] * dt * .5, w[1] * dt * .5, w[2] * dt * .5
            qx, qy, qz, qw = q[0], q[1], q[2], q[3]
            q[0] += wx * qw + wy * qz - wz * qy
            q[1] += wy * qw + wz * qx - wx * qz
            q[2] += wz * qw + wx * qy - wy * qx
            q[3] += -wx * qx - wy * qy - wz * qz
            q /= math.sqrt((q ** 2).sum())
    return hit_t


anim = np.zeros((N, NF, 8), np.float32)
late = []
for i, pc in enumerate(parts):
    buf = np.zeros((NF, 8))
    dim = pc['dim']
    thin = min(dim) / 2
    w0 = rng.standard_normal(3) * (3.5 if pc['mat'] != RUBBLE else 2.0)
    hit = fly(pc['p'], pc['q'], pc['drag'], pc['kick'], pc['rel'], max(dim) / 2, thin, w0, cx, cz, HZ, buf, 4)
    anim[i] = buf
    if pc.get('tag') == 'late' and hit > 0:
        late.append(dict(t=float(hit), p=[float(v) for v in buf[min(int(hit * FPS), NF - 1), :3]], size=float(max(dim))))

# two rows a piece: position + loose flag, then the turn
tex = np.zeros((N * 2, NF, 4), np.float32)
tex[0::2] = anim[..., :4]
tex[1::2] = anim[..., 4:]
tex.tofile(os.path.join(ROOT, 'assets', 'anim.bin'))
json.dump(dict(n=N, frames=NF, fps=FPS, parts=[dict(dim=p['dim'], col=p['col'], mat=p['mat'], vis=p['vis']) for p in parts]),
          open(os.path.join(ROOT, 'assets', 'parts.json'), 'w'), separators=(',', ':'))
json.dump(dict(late=late), open(os.path.join(ROOT, 'assets', 'impacts.json'), 'w'))
end = anim[:n_built, -1, :3]
rest = (end[:, 1] < 1.2) & (np.hypot(end[:, 0], end[:, 2]) < 220)
print('texture %.1f MB; farm pieces left lying near: %d of %d' % (tex.nbytes / 1e6, rest.sum(), n_built))
print('late landings:', [(round(l['t'], 2), [round(v, 1) for v in l['p']]) for l in late])
