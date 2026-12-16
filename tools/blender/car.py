# The red car, modelled in Blender by this script alone: a low mid-engine two-seater of nobody's make.
#
#   blender.exe --background --factory-startup --python tools/blender/car.py -- out.glb [--preview folder] [--quick]
#
# 1 the body as a cage of guide lines, rounded off by subdivision   2 wheel arches, intakes, lamps and panel gaps cut
# along drawn lines   3 the glasshouse   4 splitter, sills, diffuser, mirrors, exhausts   5 wheels, discs, calipers
# 6 shade baked on the GPU   7 glb
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[0] if args else 'car-raw.glb'
PREVIEW = args[args.index('--preview') + 1] if '--preview' in args else None
QUICK = '--quick' in args
bpy.ops.wm.read_factory_settings(use_empty=True)

AXLE_F, AXLE_R = 1.36, -1.29
RF, RR = 0.342, 0.356          # tyre radii
ARCH_F, ARCH_R = 0.386, 0.402  # wheel arch radii

# ---------------------------------------------------------------- the body: lines that run its whole length
X = [2.30, 2.10, 1.85, 1.60, 1.36, 1.10, .85, .55, .2, -.2, -.55, -.9, -1.29, -1.65, -1.95, -2.17]
G = dict(
    z0=[.428, .505, .578, .632, .680, .726, .765, .80, .83, .85, .88, .912, .930, .926, .918, .942],
    z1=[.427, .505, .580, .638, .688, .730, .765, .80, .83, .85, .88, .912, .930, .926, .918, .942],
    z2=[.422, .503, .588, .662, .716, .744, .768, .80, .825, .845, .875, .910, .932, .926, .914, .938],
    yc=[.62, .66, .695, .715, .725, .73, .735, .74, .745, .745, .745, .745, .74, .725, .70, .66],
    zc=[.412, .520, .655, .765, .808, .796, .782, .790, .808, .832, .872, .932, .960, .938, .908, .918],
    ys=[.76, .82, .870, .898, .910, .902, .880, .864, .864, .880, .915, .948, .958, .938, .892, .825],
    zs=[.395, .490, .620, .735, .777, .755, .730, .735, .752, .775, .815, .874, .898, .870, .836, .850],
    yw=[.86, .915, .945, .962, .970, .955, .934, .920, .919, .932, .957, .984, .996, .973, .922, .845],
    zw=[.350, .420, .515, .59, .62, .61, .60, .60, .61, .63, .65, .675, .69, .685, .69, .715],
    ym=[.86, .92, .95, .965, .97, .962, .950, .941, .941, .952, .972, .991, .993, .965, .908, .825],
    zm=[.285, .325, .380, .42, .43, .43, .43, .43, .435, .445, .46, .475, .49, .51, .54, .575],
    yl=[.845, .905, .94, .957, .962, .953, .941, .933, .934, .945, .963, .981, .985, .960, .900, .810],
    zl=[.215, .235, .255, .265, .27, .262, .25, .243, .243, .25, .265, .285, .30, .335, .39, .44],
    yb=[.82, .885, .92, .935, .94, .932, .920, .913, .914, .925, .941, .954, .955, .922, .86, .775],
    zb=[.140, .135, .13, .125, .125, .125, .125, .125, .125, .125, .13, .135, .15, .20, .27, .32],
)
g = {k: curve(X, v) for k, v in G.items()}
sweep = curve([2.30, 2.10, 1.85, 1.60, 1.30, -1.40, -1.65, -1.95, -2.17], [.46, .34, .19, .06, 0, 0, -.02, -.09, -.21])
STATIONS = [2.30, 2.20, 2.08, 1.94, 1.78, 1.62, 1.46, 1.30, 1.13, .96, .78, .58, .36, .12, -.12, -.34, -.54, -.72, -.90, -1.08, -1.26, -1.44, -1.62, -1.79, -1.94, -2.06, -2.17]
TOP, SIDE = 5, 4  # segments across half the top, and down a side

def ring(x):
    """Half a section, from the middle of the top, over the shoulder, down the side and in under the floor."""
    v = {k: float(f(x)) for k, f in g.items()}
    top = [(0, v['z0']), (.27, v['z1']), (.51, v['z2']), (v['yc'], v['zc']), (lerp(v['yc'], v['ys'], .62), lerp(v['zc'], v['zs'], .4)), (v['ys'], v['zs'])]
    side = [(v['yw'], v['zw']), (v['ym'], v['zm']), (v['yl'], v['zl']), (v['yb'], v['zb'])]
    bot = [(v['yb'] * k, v['zb'] - 0.004) for k in (.93, .72, .5, .25, 0)]
    sw = float(sweep(x))
    return [(x - sw * (abs(y) / .95) ** 2.3, y, z) for y, z in top + side + bot]

