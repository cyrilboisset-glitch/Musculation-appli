# Construit le corps 3D réaliste (MakeHuman) : morphologie, squelette simplifié, poids de peau, masques musculaires,
# vêtements / yeux / sourcils / cils ajustés au corps, occlusion ambiante, textures de peau.
# Usage : python3 build_body.py <données MakeHuman> <packs décompressés> <sortie>
import json, sys, glob, numpy as np
from PIL import Image, ImageFilter
MH, PK, OUT = sys.argv[1:4]

# ---------- maillage de base ----------
V = []; F = []; G = []; FT = []; VT = []; grp = 'body'
for ln in open(MH + '/3dobjs_base.obj'):
    if ln.startswith('v '):
        V.append([float(x) for x in ln.split()[1:4]])
    elif ln.startswith('vt '):
        VT.append([float(x) for x in ln.split()[1:3]])
    elif ln.startswith('g '):
        grp = ln.split()[1]
    elif ln.startswith('f '):
        F.append([int(t.split('/')[0]) - 1 for t in ln.split()[1:]]); G.append(grp)
        FT.append([int(t.split('/')[1]) - 1 for t in ln.split()[1:]])
V = np.array(V, dtype=np.float64); VT = np.array(VT)

# ---------- morphologie ----------
T = np.load(MH + '/targets.npz', allow_pickle=True)
def tg(name, w):
    if w == 0: return
    k = 'targets/' + name
    V[T[k + '.index']] += w * T[k + '.vector'].astype(np.float64) * 1e-3
mus = {'average': .35, 'max': .65}; wei = {'average': .85, 'min': .15}
for m, wm in mus.items():
    for g, wg in wei.items():
        w = wm * wg
        tg('macrodetails/universal-male-young-%smuscle-%sweight' % (m, g), w)
        tg('macrodetails/height/male-young-%smuscle-%sweight-maxheight' % (m, g), w * .25)
        tg('macrodetails/proportions/male-young-%smuscle-%sweight-idealproportions' % (m, g), w * .8)
tg('macrodetails/caucasian-male-young', 1)
for n, w in [('torso/torso-vshape-incr', .45), ('torso/torso-muscle-pectoral-incr', .35), ('torso/torso-muscle-dorsi-incr', .4),
             ('stomach/stomach-pregnant-decr', .45), ('stomach/stomach-tone-incr', .4) if 'targets/stomach/stomach-tone-incr.index' in T else ('stomach/stomach-pregnant-decr', 0),
             ('buttocks/buttocks-volume-incr', .15)]:
    tg(n, w)
for s in 'lr':
    for n, w in [('upperarm-muscle-incr', .45), ('upperarm-shoulder-muscle-incr', .45), ('lowerarm-muscle-incr', .35),
                 ('upperleg-muscle-incr', .35), ('lowerleg-muscle-incr', .35), ('upperarm-fat-decr', .4), ('upperleg-fat-decr', .3)]:
        tg('armslegs/%s-%s' % (s, n), w)

# ---------- squelette ----------
S = json.load(open(MH + '/rigs_default.mhskel'))
JP = {k: V[v].mean(0) for k, v in S['joints'].items()}
KEEP = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head']
for s in 'LR':
    KEEP += [n + '.' + s for n in ['pelvis', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot', 'toe1-1',
             'clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist',
             'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4', 'finger1-1', 'finger1-2', 'finger1-3']
             + ['finger%d-%d' % (f, j) for f in range(2, 6) for j in range(1, 4)]]
B = S['bones']
def kept(n):
    while n not in KEEP: n = B[n]['parent']
    return n
# orteils : tous ramenés sur toe1-1 (un seul « avant-pied »)
def remap(n):
    if n.startswith('toe') and not n.startswith('toe1-1'):
        return 'toe1-1.' + n[-1]
    return kept(n)
head = {n: JP[B[n]['head']] for n in KEEP}; tail = {n: JP[B[n]['tail']] for n in KEEP}

