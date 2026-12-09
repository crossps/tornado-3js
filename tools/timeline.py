"""THE REAPING: the only clock. Tornado path, camera, wind at the camera and every event, written to
web/beats.json for the picture.   python tools/timeline.py"""
import json, math, os
import numpy as np
from scipy.interpolate import PchipInterpolator

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DUR, FPS, HZ = 42.0, 60, 120
t = np.arange(int(DUR * HZ) + 1) / HZ
rng = np.random.default_rng(7)


def keys(pts, x=t):
    k = np.array([p[0] for p in pts], float)
    v = np.array([p[1] for p in pts], float)
    return PchipInterpolator(k, v, extrapolate=False)(np.clip(x, k[0], k[-1]))


def smooth(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def smoother(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u * u * u * (u * (u * 6 - 15) + 10)


# ------------------------------------------------------------------ the tornado
PATH = [(0, -46, -660), (4, -36, -545), (8, -25, -420), (11, -15, -314), (13, -9, -232), (15.5, -4, -130),
        (18, -1, -94), (20.5, 2, -60), (22.6, 4, -30), (24.75, 5, 0), (26.9, 6, 30), (29, 6, 60), (30.5, 8, 96),
        (32, 11, 138), (35, 19, 250), (38, 31, 392), (42, 52, 560)]
CX = PchipInterpolator([p[0] for p in PATH], [p[1] for p in PATH])
CZ = PchipInterpolator([p[0] for p in PATH], [p[2] for p in PATH])
cx, cz = CX(t), CZ(t)
dist = np.hypot(cx, cz)


def Rf(h):   # outer radius of the condensation funnel
    return 103 - 26 * math.exp(-((h - 105) / 95) ** 2) + 104 * (max(h, 0) / 450) ** 2.3 + 270 * max(0, (h - 420) / 150) ** 2


def Ri(h):   # inner radius of the hollow core
    return 57 + 70 * max(h / 560, 0) ** 1.35


# radius scale and lean: after it leaves it ropes out
rope = smooth(33.0, 42.0, t)
rs = 1 - 0.56 * rope
lean = keys([(0, 1.0), (13, .85), (20, .45), (24.7, .3), (29, .4), (33, .8), (38, 1.55), (42, 2.3)])

# ------------------------------------------------------------------ camera
yaw = keys([(0, 0), (2, -1.4), (4.5, 1.0), (7, 0), (9.6, .3), (10.7, 2), (11.75, 13.5), (12.6, 9.5), (13.55, -15),
            (14.55, -12.5), (15.35, -1.5), (16.1, 3.5), (17.1, -4), (18.3, 2.5), (19.5, -2), (20.8, 0), (22, .5),
            (24, -3), (25.6, 3.5), (27.3, 1.5), (28.6, 0), (29.2, -7), (30.3, -9), (31.5, -4), (32.4, 0), (33.7, 2), (42, 2)])
turn = smoother(33.75, 38.25, t)
yaw = yaw + turn * 146.0 + smooth(38.2, 42, t) * 3.0
pitch = keys([(0, 9.6), (3, 9.8), (8, 10.4), (10, 11), (11.8, 7), (13.5, 9.5), (15.0, 7.5), (15.65, -.5), (17, -2),
              (18.4, 2), (19.8, -.5), (20.5, -1), (21.2, 2.5), (22.15, 13), (23.55, 50), (24.8, 61), (26.1, 57),
              (27.15, 45), (28.35, 9), (28.95, 3), (29.45, -5.5), (30.5, -3.5), (31.6, .5), (32.6, -.5), (33.7, -1),
              (35.2, 4.5), (36.6, 9), (38.3, 11.6), (40, 12.4), (42, 13.2)])
fov = keys([(0, 57), (8, 56), (13, 57), (15.5, 60), (20.5, 60), (22.4, 62), (24, 69), (27, 69), (28.7, 60),
            (32, 58), (33.8, 55), (38, 58), (39.3, 56), (40.4, 51), (42, 47.5)])

in_wall = smooth(15.22, 15.72, t) * (1 - smooth(20.25, 20.9, t)) + smooth(28.78, 29.14, t) * (1 - smooth(31.15, 32.55, t))
in_eye = smooth(20.3, 20.95, t) * (1 - smooth(28.75, 29.1, t))

shake_amp = keys([(0, .07), (8, .12), (12, .28), (14, .52), (15.38, .6), (15.55, 1.55), (16.4, 1.1), (17.4, .95),
                  (18.6, 1.15), (20.3, .85), (20.95, .07), (27.4, .06), (28.7, .28), (29.05, 1.7), (30.4, 1.15),
                  (31.4, .8), (32.6, .22), (34, .09), (42, .05)])


def band_noise(freqs, amps, seed):
    r = np.random.default_rng(seed)
    y = np.zeros_like(t)
    for f, a in zip(freqs, amps):
        y += a * np.sin(2 * math.pi * f * (1 + .08 * r.random()) * t + r.random() * 6.28 + 1.3 * np.sin(2 * math.pi * f * .31 * t + r.random() * 6.28))
    return y / sum(amps)


F = [1.1, 1.9, 3.1, 4.7, 6.8, 9.6, 12.7]
A = [1.0, .75, .55, .42, .3, .2, .13]
jy = band_noise(F, A, 1) * shake_amp * 1.55
jp = band_noise(F, A, 2) * shake_amp * 1.35
jr = band_noise(F, A, 3) * shake_amp * .7
jx = band_noise(F, A, 4) * shake_amp * .075
jyy = band_noise(F, A, 5) * shake_amp * .055
jz = band_noise(F, A, 6) * shake_amp * .06

# ------------------------------------------------------------------ near debris that goes past the eyes
# type, closest time, closest point, velocity, size, hit-the-ground-after
PASSES = [
    ('shingles', 15.80, (-.6, 2.7, -4.2), (36, 1.5, -4), 1.0),
    ('board', 16.36, (.9, 2.05, -2.7), (41, -2.0, 3.0), 1.0),
    ('tin', 17.07, (-.2, 2.85, -3.5), (30, 3.0, 2.0), 1.0),
    ('branch', 17.68, (.7, 1.15, -4.6), (27, 2.2, 5.0), 1.0),
    ('door', 18.34, (.15, 2.15, -3.9), (11.5, 1.1, -1.2), 1.0),
    ('post', 19.06, (-.7, 1.0, -3.1), (37, .5, 2.0), 1.0),
    ('tire', 19.52, (1.0, .85, -5.2), (21, -2.5, 3.0), 1.0),
    ('board', 20.06, (.1, 3.05, -3.4), (33, 4.0, .5), 1.25),
    ('roof', 29.16, (.4, 4.3, -6.4), (-36, 2.0, 5.5), 1.0),
    ('chair', 29.80, (-.5, 1.95, -4.1), (-11.0, 2.6, 3.0), 1.0),
    ('board', 30.22, (.8, 1.5, -2.6), (-39, 1.0, 4.0), 1.1),
    ('shingles', 30.52, (-.8, 2.8, -3.8), (-33, -.5, 3.0), 1.0),
    ('vane', 30.98, (.35, 2.35, -3.3), (-27, -1.2, 3.0), 1.0),
    ('shingles', 31.46, (-.2, 1.65, -3.0), (-28, .2, 2.0), .8),
]
passes = [dict(type=a, t=b, p=list(c), v=list(d), size=e, seed=i * 17 + 3) for i, (a, b, c, d, e) in enumerate(PASSES)]
for p in passes:      # a thump in the head as the big ones go by
    k = {'tin': .9, 'door': .6, 'roof': 1.3, 'tire': .7, 'board': .65, 'vane': .6}.get(p['type'], .35)
    dt = t - p['t']
    env = np.where(dt > 0, np.exp(-dt / .11), 0) * k
    jy += env * np.sin(dt * 58) * .9 * np.sign(p['v'][0])
    jp += env * np.sin(dt * 47) * .7

cam_x = jx + .035 * np.sin(t * .83) * (1 - in_wall) + .10 * in_wall * np.sin(t * 2.3)
breath = .0065 * np.sin(2 * math.pi * t / 3.4)
crouch = keys([(0, 0), (14.6, 0), (15.8, .2), (20.2, .17), (21.4, .02), (28.5, 0), (29.2, .27), (31.5, .2), (33.2, .0), (42, 0)])
cam_y = 1.66 + breath + jyy - crouch
cam_z = jz + .03 * np.sin(t * .57) + .12 * in_wall * np.sin(t * 1.7 + 1)
cam_yaw = yaw + jy
cam_pitch = pitch + jp + .18 * np.sin(2 * math.pi * t / 3.4 + .5)
cam_roll = jr + .25 * np.sin(t * .71) * (1 - in_eye)


# ------------------------------------------------------------------ wind
def wind_at(px, pz, i):
    """horizontal wind (x, z) at a point near the ground at sample i"""
    rx, rz = px - cx[i], pz - cz[i]
    r = math.hypot(rx, rz) + 1e-6
    Rm = 98.0
    vt = 82 * (r / Rm if r < Rm else (Rm / r) ** 1.15)
    if r < 66:
        vt *= (r / 66) ** 3
    vt *= .2 + .8 * float(smooth(285, 122, np.array(r)))
    tx, tz = rz / r, -rx / r                 # anticlockwise seen from above
    inflow = .48 * vt * float(smooth(55, 100, np.array(r))) + 13 * math.exp(-((r - 330) / 300) ** 2) * float(smooth(60, 160, np.array(r)))
    return tx * vt - rx / r * inflow, tz * vt - rz / r * inflow


wx = np.zeros_like(t)
wz = np.zeros_like(t)
for i in range(len(t)):
    wx[i], wz[i] = wind_at(0, 0, i)
wx += 1.6 + 3.5 * in_eye * np.sin(t * .7)
wz += -2.4 * (1 - smooth(32, 36, t)) * (1 - in_eye) + 2.0 * smooth(32, 36, t)
gust = 1 + band_noise([.17, .33, .61, 1.13, 2.2], [1, .8, .6, .4, .25], 11) * .45
wx *= gust
wz *= gust
wspd = np.hypot(wx, wz)

rain = keys([(0, 0), (6.5, 0), (9, .12), (11, .32), (13, .5), (15, .65), (16, .85), (20.3, .75), (20.95, .035),
             (28.7, .045), (29.1, .95), (31.4, .75), (33, .4), (35, .22), (38, .13), (42, .08)])
hail = keys([(0, 0), (7.6, 0), (8.6, .09), (10.4, .35), (12.5, .62), (14.5, .85), (16, .55), (20.3, .42),
             (20.9, 0), (28.8, 0), (29.2, .55), (31, .3), (32.8, 0), (42, 0)])
wet = keys([(0, 0), (8, .02), (12, .18), (16, .45), (20.5, .7), (29, .75), (32, 1.0), (42, 1.0)])
expo = keys([(0, 1.0), (10, 1.04), (14.5, 1.16), (16, 1.22), (20.4, 1.2), (21.6, 1.16), (24, 1.1), (28.6, 1.16),
             (29.3, 1.28), (31.2, 1.14), (32.6, 1.08), (35, .98), (38, .95), (42, .95)])
sun = keys([(0, 1.0), (7, .98), (11, .86), (14, .66), (16, .55), (20.5, .55), (28.8, .55), (30.6, .6), (31.7, 1.45),
            (33.5, 1.2), (37, 1.22), (42, 1.2)])
rainbow = keys([(0, 0), (32.6, 0), (34.6, .35), (36.8, .85), (38.6, 1.0), (42, 1.0)])
dust = keys([(0, 0), (12.5, 0), (14.4, .18), (15.2, .35), (15.6, 1.0), (16.7, .78), (17.5, 1.0), (18.9, .82), (19.7, 1.0),
             (20.3, .85), (20.9, 0), (28.6, 0), (29.12, 1.15), (30.1, .95), (31.0, .7), (31.9, .22), (33, .05), (42, 0)])
spin_rate = keys([(0, .46), (14, .52), (16, .75), (20.4, .62), (21.8, .27), (27.5, .27), (29, .65), (33, .5), (42, .62)])
spin = np.cumsum(spin_rate) / HZ
rise = np.cumsum(keys([(0, 20), (14, 24), (20.5, 22), (22, 11), (28, 11), (30, 24), (42, 22)])) / HZ
# distance the wind-driven murk has travelled past the eyes
adv_x = np.cumsum(wx) / HZ
adv_z = np.cumsum(wz) / HZ

# ------------------------------------------------------------------ lightning
lightning = []


def bolt(tm, kind, a, b, I, seed):
    lightning.append(dict(t=tm, kind=kind, a=[float(v) for v in a], b=[float(v) for v in b], I=I, seed=seed))


bolt(1.55, 'cg', (255, 0, -720), (150, 590, -640), 1.0, 11)
bolt(5.35, 'cloud', (-210, 545, -500), (90, 575, -470), .85, 23)
bolt(9.22, 'cg', (-335, 0, -520), (-205, 580, -450), 1.0, 31)
bolt(12.28, 'cloud', (120, 520, -335), (-130, 560, -290), .75, 47)
bolt(14.42, 'cg', (96, 0, -168), (22, 540, -215), 1.35, 59)
bolt(18.06, 'cloud', (-62, 190, -118), (34, 400, -92), .75, 61)


def eye_bolt(tm, a0, h0, a1, h1, I, seed):
    i = int(tm * HZ)
    P = lambda a, h: (cx[i] + math.cos(a) * Ri(h) * .9, h, cz[i] + math.sin(a) * Ri(h) * .9)
    lightning.append(dict(t=tm, kind='eye', a=list(map(float, P(a0, h0))), b=list(map(float, P(a1, h1))), I=I, seed=seed,
                          pol=[a0, h0, a1, h1], c=[float(cx[i]), float(cz[i])]))


eye_bolt(21.86, -2.55, 40, -2.0, 300, .5, 71)
eye_bolt(23.38, -.85, 70, -1.75, 440, 1.0, 83)
eye_bolt(25.08, -.75, 250, -1.55, 505, .75, 97)
eye_bolt(26.58, -2.5, 130, -1.6, 480, 1.1, 101)
eye_bolt(28.12, -1.1, 25, -.55, 270, .65, 113)
bolt(30.44, 'cloud', (88, 150, -34), (-46, 380, 42), .8, 127)
bolt(38.46, 'cg', (-118, 0, 545), (-48, 560, 480), .85, 131)
bolt(40.92, 'cloud', (230, 520, 700), (40, 575, 590), .5, 139)

# ------------------------------------------------------------------ power line, farm, birds, chime
POLE_X = -7.6
poles = []
arc_t = {-230: 10.38, -150: 11.86, -110: 12.97, -70: 13.93, -30: 14.88, 10: 15.9, 50: 17.62}
for z in range(-510, 251, 40):
    z_ = z + 10
    if z_ in arc_t:
        tf = arc_t[z_]
    else:
        d = np.hypot(cx - POLE_X, cz - z_)
        hit = np.where(d < 112)[0]
        tf = float(t[hit[0]]) if len(hit) else 99.0
        if tf < .2:
            tf = -5.0
    poles.append(dict(x=POLE_X, z=float(z_), tf=float(tf), lean=float(rng.uniform(.9, 1.52)),
                      az=float(rng.uniform(-.5, .5) + (0 if z_ < 30 else .8)), stay=float(rng.random())))
arcs = [dict(t=v, p=[POLE_X, 8.6, float(k)], I=1.0, seed=int(abs(k)) + 5) for k, v in arc_t.items()]
arcs += [dict(t=v + dt, p=[POLE_X + .5, h, float(k) + 3], I=s, seed=int(abs(k) + dt * 100)) for k, v in [(-70, 13.93), (-30, 14.88)]
         for dt, h, s in [(.42, 5.0, .35), (.95, 2.0, .22)]]

farm = dict(house=[-25.0, 0.0, -50.0], barn=[47.0, 0.0, -84.0], pump=[15.5, 0.0, -35.0], chimepost=[3.35, 0.0, -4.9],
            tvane=13.15, tpump=14.82, tchime=15.34, tbarn=13.35, thouse=13.45)

# chime: hanging until it is torn off; it drifts back through the eye; it falls into the road after
CH_EYE = [(22.2, -6.2, 3.1, -4.9), (23.35, -2.45, 3.95, -3.35), (24.55, -.72, 4.5, -2.75), (25.75, .68, 4.9, -2.68),
          (26.9, 1.75, 5.65, -3.15), (28.5, 4.6, 7.2, -4.6)]
CH_FALL = [(32.45, 3.9, 6.6, -6.4), (32.8, 2.15, 3.9, -5.35), (33.05, 1.28, 1.7, -4.62), (33.24, .95, .075, -4.25)]
strikes = []


def strike(tm, s):
    strikes.append([round(float(tm), 4), round(float(s), 3)])


tm = .22
while tm < 15.3:
    w = float(smooth(5, 14.8, np.array(tm)))
    strike(tm, .16 + .55 * w + rng.uniform(-.07, .1))
    if w > .35 and rng.random() < .6:
        strike(tm + rng.uniform(.04, .1), .12 + .4 * w)
    tm += rng.uniform(.55, 1.15) * (1 - w) + rng.uniform(.1, .22) * w
for dt, s in [(0, 1.2), (.045, 1.0), (.1, .9), (.17, .75), (.27, .5), (.4, .35)]:
    strike(farm['tchime'] + dt, s)
for tm, s in [(22.75, .2), (23.22, .34), (23.74, .22), (24.18, .44), (24.4, .2), (25.12, .36), (25.9, .26), (26.48, .4), (26.63, .18), (27.5, .2)]:
    strike(tm, s)
for tm, s in [(33.24, .95), (33.31, .6), (33.4, .42), (33.55, .25), (33.8, .12), (40.55, .14), (40.92, .07)]:
    strike(tm, s)
strikes.sort()

# the flock that leaves ahead of it
birds = dict(t0=.0, n=46)

T = dict(wallIn=15.5, eyeIn=20.55, ear=20.72, pass_=24.75, eyeOut=28.95, wall2=29.0, clear=31.55, turn0=33.75, turn1=38.25,
         chimeRip=farm['tchime'], chimeLand=33.24, fade0=41.25, fade1=42.0)


def r(a, n=4):
    return [round(float(v), n) for v in a]


track = dict(
    camx=r(cam_x), camy=r(cam_y), camz=r(cam_z), yaw=r(cam_yaw), pitch=r(cam_pitch), roll=r(cam_roll), fov=r(fov, 3),
    headyaw=r(yaw, 3),
    cx=r(cx, 3), cz=r(cz, 3), dist=r(dist, 2), rs=r(rs), lean=r(lean),
    inWall=r(in_wall), inEye=r(in_eye), wx=r(wx, 3), wz=r(wz, 3), wspd=r(wspd, 3), rain=r(rain), hail=r(hail), wet=r(wet),
    expo=r(expo), sun=r(sun), rainbow=r(rainbow), dust=r(dust), spin=r(spin, 5), rise=r(rise, 3), advx=r(adv_x, 3),
    advz=r(adv_z, 3), shake=r(shake_amp), rope=r(rope),
)
out = dict(dur=DUR, fps=FPS, n=int(DUR * FPS), hz=HZ, T=T, track=track, passes=passes, lightning=lightning, arcs=arcs,
           poles=poles, farm=farm, chime=dict(eye=CH_EYE, fall=CH_FALL, strikes=strikes), birds=birds)
os.makedirs(os.path.join(ROOT, 'web'), exist_ok=True)
with open(os.path.join(ROOT, 'web', 'beats.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, separators=(',', ':'))
for s in (0, 4, 8, 11, 13, 15.5, 18, 20.5, 24.75, 29, 31, 33, 36, 40):
    i = int(s * HZ)
    print('t=%5.2f dist %6.1f  wind %5.1f (%6.1f,%6.1f)  yaw %6.1f pitch %5.1f' % (s, dist[i], wspd[i], wx[i], wz[i], cam_yaw[i], cam_pitch[i]))
print('poles falling:', [(p['z'], round(p['tf'], 2)) for p in poles if 0 < p['tf'] < 42])