def body_cage():
    rows = [ring(x) for x in STATIONS]
    K = len(rows[0])  # 0..5 top, 6..9 side, 10..14 floor
    V, ids, F, C = [], {}, [], []
    def vert(key, p):
        if key not in ids:
            ids[key] = len(V)
            V.append(p)
        return ids[key]
    def at(i, k, s):
        x, y, z = rows[i][k]
        return vert((i, k, 1 if y == 0 else s), (x, y * s, z))
    for s in (1, -1):
        for i in range(len(rows) - 1):
            for k in range(K - 1):
                q = [at(i, k, s), at(i + 1, k, s), at(i + 1, k + 1, s), at(i, k + 1, s)]
                F.append(q if s > 0 else q[::-1])
        # the two ends: a grid whose rim is the first or last section. Columns follow the top, rows follow the side
        for end, i in ((1, 0), (-1, len(rows) - 1)):
            r = rows[i]
            def cell(a, b):
                # a: row down from the top edge (0..SIDE), b: column out from the middle (0..TOP)
                if a == 0: return at(i, b, s)
                if b == TOP: return at(i, TOP + a, s)
                if a == SIDE: return at(i, K - 1 - b, s)
                yo, zo = r[TOP + a][1], r[TOP + a][2]
                y = yo * [0, .30, .56, .78, .91][b]
                if end > 0:
                    z = lerp([0, .338, .262, .195][a], zo, (y / yo) ** 2)
                    x = STATIONS[0] + [0, .048, .062, .058][a] - float(sweep(STATIONS[0])) * (y / .95) ** 2.3 - .03 * (y / yo) ** 4
                else:
                    z = lerp([0, .785, .630, .475][a], zo, (y / yo) ** 2)
                    x = STATIONS[-1] + [0, .052, .030, .050][a] - float(sweep(STATIONS[-1])) * (y / .95) ** 2.3
                return vert((i, 'cap', a, b, 1 if y == 0 else s), (x, y * s, z))
            for a in range(SIDE):
                for b in range(TOP):
                    q = [cell(a, b), cell(a, b + 1), cell(a + 1, b + 1), cell(a + 1, b)]
                    F.append(q if s * end < 0 else q[::-1])
        # edges kept tight: the shoulder, the tail's lip, the nose, the sill
        for i in range(len(rows) - 1):
            x = STATIONS[i]
            C.append((at(i, 9, s), at(i + 1, 9, s), .75))
            C.append((at(i, 5, s), at(i + 1, 5, s), float(.30 * smoothstep(2.2, 1.7, x) * (1 - .4 * smoothstep(1.2, .6, x) * smoothstep(-.6, .2, x)))))
            C.append((at(i, 8, s), at(i + 1, 8, s), .22))
            # the one line along the flank: above it the side leans to the sky, under it to the road
            C.append((at(i, 7, s), at(i + 1, 7, s), float(.62 * smoothstep(1.25, .9, x) * smoothstep(-1.1, -.7, x))))
        for b in range(TOP): C.append((at(len(rows) - 1, b, s), at(len(rows) - 1, b + 1, s), .85))
        for a in range(SIDE):
            C.append((at(0, TOP + a, s), at(0, TOP + a + 1, s), .12))
            C.append((at(len(rows) - 1, TOP + a, s), at(len(rows) - 1, TOP + a + 1, s), .55))
        for b in range(TOP): C.append((at(0, b, s), at(0, b + 1, s), .18))
    return V, F, C

say('body')
V, F, C = body_cage()
body = Skin(V, F, C, levels=2 if QUICK else 3)

def shape(p, n):
    """Finer modelling than the cage holds: flares round the wheels and two ridges on the bonnet."""
    x, y, z = p.T
    side = smoothstep(.55, .85, np.abs(n[:, 1]))
    o = np.zeros(len(p))
    for ax, rz, R in ((AXLE_F, RF, ARCH_F), (AXLE_R, RR, ARCH_R)):
        r = np.hypot(x - ax, z - rz)
        o += .0095 * np.exp(-((r - R - .004) / .042) ** 2) * side * (z > .2)
    # the bonnet: two soft ridges running in to the nose
    up = smoothstep(.6, .9, n[:, 2])
    ridge = lerp(.22, .44, clamp((2.2 - x) / 1.3))
    o += .007 * np.exp(-((np.abs(y) - ridge) / .045) ** 2) * up * smoothstep(.8, 1.0, x) * smoothstep(2.25, 2.0, x)
    return o
body.bend(shape)

left = lambda c, n: (c[:, 1] > .35) & (n[:, 1] > .2)
front = lambda c, n: (c[:, 0] > 1.75) & (n[:, 0] > .25)
rear = lambda c, n: (c[:, 0] < -1.75) & (n[:, 0] < -.25)
above = lambda c, n: n[:, 2] > .15