# échelle : jambe (hanche -> cheville) = 87 cm comme le moteur 2D ; sol à y = 0
leg = np.linalg.norm(head['upperleg01.L'] - head['lowerleg01.L']) + np.linalg.norm(head['lowerleg01.L'] - head['foot.L'])
SC = 87.0 / leg
body_idx = sorted({i for f, g in zip(F, G) if g == 'body' for i in f})
y0 = V[body_idx, 1].min()
V = (V - [0, y0, 0]) * SC
for d in (head, tail):
    for n in d: d[n] = (d[n] - [0, y0, 0]) * SC
JP = {k: (v - [0, y0, 0]) * SC for k, v in JP.items()}

yk = head['lowerleg01.L'][1]; yh = head['upperleg01.L'][1]
short_cut = yk + (yh - yk) * .45           # bas du short : un peu au-dessus de mi-cuisse
# ---------- poids ----------
Wt = json.load(open(MH + '/rigs_default_weights.mhw'))['weights']
NV = len(V); BI = {n: i for i, n in enumerate(KEEP)}
acc = [dict() for _ in range(NV)]; raw = [dict() for _ in range(NV)]
for bn, lst in Wt.items():
    k = remap(bn)
    for vi, w in lst:
        acc[vi][k] = acc[vi].get(k, 0) + w; raw[vi][bn] = w

# ---------- faces retenues ----------
parts = {'skin': [], 'short': [], 'hair': [], 'eye': []}
for f, g in zip(F, G):
    if g == 'body': parts['skin'].append(f)
    elif g == 'helper-tights':
        ys = V[f, 1]
        if ys.min() > short_cut and ys.max() < head['spine04'][1] + 1.5: parts['short'].append(f)
    elif g == 'helper-hair':
        parts['hair'].append(f)
    elif g in ('helper-l-eye', 'helper-r-eye'): parts['eye'].append(f)

# ---------- normales (sur la peau) ----------
def normals(faces):
    N = np.zeros((NV, 3))
    for f in faces:
        p = V[f];
        if len(f) == 4:
            n = np.cross(p[2] - p[0], p[3] - p[1])
        else:
            n = np.cross(p[1] - p[0], p[2] - p[0])
        N[f] += n
    l = np.linalg.norm(N, axis=1, keepdims=True); l[l == 0] = 1
    return N / l
N = normals(parts['skin'] + parts['short'] + parts['hair'] + parts['eye'])

# ---------- masques musculaires (peau seulement), lissés ----------
def W(vi, *pre):
    return sum(w for b, w in raw[vi].items() if any(b.startswith(p) for p in pre))