def circle(cx, cz, r, n=96): return [(cx + r * math.cos(a), cz + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]

# ---------------------------------------------------------------- 2 cut into it
say('cutting')
body.drop(body.region(circle(AXLE_F, RF, ARCH_F), 'xz', lambda c, n: (c[:, 1] > .5) & (n[:, 2] < .7)))
body.drop(body.region(circle(AXLE_R, RR, ARCH_R), 'xz', lambda c, n: (c[:, 1] > .5) & (n[:, 2] < .7)))
# the cut edge turned in, so the metal has a thickness
def lip(sk, test, move, mat):
    es = [e for e in sk.bm.edges if e.is_boundary and test(np.array((e.verts[0].co + e.verts[1].co) / 2))]
    r = bmesh.ops.extrude_edge_only(sk.bm, edges=es)
    for q in r['geom']:
        if isinstance(q, bmesh.types.BMVert): q.co = np.array(q.co) + move(np.array(q.co))
        elif isinstance(q, bmesh.types.BMFace): q[sk.mat], q[sk.wall] = MAT[mat], 1
for ax, rz, R in ((AXLE_F, RF, ARCH_F), (AXLE_R, RR, ARCH_R)):
    near = lambda p: abs(math.hypot(p[0] - ax, p[2] - rz) - R) < .006 and p[1] > .5
    lip(body, near, lambda p: np.array([(p[0] - ax) * .012, -.028, (p[2] - rz) * .012]), 'paint')

# front: one wide mouth low in the middle, a tall gill at each corner
mouth = body.region([(0, .158), (.34, .160), (.500, .172), (.475, .262), (.36, .322), (.18, .336), (0, .338), (-.2, .338), (-.2, .158)], 'yz', front, sharp=(2,))
body.press(mouth, (-.12, 0, .006), .94, 'gloss', 'mesh')
gill = body.region([(.560, .165), (.750, .178), (.838, .225), (.835, .395), (.800, .372), (.690, .285), (.585, .235)], 'yz', front, sharp=(2, 3))
body.press(gill, (-.13, -.02, .004), .9, 'gloss', 'mesh')
# lamps: a long dark blade laid over each wing, with two lit lines in it
wing = lambda c, n: (n[:, 2] > .1) & (c[:, 0] > 1.4) & (c[:, 1] > .2)
blade = [(2.125, .430), (2.045, .560), (1.930, .680), (1.760, .780), (1.540, .845), (1.600, .765), (1.780, .655), (1.960, .520)]
body.region(blade, 'xy', wing, 'lens', sharp=(0, 4))
body.seam(blade, 'xy', wing, .0036, True, (0, 4))
body.region([(2.070, .470), (1.985, .598), (1.865, .700), (1.700, .785), (1.600, .818), (1.598, .806), (1.695, .772), (1.856, .688), (1.972, .588), (2.056, .466)], 'xy', wing, 'head', sharp=(0, 4, 5, 9))
# bonnet vents that let the air through the nose out again
vent = body.region([(1.83, .215), (1.60, .330), (1.50, .430), (1.585, .435), (1.72, .345), (1.86, .25)], 'xy', lambda c, n: n[:, 2] > .4, sharp=(0, 2))
body.press(vent, (-.035, -.005, -.05), .9, 'gloss', 'mesh')
# the big intake behind the door
scoop = body.region([(-.415, .640), (-.60, .700), (-.80, .742), (-.858, .690), (-.842, .560), (-.775, .455), (-.63, .470), (-.49, .545)], 'xz', left, sharp=(0,))
body.press(scoop, lambda p: np.column_stack([np.full(len(p), -.05), -.05 - .13 * smoothstep(-.42, -.80, p[:, 0]), np.zeros(len(p))]), .94, 'gloss', 'mesh')
# the tail: a dark band across its whole width with the lamps in it, the exhausts high in the middle
band = body.region([(0, .842), (.45, .838), (.69, .815), (.775, .765), (.745, .695), (.58, .640), (.30, .620), (0, .616), (-.2, .616), (-.2, .842)], 'yz', rear, sharp=(3,))
body.press(band, (.055, 0, 0), .985, 'gloss', 'mesh')
under = [(0, .470), (.40, .470), (.58, .452), (.70, .405), (.95, .380), (1.2, .375), (1.2, 0), (-.2, 0), (-.2, .470)]
tailpart = lambda c, n: (c[:, 0] < -1.69) & (n[:, 2] < .6)
body.region(under, 'yz', tailpart, 'plastic', sharp=(5, 6, 7, 8))
# gaps between the panels
door = [(.718, .830), (.722, .755), (.738, .65), (.745, .55), (.742, .40), (.730, .275), (.700, .222), (.645, .205), (.40, .202), (0, .202), (-.18, .205), (-.245, .222), (-.295, .290), (-.350, .42), (-.378, .56), (-.372, .68), (-.356, .755), (-.352, .830)]
body.seam(door, 'xz', lambda c, n: left(c, n) & (n[:, 2] < .55), sharp=())
# over the shoulder and in to the pillar, so the door is a door and not a patch on the side
onto = lambda c, n: (n[:, 2] >= .55) & (c[:, 1] > .55)
body.seam([(.720, .95), (.718, .87), (.690, .80), (.620, .735), (.570, .69)], 'xy', onto)
body.seam([(-.352, .95), (-.356, .88), (-.395, .81), (-.470, .745), (-.53, .70)], 'xy', onto)
body.seam([(1.02, .83), (.985, .62), (.975, .40), (.985, .20)], 'xz', left, .0034)
body.seam([(1.735, .655), (1.93, .575), (2.02, .46), (2.035, .34), (2.04, .24)], 'xz', lambda c, n: left(c, n) & (c[:, 0] > 1.6), .0034)
bonnet = [(1.04, .0), (1.03, .30), (.985, .55), (1.06, .625), (1.40, .640), (1.62, .650), (1.76, .600), (1.945, .440), (2.085, .24), (2.125, .0)]
body.seam(bonnet, 'xy', lambda c, n: n[:, 2] > .4, .0038)
body.seam([(-.43, .80), (-.62, .842), (-.95, .86), (-1.35, .86), (-1.75, .83), (-2.02, .78)], 'xy', lambda c, n: above(c, n) & (c[:, 1] > .5) & (c[:, 0] < -.40), .0034)
body.seam([(-1.665, .62), (-1.80, .66), (-1.93, .70), (-2.06, .715)], 'xz', lambda c, n: left(c, n) & (c[:, 0] < -1.6), .0034)
# a handle that lies flush in the skin: only its outline shows
grip = lambda e: [(-.085, .662 + e), (-.255, .684 + e), (-.271 - e, .673), (-.257, .657 - e), (-.087, .635 - e), (-.070 + e, .648)]
body.region(grip(.0034), 'xz', left, 'gap')
body.region(grip(0), 'xz', left, 'paint')
# under the glass the metal is black, and open where people sit
roofed = lambda c, n: n[:, 2] > .3
body.region([(1.07, 0), (1.01, .27), (.87, .50), (.64, .715), (.30, .732), (-.15, .722), (-.45, .700), (-.80, .650), (-1.15, .580), (-1.50, .495), (-1.72, .41), (-1.74, 0), (-1.74, -.2), (1.07, -.2)], 'xy', roofed, 'plastic', sharp=(0, 11))
hole = body.region([(.97, 0), (.91, .27), (.79, .47), (.64, .61), (.40, .655), (-.10, .655), (-.30, .64), (-.30, 0), (-.30, -.2), (.97, -.2)], 'xy', roofed, sharp=(0, 6, 7))
body.press(hole, lambda p: np.column_stack([np.zeros(len(p)), np.zeros(len(p)), .21 - p[:, 2]]), side='trim', floor='trim')
body.drop([f for f in body.bm.faces if f[body.wall] and all(abs(v.co.y) < 1e-5 for v in f.verts)])
# bare dark strip along the bottom edge
for f in body.bm.faces:
    c = f.calc_center_median()
    if f.normal.z < -.75 and c.z < .4 and not f[body.wall]: f[body.mat] = MAT['plastic']
parts = [body.part()]
hull = BVHTree.FromPolygons(parts[0][0].tolist(), parts[0][1].tolist())
def behind(y, z):
    """x of the tail at this height."""
    return hull.ray_cast(Vector((-4, y, z)), Vector((1, 0, 0)))[0].x
# three lenses set into each lamp
for a, b in ((1.985, .545), (1.900, .622), (1.808, .690)):
    q, n, _, _ = hull.ray_cast(Vector((a, b, 3)), Vector((0, 0, -1)))
    d = (n * .35 + Vector((1, .12, 0))).normalized()
    m = np.array(Vector((0, 1, 0)).rotation_difference(d).to_matrix())
    eye = join([lathe([[.0, .0035], [.0105, .0035], [.0125, .0015], [.0165, .0040], [.0185, .0038], [.0195, -.012]], ['head', 'lens', 'chrome', 'chrome', 'lens'], 32, 30)])
    eye = moved(outward(eye), m, np.array(q) + np.array(n) * .0015)
    parts += [eye, flip(eye)]

# ---------------------------------------------------------------- 3 the glasshouse
say('glasshouse')
CX = [1.10, .88, .64, .38, .12, -.15, -.45, -.80, -1.15, -1.50, -1.80]
c = {k: curve(CX, v) for k, v in dict(
    zc=[.690, .825, .960, 1.070, 1.135, 1.156, 1.140, 1.088, 1.022, .958, .905],
    wr=[.50, .495, .488, .478, .47, .465, .452, .425, .39, .35, .31],
    zr=[.680, .808, .934, 1.036, 1.095, 1.114, 1.098, 1.050, .988, .930, .880],
    wb=[.750, .752, .752, .750, .746, .740, .722, .672, .600, .520, .45],
    zb=[.64, .70, .745, .775, .79, .80, .815, .85, .87, .86, .83]).items()}
csweep = curve([1.10, .88, .64, .38, .12, -.15, -.6], [.46, .42, .35, .25, .13, .04, 0])
def canopy():
    S = [1.10, .99, .88, .76, .64, .51, .38, .25, .12, -.02, -.16, -.30, -.45, -.62, -.80, -.98, -1.15, -1.33, -1.50, -1.66, -1.80]
    V, F, C, ids = [], [], [], {}
    rows = []
    for x in S:
        v = {k: float(f(x)) for k, f in c.items()}
        m = lambda t: (lerp(v['wr'], v['wb'], t), lerp(v['zr'], v['zb'], t ** 1.12))
        pts = [(0, v['zc']), (v['wr'] * .36, v['zc'] - .003), (v['wr'] * .70, lerp(v['zc'], v['zr'], .34)), (v['wr'] * .93, lerp(v['zc'], v['zr'], .80)), (v['wr'] + .022, v['zr'] - .022), m(.36), m(.68), m(1.0), (v['wb'] + .01, v['zb'] - .12)]
        sw = float(csweep(x))
        rows.append([(x - sw * (y / .75) ** 2, y, z) for y, z in pts])
    K = len(rows[0])
    def at(i, k, s):
        x, y, z = rows[i][k]
        key = (i, k, 1 if y == 0 else s)
        if key not in ids: ids[key] = len(V); V.append((x, y * s, z))
        return ids[key]
    for s in (1, -1):
        for i in range(len(S) - 1):
            for k in range(K - 1):
                q = [at(i, k, s), at(i + 1, k, s), at(i + 1, k + 1, s), at(i, k + 1, s)]
                F.append(q if s > 0 else q[::-1])
            C.append((at(i, 4, s), at(i + 1, 4, s), .25))
    return V, F, C
cab = Skin(*canopy(), levels=2 if QUICK else 3)
# make sure it faces out
if sum(f.normal.z for f in cab.bm.faces) < 0:
    bmesh.ops.reverse_faces(cab.bm, faces=cab.bm.faces[:])
    cab.bm.normal_update()
    for v in cab.bm.verts: v[cab.nrm] = v.normal
screen = [(1.2, 0), (1.15, .30), (.93, .60), (.695, .712), (.50, .648), (.30, .560), (.205, .470), (.245, .25), (.262, 0), (.262, -.2), (1.2, -.2)]
where = lambda c, n: n[:, 2] > -.5
cab.region(screen, 'xy', where, 'glass', sharp=(3, 6))
cab.seam(screen, 'xy', where, .007, True, (3, 6), 'plastic')
window = [(.470, .782), (.370, .838), (.230, .910), (.060, .975), (-.110, 1.006), (-.270, .998), (-.410, .955), (-.530, .888), (-.590, .842), (-.520, .822), (-.2, .782), (.2, .762), (.42, .760)]
sides = lambda c, n: (c[:, 1] > .3) & (n[:, 1] > .3)
cab.region(window, 'xz', sides, 'glass', sharp=(0, 8))
cab.seam(window, 'xz', sides, .010, True, (0, 8), 'gloss')
cab.seam([(-.135, .772), (-.150, .90), (-.175, 1.005)], 'xz', sides, .012, mat='gloss')
# over the engine: dark glass with slats across it
deck = [(-.335, 0), (-.345, .22), (-.400, .365), (-.60, .372), (-1.05, .330), (-1.44, .262), (-1.50, .18), (-1.515, 0), (-1.515, -.2), (-.335, -.2)]
cab.region(deck, 'xy', where, 'glass', sharp=(2,))
cab.seam(deck, 'xy', where, .008, True, (2,), 'plastic')
glasshouse = cab.part()
tree = BVHTree.FromPolygons(glasshouse[0].tolist(), glasshouse[1].tolist())
over = lambda x, y: tree.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))[0].z
for i, x in enumerate((-.66, -.80, -.94, -1.08, -1.22)):
    w, rings = [.335, .318, .298, .276, .252][i], []
    for y in np.linspace(-w, w, 17):
        bow = .05 * (y / w) ** 2
        a, b = x + bow, x - .095 + bow
        za, zb = over(a, y) + .004, over(b, y) + .030 * (1 - (abs(y) / w) ** 8) + .004
        rings.append([(a, y, za - .006), (a, y, za), (b, y, zb), (b, y, zb - .007)])
    parts.append(outward(loft(rings, 'gloss', 25)))
pane = MAT['glass']
parts.append(only(glasshouse, lambda M: M != pane))
glass = only(glasshouse, lambda M: M == pane)
# its lining, seen from inside
P, Fc, N, M = parts[-1]
parts.append((P - np.array([0, 0, .004]), Fc[:, ::-1], -N[:, ::-1], np.full(len(Fc), MAT['trim'])))

# ---------------------------------------------------------------- the cabin
say('cabin')
# the wall behind the seats, cut to the shape of the roof over it
P = glasshouse[0][np.abs(glasshouse[0][:, 0] + .325) < .05]
edge = []
for z in np.linspace(P[:, 2].min() + .02, P[:, 2].max() - .03, 14):
    near = P[np.abs(P[:, 2] - z) < .03]
    if len(near): edge.append((near[:, 1].max() - .025, z))
outline = [(-.325, .60, .30)] + [(-.325, min(y, .62), z - .02) for y, z in edge]
outline = outline + [(x, -y, z) for x, y, z in outline[::-1]]
parts.append(outward(loft([outline, [(x - .02, y, z) for x, y, z in outline]], 'trim', 30)))
# the dash: one soft roll across, a hood over the dials, a small screen
parts.append(outward(loft([[(x - .05 * (y / .64) ** 2, y, z) for x, z in ((.505, .66), (.470, .725), (.478, .768), (.520, .790), (.70, .794), (.93, .765), (.97, .60), (.60, .52))] for y in np.linspace(-.64, .64, 21)], 'trim', 50)))
parts.append(outward(loft([[(.42 + .16 * f, .37 + w * math.cos(a), .775 + .055 * (1 - .4 * f) * max(0, math.sin(a)) ** .7 - (.02 if math.sin(a) < 0 else 0)) for a in np.linspace(0, 2 * math.pi, 20, endpoint=False)] for f, w in ((0, .165), (.5, .17), (1, .15))], 'plastic', 50)))
parts.append(box(.452, 0, .735, .012, .26, .15, 'lens', .004))
axis_, up_ = np.array([-.93, 0, .37]), np.array([.37, 0, .93])
hub_ = np.array([.335, .37, .745])
ring_ = [hub_ + .172 * (math.cos(t) * np.array([0, 1, 0]) + math.sin(t) * up_ * (1 if math.sin(t) > -.6 else .93)) for t in np.linspace(0, 2 * math.pi, 41)]
parts.append(tube(ring_, .0155, 'plastic', 10))
for t in (0, math.pi, -math.pi / 2): parts.append(tube([hub_ - axis_ * .02, hub_ + .165 * (math.cos(t) * np.array([0, 1, 0]) + math.sin(t) * up_)], [.026, .012], 'plastic', 8))
parts.append(tube([hub_, hub_ - axis_ * .22], .03, 'plastic', 10))
# two shells with tan leather, the backs narrowing to a headrest
for y0 in (.37, -.37):
    rings = []
    for t in np.linspace(0, 1, 22):
        z, x = lerp(.30, 1.005, t), lerp(-.015, -.215, t ** .9)
        w = float(curve([0, .35, .62, .74, .80, .93, 1], [.225, .250, .245, .190, .125, .118, .060])(t))
        d = float(curve([0, .5, .78, .9, 1], [.060, .052, .040, .042, .018])(t))
        wrap = float(curve([0, .3, .65, .8, 1], [.05, .085, .06, .015, 0])(t))
        rings.append([(x + d * math.copysign(abs(math.sin(a)) ** .7, math.sin(a)) + wrap * abs(math.cos(a)) ** 3, y0 + w * math.copysign(abs(math.cos(a)) ** .75, math.cos(a)), z) for a in np.linspace(0, 2 * math.pi, 26, endpoint=False)])
    parts.append(outward(loft(rings, 'cloth', 60)))
    parts.append(box(.16, y0, .335, .46, .45, .15, 'cloth', .05))