def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
M = ['pec', 'abs', 'obl', 'dos', 'trap', 'lomb', 'glu', 'delt', 'bic', 'tri', 'fa', 'quad', 'isch', 'psoas', 'calf']
mk = np.zeros((NV, 16))
ysh = head['upperarm01.L'][1]; ycl = head['clavicle.L'][1]; ynip = (ysh + head['spine02'][1]) / 2 - 3
ysp3 = head['spine03'][1]; ysp4 = head['spine04'][1]; ysp5 = head['spine05'][1]; ypel = head['upperleg01.L'][1]
xsh = abs(head['upperarm01.L'][0]); ywaist = head['spine04'][1] + .5
for vi in body_idx:
    x, y, z = V[vi]; nx, ny, nz = N[vi]; ax = abs(x)
    arm = W(vi, 'upperarm', 'shoulder01'); fa = W(vi, 'lowerarm', 'wrist')
    trunk = W(vi, 'spine', 'breast', 'clavicle', 'pelvis', 'root')
    up_leg = W(vi, 'upperleg'); lo_leg = W(vi, 'lowerleg')
    fr = ss(.15, .55, nz); bk = ss(.15, .55, -nz)
    # pectoraux : avant du thorax, entre clavicule et bas du pec
    mk[vi, 0] = trunk * fr * ss(ynip - 9, ynip - 4, y) * (1 - ss(ycl - 3, ycl + 1, y)) * ss(1.2, 3.5, ax) * (1 - ss(xsh - 2, xsh + 2, ax))
    # abdominaux : bande centrale
    mk[vi, 1] = trunk * fr * ss(ysp5 - 2, ysp5 + 3, y) * (1 - ss(ynip - 6, ynip - 3, y)) * (1 - ss(6, 9.5, ax))
    # obliques : flancs
    so = ss(.35, .8, abs(nx))
    mk[vi, 2] = trunk * so * ss(ysp5 - 1, ysp5 + 4, y) * (1 - ss(ynip - 8, ynip - 3, y))
    # grand dorsal / dos
    mk[vi, 3] = trunk * bk * ss(ysp3 - 1, ysp3 + 3, y) * (1 - ss(ysh - 4, ysh, y)) * ss(1.5, 4, ax)
    # trapèzes : haut du dos, base du cou
    mk[vi, 4] = (W(vi, 'neck01', 'clavicle', 'spine01') * ss(-.2, .3, -nz + ny * .6)) * ss(ysh - 7, ysh - 2, y) * (1 - ss(ycl + 9, ycl + 13, y))
    # lombaires
    mk[vi, 5] = trunk * bk * ss(ypel + 2, ypel + 5, y) * (1 - ss(ysp3 - 3, ysp3 + 1, y)) * (1 - ss(7, 10, ax))
    # fessiers
    mk[vi, 6] = (W(vi, 'pelvis', 'upperleg01', 'root', 'spine05') * bk) * ss(ypel - 14, ypel - 8, y) * (1 - ss(ypel + 5, ypel + 9, y))
    # deltoïdes : moignon de l'épaule
    dsh = np.linalg.norm(V[vi] - head['upperarm01.L' if x > 0 else 'upperarm01.R'])
    mk[vi, 7] = (1 - ss(7, 12, dsh)) * ss(-.3, .2, ny + abs(nx) * .5) * (W(vi, 'shoulder', 'upperarm01', 'clavicle') > .2)
    # biceps / triceps : avant / arrière du bras (pose A : la flexion du coude se fait vers l'avant)
    mid = (1 - ss(.0, .25, W(vi, 'shoulder01'))) * (1 - ss(.2, .5, fa)) * ss(6, 10, dsh)
    mk[vi, 8] = arm * mid * ss(.05, .5, nz)
    mk[vi, 9] = arm * mid * ss(.05, .5, -nz)
    mk[vi, 10] = fa * (1 - ss(.3, .7, W(vi, 'wrist', 'metacarpal', 'finger')))
    # cuisses : quadriceps devant, ischios derrière, psoas en haut devant
    mk[vi, 11] = up_leg * ss(.0, .45, nz) * (1 - ss(ypel - 4, ypel, y))
    mk[vi, 12] = up_leg * ss(.0, .45, -nz) * (1 - ss(ypel - 10, ypel - 7, y))
    mk[vi, 13] = up_leg * fr * ss(ypel - 12, ypel - 7, y) * (1 - ss(ypel - 1, ypel + 1, y))
    mk[vi, 14] = lo_leg * ss(-.1, .4, -nz) * (1 - ss(.3, .6, W(vi, 'foot', 'toe')))
    # short (tissu) : de mi-cuisse à la taille
    mk[vi, 15] = ss(short_cut - .3, short_cut + .3, y + (2.2 if nz < 0 else 0) * 0) * (1 - ss(ywaist - .25, ywaist + .25, y - nz * 1.2)) * (1 - min(1, arm + fa + W(vi, 'wrist', 'metacarpal', 'finger')))
# lissage laplacien sur le maillage de peau
adj = [set() for _ in range(NV)]
for f in parts['skin']:
    for i in range(len(f)):
        a, b = f[i], f[(i + 1) % len(f)]; adj[a].add(b); adj[b].add(a)
nb = [np.array(sorted(a)) if a else np.array([i]) for i, a in enumerate(adj)]
for it in range(6):
    sm = np.array([.5 * mk[i] + .5 * mk[nb[i]].mean(0) for i in range(NV)])
    mk[:, :15] = sm[:, :15]
sh_ = mk[:, 15].copy(); mk = np.clip(mk / np.maximum(mk.max(0), 1e-6) * 1.15, 0, 1); mk[:, 15] = np.clip(sh_, 0, 1)


# ---------- accessoires MakeHuman (.mhclo) : chaque point est attaché à 3 points du corps ----------
def scl(line):
    a, b, d = line.split()[1:4]; return int(a), int(b), float(d)