# someone at the wheel, in a dark jacket
def ball(c, r, mat, n=14):
    c, r = np.array(c), np.array(r)
    return outward(loft([[c + r * np.array([math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b)]) for a in np.linspace(0, 2 * math.pi, n * 2, endpoint=False)] for b in np.linspace(.04, math.pi - .04, n)], mat, 80))
keys = np.array([(.42, .165, .115, .02), (.55, .160, .115, -.02), (.70, .190, .120, -.055), (.79, .205, .100, -.070), (.835, .150, .080, -.072), (.868, .062, .058, -.066)])
ks = [curve(keys[:, 0], keys[:, k]) for k in (1, 2, 3)]
parts.append(outward(loft([[(float(ks[2](z)) + float(ks[1](z)) * math.cos(a), .37 + float(ks[0](z)) * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)] for z in np.linspace(.42, .868, 18)], 'shirt', 70)))
parts.append(tube([(-.066, .37, .85), (-.050, .37, .92)], .050, 'skin', 12))
parts.append(ball((-.035, .37, .955), (.092, .071, .100), 'skin'))
# a full helmet with a dark visor
parts.append(ball((-.048, .37, .968), (.134, .112, .120), 'helmet', 18))
visor = [[(-.048 + (.1385 * math.cos(b)) * math.cos(a), .37 + .1165 * math.cos(b) * math.sin(a), .968 + .1245 * math.sin(b)) for a in np.linspace(-1.12, 1.12, 22)] for b in np.linspace(-.12, .34, 7)]
parts.append(outward(solid(np.array(visor).reshape(-1, 3), [(i * 22 + j, i * 22 + j + 1, i * 22 + j + 23, i * 22 + j + 22) for i in range(6) for j in range(21)], 'lens', 60)))
for s in (1, -1):
    parts.append(limb([(-.07, .37 + s * .185, .785), (.06, .37 + s * .235, .64), (.18, .37 + s * .215, .68), (.315, .37 + s * .172, .775)], [.056, .050, .042, .030], 'shirt'))
    parts.append(ball((.335, .37 + s * .172, .785), (.034, .026, .040), 'skin', 8))
# the engine under its window: two long covers and the pipes between them
for s in (1, -1):
    parts.append(outward(loft([[(x, s * .155 + .075 * math.cos(a), .945 + .045 * math.sin(a) - .05 * ((x + .45) / -.8)) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)] for x in np.linspace(-.46, -1.22, 4)], 'caliper', 60)))
for k in range(5): parts.append(tube([(-.52 - k * .155, -.15, .975 - .01 * k), (-.52 - k * .155, 0, 1.005 - .01 * k), (-.52 - k * .155, .15, .975 - .01 * k)], .022, 'metal', 10))

# ---------------------------------------------------------------- 4 what is bolted on
say('trim')
def plan(y, x0, grow=0.0, rear_=False):
    """x of the body's outline at this y, at the nose or the tail."""
    s = STATIONS[-1] if rear_ else STATIONS[0]
    return s - float(sweep(s)) * (abs(y) / .95) ** 2.3 + (x0 + grow) * (-1 if rear_ else 1)
def blade_of(path_out, path_in, z0, z1, mat):
    """A flat plate between two lines, with a rounded outer edge."""
    rings = []
    for (a, b), (c_, d) in zip(path_out, path_in):
        rings.append([(a - .008 * np.sign(a - c_ or 1), b, z0), (a, b, lerp(z0, z1, .5)), (a - .006 * np.sign(a - c_ or 1), b, z1), (c_, d, z1), (c_, d, z0)])
    return outward(loft(rings, mat, 40))
ys = np.linspace(-.90, .90, 41)
# splitter under the nose
parts.append(blade_of([(plan(y, .080 - .07 * (abs(y) / .9) ** 4), y * (1 + .012 * abs(y))) for y in ys], [(plan(y, -.22), y * .97) for y in ys], .098, .116, 'gloss'))
for s in (1, -1):
    # sills
    xs = np.linspace(.965, -.865, 24)
    # tucked under the door, drawn out of the body behind the front wheel and back into it before the rear one
    swell = [smoothstep(0, .30, k) * (1 - smoothstep(.80, 1, k)) for k in np.linspace(0, 1, 24)]
    rings = [[(x, s * .80, .096), (x, s * (.905 + .034 * w), .096), (x, s * (.916 + .040 * w), .102), (x, s * (.918 + .040 * w), .112), (x, s * (.914 + .030 * w), .124), (x, s * (.908 + .012 * w), .146), (x, s * .890, .180), (x, s * .80, .185)] for x, w in zip(xs, swell)]
    parts.append(outward(loft(rings, 'plastic', 60)))
    # wheel wells
    for ax, rz, R in ((AXLE_F, RF, ARCH_F), (AXLE_R, RR, ARCH_R)):
        P, Fc, N, M = lathe([[R + .010, .965 if ax < 0 else .94], [R - .004, .70], [R - .02, .655], [.08, .645]], 'plastic', 56, 40, arc=(-.62, math.pi + .62))
        n = (N * np.array([1, 0, 1]) * (P[Fc] - np.array([0, 0, 0]))).sum(2).mean()
        well = (P, Fc, N, M) if n < 0 else (P, Fc[:, ::-1], -N[:, ::-1], M)
        well = moved(well, None, (ax, 0, rz))
        parts.append(well if s > 0 else flip(well))
    # mirrors on thin stalks
    rings = []
    for t in np.linspace(0, 1, 10):
        w, h, fx = lerp(.084, .026, t ** 2.6), lerp(.046, .016, t ** 2.2), lerp(.500, .655, t)
        rings.append([(fx - .035 * math.cos(a) * (1 - t), s * (.955 - .012 * t + w * math.copysign(abs(math.cos(a)) ** .75, math.cos(a))), .885 - .004 * t + h * math.copysign(abs(math.sin(a)) ** .75, math.sin(a))) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)])
    parts.append(outward(loft(rings, 'paint', 60)))
    parts.append(outward(loft([[(p[0] - .0005, s * .955 + .9 * (p[1] - s * .955), .885 + .88 * (p[2] - .885)) for p in rings[0]], [(p[0] + .004, s * .955 + .86 * (p[1] - s * .955), .885 + .84 * (p[2] - .885)) for p in rings[0]]], 'chrome', 30)))
    parts.append(tube([(.600, s * .80, .775), (.590, s * .86, .822), (.572, s * .915, .858), (.560, s * .945, .876)], [.022, .016, .014, .018], 'gloss', 12))
    # tail lamps: one thin line each side that turns down at its end, a wider dim one under it
    def strip(pts, z_thick, mat, push):
        rr = []
        for y, z in pts:
            x = plan(y, -.085 + push, 0, True)
            rr.append([(x, s * y, z - z_thick), (x - .006, s * y, z - z_thick * .7), (x - .006, s * y, z + z_thick * .7), (x, s * y, z + z_thick), (x + .03, s * y, z + z_thick), (x + .03, s * y, z - z_thick)])
        return outward(loft(rr, mat, 50))
    line = round_line([(.09, .790), (.40, .788), (.62, .776), (.705, .752), (.712, .725), (.675, .705)], False, 8)
    parts.append(strip(line, .0065, 'tail', .030))
    parts.append(strip(round_line([(.42, .750), (.56, .745), (.64, .733)], False, 8), .013, 'tail', .018))
    # exhausts, high and close together
    pipe = lathe([[.030, .06], [.042, .0], [.048, -.005], [.053, .0], [.053, .16]], ['metal', 'chrome', 'chrome', 'chrome'], 36, 40)
    pipe = moved(pipe, rot('z', -math.pi / 2))
    P, Fc, N, M = pipe
    parts.append((P + np.array([-2.222, s * .115, .690]), Fc, N, M))
    parts.append(moved(lathe([[0, .05], [.036, .05]], 'gap', 24), rot('z', -math.pi / 2), (-2.222, s * .115, .690)))
    # reflectors low at the corners
    parts.append(box(behind(.60, .408) + .004, s * .60, .408, .02, .11, .011, 'tail', .003))