def mhclo(path, objpath):
    sc = {}; vs = []; dele = set(); mode = None
    for ln in open(path, errors='ignore'):
        t = ln.split()
        if not t or ln.startswith('#'): continue
        if t[0] in ('x_scale', 'y_scale', 'z_scale'):
            a, b, d = scl(ln); k = 'xyz'.index(t[0][0]); sc[k] = abs(V[a][k] - V[b][k]) / d
        elif t[0] == 'verts': mode = 'v'
        elif t[0] == 'delete_verts': mode = 'd'
        elif mode == 'v' and t[0].lstrip('-').isdigit():
            if len(t) == 1: vs.append(([int(t[0])] * 3, [1, 0, 0], [0, 0, 0]))
            else: vs.append(([int(x) for x in t[:3]], [float(x) for x in t[3:6]], [float(x) for x in t[6:9]]))
        elif mode == 'd':
            q = ln.replace('-', ' - ').split(); i = 0
            while i < len(q):
                if i + 2 < len(q) and q[i + 1] == '-': dele.update(range(int(q[i]), int(q[i + 2]) + 1)); i += 3
                else: dele.add(int(q[i])); i += 1
        elif t[0][0].isalpha(): mode = None
    S3 = np.array([sc.get(k, 1) for k in range(3)])
    ix = np.array([v[0] for v in vs]); w = np.array([v[1] for v in vs]); o = np.array([v[2] for v in vs])
    P = (V[ix] * w[:, :, None]).sum(1) + o * S3
    f = []; ft = []; vt = []
    for ln in open(objpath, errors='ignore'):
        if ln.startswith('vt '): vt.append([float(x) for x in ln.split()[1:3]])
        elif ln.startswith('f '):
            f.append([int(t.split('/')[0]) - 1 for t in ln.split()[1:]]); ft.append([int(t.split('/')[1]) - 1 for t in ln.split()[1:]])
    return dict(P=P, ix=ix, w=w, f=f, ft=ft, vt=np.array(vt), dele=dele)
def one(p): return glob.glob(PK + '/' + p)[0]
def cloth(d):
    d = one(d); return mhclo(glob.glob(d + '/*.mhclo')[0], glob.glob(d + '/*.obj')[0])
SY = 'makehuman_system_assets_cc0/'
A = {'sh': cloth('pants03_ccby/clothes/mindfront_male_swimming_trunks_01'),
     'br': cloth(BROW if 'BROW' in globals() else SY + 'eyebrows/eyebrow012'),
     'la': cloth(SY + 'eyelashes/eyelashes01'),
     'ey': mhclo(MH + '/eyes_high-poly_high-poly.mhclo', MH + '/eyes_high-poly_high-poly.obj')}
dele = A['sh']['dele']

# ---------- normales lisses d'une pièce ----------
def nrms(P, faces):
    n = np.zeros_like(P)
    for f in faces:
        p = P[f]; c = np.cross(p[2] - p[0], (p[3] if len(f) == 4 else p[0]) - p[1]) if len(f) == 4 else np.cross(p[1] - p[0], p[2] - p[0])
        n[f] += c
    l = np.linalg.norm(n, axis=1, keepdims=True); l[l == 0] = 1
    return n / l
def tri(fs):
    return np.array([t for f in fs for t in ([f[0], f[1], f[2]], [f[0], f[2], f[3]])[:len(f) - 2]])