# the diffuser: a rising tray with fins
rings = []
for y in np.linspace(-.74, .74, 13):
    rings.append([(-1.62, y, .145), (-1.80, y, .165), (-1.98, y, .215), (-2.135 + .06 * (abs(y) / .74) ** 3, y, .292), (-2.135 + .06 * (abs(y) / .74) ** 3, y, .330), (-1.62, y, .30)])
parts.append(outward(loft(rings, 'plastic', 30)))
for y in (-.56, -.335, -.112, .112, .335, .56):
    # thick at the root, thin at the edge, bent outward a little toward the tail
    bend_ = lambda x, z: y + (.030 * (y / .56) * clamp((-1.66 - x) / .5) ** 2) * (1 + clamp((.30 - z) / .2))
    edge_ = [(-1.66, .150), (-1.85, .136), (-2.02, .158), (-2.105, .206), (-2.128, .262), (-2.128, .322), (-1.66, .25)]
    r = [[(x, bend_(x, z) + e * (1 if z > .2 else .7), z) for x, z in edge_] for e in (-.008, .008)]
    parts.append(outward(loft(r, 'plastic', 20)))
# and the walls that close it at either side, one piece with the bumper above
for s in (1, -1):
    ring = [(-1.62, .140), (-1.84, .146), (-2.00, .176), (-2.085, .236), (-2.095, .345), (-1.62, .33)]
    parts.append(outward(loft([[(x, s * y, z) for x, z in ring] for y in (.722, .760)], 'plastic', 30)))
# number plate, in the Italian way
plate = join([box(0, 0, 0, .008, .50, .108, 'plate', .002), moved(text('CR 026 ST', .080, .0008, 'ink'), np.array([[0, 0, -1], [-1, 0, 0], [0, 1, 0]]), (-.0052, 0, 0)),
              box(-.0046, .232, 0, .0012, .034, .104, 'ink'), box(-.0046, -.232, 0, .0012, .034, .104, 'ink')])
parts.append(moved(plate, rot('y', -.10), (behind(0, .545) - .012, 0, .545)))
# wipers
parts.append(tube([(.985, .10, .800), (.87, .30, .850), (.735, .52, .884)], [.006, .005, .003], 'plastic', 6))
parts.append(tube([(.985, -.30, .795), (.955, -.10, .818), (.88, .14, .856)], [.006, .005, .003], 'plastic', 6))
car = join(parts)