# ---------- occlusion ambiante (lancer de rayons, pose de repos) ----------
import trimesh
sk_f = [f for f, g in zip(F, G) if g == 'body']; sk_ft = [f for f, g in zip(FT, G) if g == 'body']
Nsk = nrms(V, sk_f)
occ = trimesh.util.concatenate([trimesh.Trimesh(V, tri(sk_f), process=False), trimesh.Trimesh(A['sh']['P'], tri(A['sh']['f']), process=False)])
from trimesh.ray.ray_pyembree import RayMeshIntersector
RM = RayMeshIntersector(occ)
rng = np.random.default_rng(1); ND = 96
u = rng.random((ND, 2)); ph = 2 * np.pi * u[:, 0]; r = np.sqrt(u[:, 1])
loc = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - u[:, 1])], 1)
def ao(P, N, dist=28.):
    a = np.where(np.abs(N[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]]); t = np.cross(a, N); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; b = np.cross(N, t)
    D = loc[None, :, 0:1] * t[:, None] + loc[None, :, 1:2] * b[:, None] + loc[None, :, 2:3] * N[:, None]
    O = np.repeat((P + N * .12)[:, None], ND, 1).reshape(-1, 3); D = D.reshape(-1, 3)
    h, ri, _ = RM.intersects_location(O, D, multiple_hits=False)
    v = np.zeros(len(O)); d = np.linalg.norm(h - O[ri], axis=1); v[ri] = np.clip(1 - d / dist, 0, 1) ** .7
    return 1 - v.reshape(-1, ND).mean(1)
AOsk = np.ones(NV); bi = np.array(body_idx); AOsk[bi] = ao(V[bi], Nsk[bi])
AOsk = np.array([.5 * AOsk[i] + .5 * AOsk[nb[i]].mean() for i in range(NV)])

# finesse (oreilles, nez, doigts) : la lumière traverse la peau
thin = np.zeros(NV); ye, ze = JP['eye.L____head'][1:3]
for vi in body_idx:
    x, y, z = V[vi]
    ear = ss(6.6, 7.6, abs(x)) * ss(ye - 6.5, ye - 5, y) * (1 - ss(ye + 3, ye + 4.5, y)) * (W(vi, 'head', 'special', 'temporalis') > .3)
    thin[vi] = max(.6 * ear, .3 * W(vi, 'finger'))
thin = np.array([.5 * thin[i] + .5 * thin[nb[i]].mean() for i in range(NV)])

# ---------- textures de peau (2048 x 2048) ----------
import numba
TS = 2048
@numba.njit
def raster(uv, val, tris, S):
    im = np.zeros((S, S)); 
    for k in range(tris.shape[0]):
        a, b, c = tris[k]; x0, y0 = uv[a]; x1, y1 = uv[b]; x2, y2 = uv[c]
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-9: continue
        for y in range(max(0, int(min(y0, y1, y2)) - 1), min(S - 1, int(max(y0, y1, y2)) + 2)):
            for x in range(max(0, int(min(x0, x1, x2)) - 1), min(S - 1, int(max(x0, x1, x2)) + 2)):
                w1 = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / d; w2 = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / d
                if w1 >= -.02 and w2 >= -.02 and w1 + w2 <= 1.02: im[y, x] = val[a] * (1 - w1 - w2) + val[b] * w1 + val[c] * w2
    return im
sk_t = tri(sk_f); sk_tt = tri(sk_ft); UVp = np.stack([VT[:, 0] * TS, (1 - VT[:, 1]) * TS], 1)
def bake(attr):
    v = np.zeros(len(VT)); v[sk_tt.ravel()] = attr[sk_t.ravel()]; return raster(UVp, v, sk_tt, TS)