# ---------------------------------------------------------------- 5 wheels
say('wheels')
def wheel(R, rim, width, n=20 if QUICK else 80):
    """Axle along y, outside at +y. What turns without seeming to, and apart from it the arms, which the page blurs."""
    w, o, arms = width / 2, [], []
    groove = lambda y: [[R - .0002, y - .0065], [R - .0075, y - .0045], [R - .0075, y + .0045], [R - .0002, y + .0065]]
    prof = [[rim - .004, -w * .80], [rim + .010, -w * .90], [lerp(rim, R, .45), -w * 1.0], [lerp(rim, R, .78), -w * .985], [R - .012, -w * .90], [R - .002, -w * .78]]
    for y in (-.52, -.18, .18, .52): prof += groove(y * w)
    prof += [[R - .002, w * .78], [R - .012, w * .90], [lerp(rim, R, .78), w * .985], [lerp(rim, R, .45), w * 1.0], [rim + .012, w * .92], [rim - .004, w * .84]]
    P, Fc, N, M = lathe(prof, 'tyre', n, 32)
    # its profile runs from the inner bead round to the outer one, so it has to be turned to face out
    facing = (N[:, 0] * (P[Fc[:, 0]] * np.array([1, 0, 1]))).sum(1).mean()
    o.append((P, Fc, N, M) if facing > 0 else (P, Fc[:, ::-1], -N[:, ::-1], M))
    # a maker that does not exist, raised on the sidewall
    mid = lerp(rim, R, .60)
    for word, a0 in (('MARESOL', math.pi / 2), ('SPORT R', -math.pi / 2)):
        for k, ch in enumerate(word):
            if ch == ' ': continue
            a = a0 + (k - (len(word) - 1) / 2) * .135
            u, v = np.array([-math.sin(a), 0, math.cos(a)]), np.array([math.cos(a), 0, math.sin(a)])
            o.append(moved(text(ch, .052, .0012, 'sidewall'), np.array([u, v, [0, 1, 0]]).T, v * mid + np.array([0, w * 1.0 + .0006, 0])))
    # the barrel, its lip standing just proud of the tyre's bead
    o.append(lathe([[rim - .004, -w * .82], [rim - .016, -w * .78], [rim - .034, -w * .55], [rim - .040, w * .30], [rim - .030, w * .66], [rim - .014, w * .80], [rim - .011, w * .905], [rim + .001, w * .93], [rim + .005, w * .90], [rim + .003, w * .80]], 'rim', n, 40))
    # ten arms in five pairs, each pair leaving the hub as one
    face = w * .70
    def arm(a0, side):
        rings = []
        for t in np.linspace(0, 1, 14):
            r = lerp(.040, rim - .020, t)
            spread = lerp(.02, .235, smoothstep(.0, 1, t)) * side
            a = a0 + spread
            half = lerp(.0165, .0095, t ** .7) + .006 * smoothstep(.82, 1, t)
            top = face - .030 * math.sin(math.pi * min(1, t * 1.05)) * .6 + .010 * t - .012 * (1 - t) ** 2
            deep = lerp(.040, .022, t)
            ca, sa = math.cos(a), math.sin(a)
            pr = [(-half, -deep), (-half * 1.05, -.006), (-half * .62, 0), (half * .62, 0), (half * 1.05, -.006), (half, -deep)]
            rings.append([(ca * r - sa * u, top + v, sa * r + ca * u) for u, v in pr])
        return outward(loft(rings, 'rim', 28))
    for k in range(5):
        a = k * 2 * math.pi / 5 + math.pi / 2
        arms += [arm(a, 1), arm(a, -1)]
    arms.append(outward(lathe([[.0, face - .004], [.026, face - .004], [.032, face - .010], [.056, face - .018], [.064, face - .030], [.064, face - .075], [0, face - .075]], ['ink', 'rim', 'rim', 'rim', 'rim', 'rim'], 40, 30)))
    for k in range(5):
        a = k * 2 * math.pi / 5 + math.pi / 2 + math.pi / 5
        arms.append(moved(lathe([[0, 0], [.0075, 0], [.0085, -.004], [.0085, -.02]], 'metal', 8, 30), None, (.046 * math.cos(a), face - .006, .046 * math.sin(a))))
    # disc: drilled in the shader, a dark bell in the middle
    dr = rim - .052
    o.append(outward(lathe([[.070, -.018], [.085, -.012], [.088, .0], [dr, .0], [dr, -.030], [.085, -.030], [.07, -.030]], ['plastic', 'plastic', 'disc', 'disc', 'disc', 'plastic'], 64, 30)))
    say('arms: face', round(face, 4), 'rim', rim)
    return join(o), join(arms), dr
def caliper(dr):
    prof = []
    rings = []
    for a in np.linspace(-.50, .50, 14):
        e = 1 - .25 * abs(a / .5) ** 6
        ca, sa = math.cos(a), math.sin(a)
        rings.append([(ca * r, y * e, sa * r) for r, y in ((dr - .060, .030), (dr - .055, .040), (dr + .004, .040), (dr + .016, .028), (dr + .016, -.050), (dr - .055, -.058))])
    return outward(loft(rings, 'caliper', 30))

front_wheel, front_arms, drf = wheel(RF, .258, .255)
rear_wheel, rear_arms, drr = wheel(RR, .270, .325)

obs = [to_object('body', car), to_object('glass', glass), to_object('wheel_front', front_wheel, (AXLE_F, .812, RF)), to_object('wheel_rear', rear_wheel, (AXLE_R, .800, RR)),
       to_object('arms_front', front_arms, (AXLE_F, .812, RF)), to_object('arms_rear', rear_arms, (AXLE_R, .800, RR)),
       to_object('caliper_front', moved(caliper(drf), rot('y', math.pi)), (AXLE_F, .812, RF)), to_object('caliper_rear', caliper(drr), (AXLE_R, .800, RR))]
# the other side's wheels, for the pictures and the shade only
others = []
for ob in obs[2:]:
    me = ob.data.copy()
    o2 = bpy.data.objects.new(ob.name + '_r', me)
    o2.location = (ob.location.x, -ob.location.y, ob.location.z)
    o2.rotation_euler = (0, 0, math.pi)
    if 'caliper' in ob.name: o2.rotation_euler = (math.pi, 0, 0)
    bpy.context.scene.collection.objects.link(o2)
    others.append(o2)

if PREVIEW:
    dress(obs + others)
    V_ = [('front34', (4.9, 3.1, 1.15), (.35, 0, .45), 50), ('rear34', (-4.6, 3.3, 1.25), (-.25, 0, .5), 50), ('side', (0, 8.2, .75), (.05, 0, .55), 60),
          ('front', (7, .0, .7), (0, 0, .52), 60), ('rear', (-7, 0, .75), (0, 0, .55), 60), ('top', (.3, 2.6, 7.0), (.05, 0, .4), 50)]
    if '--close' in args:
        V_ = [('c_wheel', (2.3, 2.6, .55), (1.36, .9, .36), 70), ('c_lamp', (3.6, 1.3, .95), (1.9, .55, .5), 70), ('c_tail', (-3.7, .8, .85), (-2.1, .2, .6), 60), ('c_side', (-.9, 3.0, 1.0), (-.6, .8, .6), 60),
              ('c_chase', (-5.2, -1.9, .85), (.5, 0, .6), 40), ('c_cab', (2.4, 2.6, 1.7), (.1, .2, .95), 60)]
    photograph(obs + others, PREVIEW, V_, samples=48 if QUICK else 96)
if not QUICK or '--bake' in args:
    if not PREVIEW: dress(obs + others)
    # the panes let light into the cabin
    obs[1].hide_render = True
    bake([o for o in obs if o.name != 'glass'])
    obs[1].hide_render = False
    a = obs[1].data.attributes.new('_AO', 'FLOAT', 'CORNER')
    a.data.foreach_set('value', np.ones(len(obs[1].data.loops), np.float32))
    for o in others: bpy.data.objects.remove(o)
    export(obs, OUT)