def img(p, m='RGB'): return np.asarray(Image.open(one(p)).convert(m)).astype(np.float64) / 255
def blur(a, s):
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(a, s if a.ndim == 2 else (s, s, 0))
dif = img(SY + 'skins/middleage_caucasian_male/*diffuse.png'); nr = img('skins02_cc0/skins/mindfront_aksel_skin/*NRM.png'); sp = img('skins02_cc0/skins/mindfront_aksel_skin/*SPEC.png', 'L')
# tête du relief : le côté abîmé est remplacé par le miroir du côté sain (axe de symétrie du dépliage)
hx = 1290
mid = {ft for f, tt in zip(sk_f, sk_ft) for vi, ft in zip(f, tt) if abs(V[vi, 0]) < .05 and V[vi, 1] > ye - 9 and V[vi, 2] > ze}
cen = np.median([UVp[i, 1] for i in mid if UVp[i, 0] > hx])
cc = int(round(cen)); hgt = min(cc, TS - cc) - 1
top = nr[cc - hgt:cc, hx:]; bot = nr[cc + 1:cc + 1 + hgt, hx:][::-1].copy(); bot[..., 1] = 1 - bot[..., 1]; nr[cc - hgt:cc, hx:] = bot
sp[cc - hgt:cc, hx:] = sp[cc + 1:cc + 1 + hgt, hx:][::-1]
soft = blur(nr, 1.6); nr = .72 * soft + .28 * nr                       # relief musculaire net, grain adouci (les pores sont ajoutés au rendu)
hd_ = np.zeros((TS, TS)); hd_[:, hx:] = 1; hd_ = blur(hd_, 10); fr_ = blur(bake(np.array([ss(ye + 1.5, ye + 3.5, V[i, 1]) * (V[i, 2] > ze - 6) * 1. for i in range(NV)])), 12)
k_ = (1 - .5 * hd_) * (1 - .55 * fr_); nr = .5 + (nr - .5) * k_[..., None]
n = nr * 2 - 1; nx, ny = n[..., 0], n[..., 1]
# hauteur par intégration de Fourier -> creux et bosses
fy, fx = np.meshgrid(np.fft.fftfreq(TS), np.fft.fftfreq(TS), indexing='ij'); q = (2j * np.pi * fx) ** 2 + (2j * np.pi * fy) ** 2; q[0, 0] = 1
gx, gy = -nx, ny
H = np.real(np.fft.ifft2((2j * np.pi * fx * np.fft.fft2(gx) + 2j * np.pi * fy * np.fft.fft2(gy)) / q)); H -= H.mean()
cav = np.clip((H - blur(H, 26)) / 14, -1, 1); fine = np.clip((H - blur(H, 3)) / .5, -1, 1)
W_ = lambda *p: np.array([W(vi, *p) if raw[vi] else 0 for vi in range(NV)])
Z = V[:, 2]; Y = V[:, 1]; X = V[:, 0]
isH = np.array([W(vi, 'head', 'jaw', 'oris', 'levator', 'risorius', 'orbicularis', 'oculi', 'temporalis', 'special', 'neck03') for vi in range(NV)])
jaw = np.clip(isH, 0, 1) * (1 - ss(ye - 7.0, ye - 4.6, Y - np.abs(X) * .50)) * ss(ye - 15.5, ye - 12.5, Y) * ss(ze - 9, ze - 5.5, Z)
lips = np.clip(W_('oris') * 1.5, 0, 1)
bj = blur(bake(jaw), 5); 
rs = np.random.default_rng(3); no = rs.random((TS, TS)); dots = np.clip((blur(no, .8) - .5) * 9, 0, 1); mot = blur(rs.normal(size=(TS, TS)), 30); mot /= mot.std(); mo2 = blur(rs.normal(size=(TS, TS)), 7); mo2 /= mo2.std()
lum = dif.mean(2, keepdims=True); redlip = np.clip((dif[..., 0] - dif[..., 1] - .27) * 9, 0, 1)
bj = bj * (1 - blur(redlip, 2)); 
d = dif.copy()
d = lum + (d - lum) * 1.12                                    # un peu plus de saturation
d *= (np.array([.90, .835, .80]))                              # teint légèrement hâlé
d *= 1 + .16 * np.minimum(cav, 0)[..., None] * [.8, 1., 1.05] + .05 * np.maximum(cav, 0)[..., None]
d *= 1 + .03 * fine[..., None]
d *= 1 + (.018 * mot[..., None] * [.4, 1, 1.1]) + (.012 * mo2[..., None] * [.4, 1, 1.1])   # marbrures sanguines
d = d * (1 - bj[..., None] * (.10 + .20 * dots[..., None]) * [.85, .8, .72])               # barbe naissante
hairm = np.clip((.52 - blur(lum[..., 0], 5)) * 9, 0, 1) * (np.arange(TS)[None] > hx); d *= 1 - .55 * hairm[..., None] * [.85, .95, 1.]
rgh = np.clip(.50 + (.5 - sp) * .5 + .10 * hairm + .05 * bj - .10 * redlip - .04 * fine, .28, .8)
Image.fromarray((np.clip(d, 0, 1) * 255).astype(np.uint8)).save(OUT + '/skin_d.webp', quality=86, method=6)
nn = np.stack([nr[..., 0], nr[..., 1], rgh], 2)
Image.fromarray((np.clip(nn, 0, 1) * 255).astype(np.uint8)).save(OUT + '/skin_n.jpg', quality=88, subsampling=0)

# ---------- sortie ----------
blob = b''; off = {}
def put(name, arr):
    global blob
    while len(blob) % 4: blob += b'\0'
    off[name] = [len(blob), arr.size, str(arr.dtype)]; blob += arr.tobytes()
def skinw(ds):
    J4 = np.zeros((len(ds), 4), np.uint8); W4 = np.zeros((len(ds), 4), np.uint8)
    for k, d in enumerate(ds):
        it = sorted(d.items(), key=lambda t: -t[1])[:4] or [('head', 1.)]; s = sum(w for _, w in it)
        ws = [int(round(w / s * 255)) for _, w in it]; ws[0] += 255 - sum(ws)
        for j, (b, w) in enumerate(it): J4[k, j] = BI[b]; W4[k, j] = ws[j]
    return J4, W4
u8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
def part(nm, P, N, f, ft, vt, ds, m=None, c=None):
    key = {}; vi = []; ti = []; T3 = []
    for a, b in zip(f, ft):
        r = []
        for i, j in zip(a, b):
            if (i, j) not in key: key[(i, j)] = len(vi); vi.append(i); ti.append(j)
            r.append(key[(i, j)])
        T3 += [r[0], r[1], r[2]] + ([r[0], r[2], r[3]] if len(r) == 4 else [])
    J4, W4 = skinw([ds[i] for i in vi])
    put(nm + '_pos', np.round(P[vi] * 100).astype(np.int16).ravel()); put(nm + '_nrm', np.round(N[vi] * 127).astype(np.int8).ravel())
    put(nm + '_uv', np.round(np.clip(vt[ti], 0, 1) * 65535).astype(np.uint16).ravel()); put(nm + '_j', J4.ravel()); put(nm + '_w', W4.ravel())
    if m is not None: put(nm + '_m', u8(m[vi]).ravel())
    if c is not None: put(nm + '_c', u8(c[vi]).ravel())
    assert len(vi) < 65536; put(nm + '_t', np.array(T3, np.uint16)); print(nm, len(vi), 'sommets', len(T3) // 3, 'triangles')
    return len(vi)
nv = {}
keep = [k for k, f in enumerate(sk_f) if not all(i in dele for i in f)]
# implantation des cheveux (front, tempes, pattes, tour d'oreille, nuque)
zr = V[:, 2] - ze
thr = ye + np.interp(zr, [-23, -18, -14.5, -12.8, -11.2, -9.6, -8.2, -7.0, -5.0, -3.0, 0, 3], [-7.2, -7, -5, -1.5, 2.8, 1.6, -1.2, 1.8, 4.8, 5.7, 6.1, 6.3]) - .35 * np.cos(np.clip(V[:, 0] / 3.2, -3, 3))
earv = ss(6.9, 7.5, np.abs(V[:, 0])) * (V[:, 1] < ye + 2.6) * (zr > -13.5) * (zr < -6.6)
hairv = ss(-.9, 1.1, V[:, 1] - thr) * (np.clip(isH, 0, 1) > .3) * (1 - earv)
hairv = np.array([.5 * hairv[i] + .5 * hairv[nb[i]].mean() for i in range(NV)])
hbk = blur(bake(hairv), 4); d *= 1 - .45 * hbk[..., None] * [.9, .96, 1.]
Image.fromarray((np.clip(d, 0, 1) * 255).astype(np.uint8)).save(OUT + '/skin_d.webp', quality=86, method=6)
print('tête x', np.abs(V[isH > .3, 0]).max().round(1), 'z', zr[isH > .3].min().round(1), 'y', (V[isH > .3, 1].max() - ye).round(1))
under = np.zeros(NV); under[list(dele)] = 1
under = np.array([max(under[i], .6 * under[nb[i]].max()) for i in range(NV)])   # peau cachée par le short : légèrement rentrée
C = np.stack([AOsk, thin, hairv, under], 1)
nv['sk'] = part('sk', V, Nsk, [sk_f[k] for k in keep], [sk_ft[k] for k in keep], VT, acc, mk, C)
for nm in ('sh', 'br', 'la', 'ey'):
    a = A[nm]; P = a['P']; N_ = nrms(P, a['f']); ds = []
    for ix, w in zip(a['ix'], a['w']):
        d = {}
        for i, x in zip(ix, np.clip(w, 0, None) / max(1e-6, np.clip(w, 0, None).sum())):
            for b, y in acc[i].items(): d[b] = d.get(b, 0) + x * y
        ds.append(d if nm == 'sh' else {'head': 1.})
    if nm == 'sh':
        m = np.clip((mk[a['ix']] * a['w'][:, :, None]).sum(1), 0, 1); m[:, 15] = 0
        c = np.stack([ao(P, N_)] + [np.zeros(len(P))] * 3, 1); nv[nm] = part(nm, P, N_, a['f'], a['ft'], a['vt'], ds, m, c)
    elif nm == 'ey':                                        # cornée (coquille transparente) séparée du globe
        co = [k for k, t in enumerate(a['ft']) if all(a['vt'][j][0] > .86 and a['vt'][j][1] < .14 for j in t)]; cs = set(co); ot = [k for k in range(len(a['f'])) if k not in cs]
        for q, ks in (('ey', ot), ('co', co)): nv[q] = part(q, P, N_, [a['f'][k] for k in ks], [a['ft'][k] for k in ks], a['vt'], ds)
    else: nv[nm] = part(nm, P, N_, a['f'], a['ft'], a['vt'], ds)
# cuir chevelu : base des cheveux courts (épaisseur créée au rendu), longueur = dégradé court sur les côtés
hf = [k for k in range(len(sk_f)) if max(hairv[i] for i in sk_f[k]) > .06]
hl = hairv ** 1.3 * (.14 + 1.0 * ss(ye + 4.2, ye + 9.5, V[:, 1])) * (.45 + .55 * ss(.2, .95, hairv))
nv['ha'] = part('ha', V, Nsk, [sk_f[k] for k in hf], [sk_ft[k] for k in hf], VT, acc, None, np.stack([AOsk, hairv, np.clip(hl, 0, 1), np.zeros(NV)], 1))
meta = {'bones': [{'n': n, 'p': (BI[B[n]['parent']] if B[n]['parent'] else -1), 'h': head[n].round(3).tolist(), 't': tail[n].round(3).tolist()} for n in KEEP],
        'nv': nv, 'off': off, 'masks': M, 'eye': np.mean([a for a in A['ey']['P'] if a[0] > 0], 0).round(3).tolist(), 'waist': round(float(A['sh']['P'][:, 1].max()), 2)}
open(OUT + '/body.bin', 'wb').write(blob); json.dump(meta, open(OUT + '/body.json', 'w'))
print('octets', len(blob), 'taille', round(V[body_idx, 1].max(), 1), 'axe tête', cc)

# ---------- textures des accessoires ----------
from PIL import ImageOps
D = 'pants03_ccby/clothes/mindfront_male_swimming_trunks_01/'
g = ImageOps.autocontrast(Image.open(one(D + 'M_Swimming_trunks_01.png')).convert('L').resize((768, 768), 1), cutoff=1); g.save(OUT + '/short_d.webp', quality=70)
Image.open(one(D + 'M_Swimming_trunks_01_NRM.png')).convert('RGB').resize((1024, 1024), 1).save(OUT + '/short_n.jpg', quality=84, subsampling=0)
def rgba(src, dst, w, q=80):
    im = Image.open(one(src)).convert('RGBA'); im = im.resize((w, w * im.height // im.width), 1); im.save(OUT + '/' + dst, quality=q, alpha_quality=90, exact=True); print(dst, im.size)
rgba(SY + 'eyebrows/eyebrow012/*.png', 'brow.webp', 512); rgba(SY + 'eyelashes/eyelashes01/*.png', 'lash.webp', 512); rgba(SY + 'eyes/materials/brownlight_eye.png', 'eye.webp', 1024, 88)
