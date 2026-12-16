# The others on the road, modelled in Blender by this script alone: a small old hatchback, a delivery van, a scooter with
# someone on it. Plainer than the red car, which only ever passes them.
#
#   blender.exe --background --factory-startup --python tools/blender/traffic.py -- out.glb [--preview folder]
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[0] if args else 'traffic-raw.glb'
PREVIEW = args[args.index('--preview') + 1] if '--preview' in args else None
bpy.ops.wm.read_factory_settings(use_empty=True)

def circle(cx, cz, r, n=72): return [(cx + r * math.cos(a), cz + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]

def shell(stations, tight=.5, levels=3):
    """A closed body from sections: each [x, [(y, z), ...]] runs from the middle of the top round to the middle of the floor."""
    V, F, C, ids = [], [], [], {}
    K = len(stations[0][1])
    def at(i, k, s):
        x = stations[i][0]
        q = stations[i][1][k]
        y, z = q[0], q[1]
        x += q[2] if len(q) > 2 else 0
        key = (i, k, 1 if y == 0 else s)
        if key not in ids: ids[key] = len(V); V.append((x, y * s, z))
        return ids[key]
    for s in (1, -1):
        for i in range(len(stations) - 1):
            for k in range(K - 1):
                q = [at(i, k, s), at(i + 1, k, s), at(i + 1, k + 1, s), at(i, k + 1, s)]
                F.append(q if s > 0 else q[::-1])
        # ends: strips from side to side between matching points of the top and the floor
        for i, turn in ((0, 1), (len(stations) - 1, -1)):
            h = (K - 1) // 2
            for k in range(h):
                q = [at(i, k, s), at(i, k + 1, s), at(i, K - 2 - k, s), at(i, K - 1 - k, s)]
                if len(set(q)) < 3: continue
                q = list(dict.fromkeys(q))
                F.append(q if s * turn > 0 else q[::-1])
    return V, F, C

def wheel(R, rim, width, style):
    w, o = width / 2, []
    o.append(lathe([[rim, -w * .85], [rim + .012, -w], [R - .02, -w], [R - .003, -w * .75], [R, -w * .3], [R, w * .3], [R - .003, w * .75], [R - .02, w], [rim + .012, w], [rim, w * .85]], 'tyre', 40, 40))
    o.append(outward(lathe([[0, w * .55], [rim * .28, w * .62], [rim * .34, w * .42], [rim * .72, w * .30], [rim * .86, w * .55], [rim * .97, w * .88], [rim + .004, w * .92], [rim + .004, w * .7], [rim * .9, -w * .8], [0, -w * .8]], [style, 'rim', 'rim', 'plastic', 'rim', 'rim', 'rim', 'plastic', 'plastic'], 40, 30)))
    return join(o)

# ---------------------------------------------------------------- the hatchback: 3.3 m of it, upright, all round corners
def hatchback():
    def low(w, hood, belt, floor, k=0.0):
        return [(0, hood), (w * .5, hood - .004), (w * .84, hood - .020), (w * .97, belt - .05), (w, lerp(belt, floor, .45)), (w * .985, floor + .10), (w * .93, floor), (w * .5, floor), (0, floor)]
    S = [(1.66, low(.60, .58, .56, .26)), (1.60, low(.665, .665, .63, .20)), (1.42, low(.70, .735, .70, .18)), (1.05, low(.715, .80, .77, .18)), (.72, low(.72, .845, .82, .18)), (.2, low(.725, .87, .84, .18)),
         (-.4, low(.725, .87, .84, .18)), (-.95, low(.72, .865, .83, .18)), (-1.35, low(.705, .83, .80, .20)), (-1.56, low(.665, .78, .75, .25)), (-1.62, low(.60, .70, .68, .32))]
    sk = Skin(*shell(S), levels=3)
    side = lambda c, n: (c[:, 1] > .45)
    for ax in (1.05, -1.0): sk.drop(sk.region(circle(ax, .272, .305), 'xz', side))
    flank = lambda c, n: (c[:, 1] > .4) & (n[:, 1] > .3)
    sk.seam([(.62, .83), (.60, .55), (.58, .30), (.45, .235), (-.30, .235), (-.42, .30), (-.50, .55), (-.50, .83)], 'xz', flank, .006)
    sk.seam([(.70, .0), (.72, .40), (.78, .60), (1.2, .59), (1.5, .52), (1.575, .30), (1.58, 0)], 'xy', lambda c, n: n[:, 2] > .4, .006)
    # bumpers, grille, lamps
    for f in sk.bm.faces:
        c = f.calc_center_median()
        if c.z < .30: f[sk.mat] = MAT['plastic']
    nose, tail = (lambda c, n: (c[:, 0] > 1.3) & (n[:, 0] > .2)), (lambda c, n: (c[:, 0] < -1.3) & (n[:, 0] < -.2))
    sk.region([(0, .455), (.34, .455), (.34, .56), (0, .56), (-.1, .56), (-.1, .455)], 'yz', nose, 'plastic', sharp=range(6))
    sk.region(circle(.475, .535, .085), 'yz', nose, 'chrome')
    sk.region(circle(.475, .535, .072), 'yz', nose, 'head')
    sk.region([(.43, .50), (.585, .50), (.585, .66), (.43, .66)], 'yz', tail, 'tail', sharp=range(4))
    parts = [sk.part()]
    def up(w, z1, w2, z0): return [(0, z1), (w * .55, z1 - .006), (w * .9, z1 - .03), (w, z1 - .075), (lerp(w, w2, .5), lerp(z1, z0, .55)), (w2, z0), (w2, z0 - .1), (w2 * .5, z0 - .1), (0, z0 - .1)]
    T = [(.80, up(.56, .86, .62, .82)), (.60, up(.565, 1.05, .645, .82)), (.36, up(.57, 1.26, .665, .83)), (.10, up(.575, 1.345, .675, .84)), (-.4, up(.575, 1.365, .68, .84)), (-.9, up(.57, 1.335, .67, .83)), (-1.16, up(.555, 1.25, .65, .82)), (-1.34, up(.54, 1.06, .63, .81)), (-1.46, up(.52, .84, .60, .79))]
    cb = Skin(*shell(T), levels=3)
    cb.region([(.12, .90), (.50, .895), (.285, 1.245), (.12, 1.28)], 'xz', flank, 'glass', sharp=range(4)) if False else None
    cb.region([(.56, .885), (.30, 1.225), (.06, 1.285), (-.30, 1.295), (-.345, .885)], 'xz', flank, 'glass', sharp=range(5))
    cb.region([(-.41, .885), (-.395, 1.293), (-.80, 1.278), (-1.02, 1.19), (-1.14, .90)], 'xz', flank, 'glass', sharp=range(5))
    up_ = lambda c, n: n[:, 2] > -.2
    cb.region([(0, .875), (.565, .875), (.485, 1.27), (0, 1.295), (-.1, 1.295), (-.1, .875)], 'yz', lambda c, n: (n[:, 0] > .25) & (c[:, 0] > .15), 'glass', sharp=range(6))
    cb.region([(0, .90), (.50, .90), (.44, 1.22), (0, 1.245), (-.1, 1.245), (-.1, .90)], 'yz', lambda c, n: (n[:, 0] < -.25) & (c[:, 0] < -.9), 'glass', sharp=range(6))
    parts.append(cb.part())
    for s in (1, -1):
        parts.append(box(.56, s * .78, .90, .05, .13, .09, 'plastic', .015))
        for ax in (1.05, -1.0):
            P, F, N, M = lathe([[.31, .70], [.31, .42], [.05, .42]], 'plastic', 32, 40)
            parts.append(moved((P, F[:, ::-1], -N[:, ::-1], M) if (N * np.array([1, 0, 1]) * P[F]).sum() > 0 else (P, F, N, M), np.diag([1, s, 1]), (ax, 0, .272)))
    for x, e in ((1.70, 1), (-1.66, -1)):
        pts = [(x - e * .28, -.725), (x - e * .06, -.66), (x, -.40), (x + e * .01, 0), (x, .40), (x - e * .06, .66), (x - e * .28, .725)]
        parts.append(tube([(a, b, .36) for a, b in round_line(pts, False, 6)], .042, 'plastic', 10))
    parts.append(moved(join([box(0, 0, 0, .008, .50, .105, 'plate', .002), moved(text('LA 4418', .09, .0008, 'ink'), np.array([[0, 0, -1], [-1, 0, 0], [0, 1, 0]]), (-.0052, 0, 0))]), None, (-1.685, 0, .47)))
    return join(parts), wheel(.272, .165, .145, 'chrome'), [(1.05, .645), (-1.0, .645)]

# ---------------------------------------------------------------- the van: a tall box with a short nose
def van():
    def sec(w, top, floor, r=.10): return [(0, top), (w * .5, top - .004), (w - r, top - .012), (w - .012, top - r), (w, lerp(top, floor, .5)), (w, floor + .12), (w - .05, floor), (w * .5, floor), (0, floor)]
    S = [(2.02, sec(.70, .72, .30)), (1.97, sec(.79, .90, .24)), (1.78, sec(.83, 1.04, .22)), (1.56, sec(.845, 1.14, .22)), (1.42, sec(.845, 1.32, .22)), (1.22, sec(.85, 1.60, .22)), (1.00, sec(.855, 1.80, .22)), (.70, sec(.86, 1.88, .22)), (.2, sec(.865, 1.91, .22)),
         (-.7, sec(.865, 1.92, .22)), (-1.5, sec(.865, 1.91, .22)), (-1.94, sec(.86, 1.89, .22)), (-2.02, sec(.84, 1.85, .28)), (-2.04, sec(.80, 1.80, .34))]
    sk = Skin(*shell(S), levels=3)
    side, flank = (lambda c, n: c[:, 1] > .5), (lambda c, n: (c[:, 1] > .5) & (n[:, 1] > .4))
    for ax in (1.36, -1.22): sk.drop(sk.region(circle(ax, .31, .35), 'xz', side))
    sk.region([(1.30, 1.16), (1.06, 1.60), (.94, 1.70), (.46, 1.72), (.44, 1.15)], 'xz', flank, 'glass', sharp=range(5))
    sk.region([(0, 1.18), (.74, 1.16), (.69, 1.66), (0, 1.71), (-.1, 1.71), (-.1, 1.18)], 'yz', lambda c, n: (n[:, 0] > .2) & (c[:, 0] > .9), 'glass', sharp=range(6))
    for line in ([(1.33, 1.12), (1.10, .74), (1.02, .30), (.40, .28), (.385, 1.10), (.40, 1.76), (.95, 1.75)], [(.33, 1.78), (.33, .30), (-.78, .30), (-.78, 1.78)]): sk.seam(line, 'xz', flank, .008, sharp=range(1, 6))
    nose, tail = (lambda c, n: (c[:, 0] > 1.7) & (n[:, 0] > .2)), (lambda c, n: (c[:, 0] < -1.9) & (n[:, 0] < -.2))
    sk.region([(.45, .60), (.70, .60), (.72, .78), (.47, .77)], 'yz', nose, 'head', sharp=range(4))
    sk.region([(0, .50), (.40, .50), (.40, .70), (0, .70), (-.1, .70), (-.1, .50)], 'yz', nose, 'plastic', sharp=range(6))
    sk.region([(.70, .70), (.80, .70), (.80, 1.05), (.70, 1.05)], 'yz', tail, 'tail', sharp=range(4))
    sk.region([(.07, 1.14), (.66, 1.14), (.64, 1.66), (.07, 1.66)], 'yz', tail, 'glass', sharp=range(4))
    sk.seam([(.03, 1.80), (.03, .40)], 'yz', tail, .010)
    for f in sk.bm.faces:
        if f.calc_center_median().z < .40: f[sk.mat] = MAT['plastic']
    parts = [sk.part()]
    for s in (1, -1):
        parts.append(box(1.27, s * 1.0, 1.24, .07, .15, .24, 'plastic', .02))
        parts.append(tube([(1.27, s * .84, 1.16), (1.27, s * .95, 1.18)], .015, 'plastic', 6))
        parts.append(box(-2.05, s * .40, .40, .03, .82, .10, 'plastic', .012))
        parts.append(box(-.80, s * .872, .62, 2.1, .02, .05, 'plastic', .006))
        for ax in (1.36, -1.22):
            P, F, N, M = lathe([[.355, .86], [.355, .5], [.05, .5]], 'plastic', 32, 40)
            parts.append(moved((P, F[:, ::-1], -N[:, ::-1], M) if (N * np.array([1, 0, 1]) * P[F]).sum() > 0 else (P, F, N, M), np.diag([1, s, 1]), (ax, 0, .31)))
    # a sign painter's work on both flanks and the back
    for s, M in ((1, [[-1, 0, 0], [0, 0, 1], [0, 1, 0]]), (-1, [[1, 0, 0], [0, 0, -1], [0, 1, 0]])):
        parts.append(moved(text('FORNO DEL PORTO', .165, .0008, 'ink'), np.array(M), (-1.02, s * .8725, 1.40)))
        parts.append(moved(text('PANE  FOCACCIA  DAL 1961', .075, .0008, 'ink'), np.array(M), (-1.02, s * .8725, 1.22)))
    # crates of lemons tied on the roof
    parts += [box(x, y, 1.985, .50, .34, .15, 'cloth', .008) for x in (.2, -.35, -.9) for y in (-.3, .12)]
    parts += [tube([(x, -.6, 1.93), (x, .6, 1.93)], .016, 'plastic', 6) for x in (.4, -.2, -.8)]
    parts.append(moved(join([box(0, 0, 0, .008, .50, .105, 'plate', .002), moved(text('SV 7203', .09, .0008, 'ink'), np.array([[0, 0, -1], [-1, 0, 0], [0, 1, 0]]), (-.0052, 0, 0))]), None, (-2.06, 0, .58)))
    return join(parts), wheel(.31, .19, .17, 'rim'), [(1.36, .76), (-1.22, .76)]

# ---------------------------------------------------------------- the scooter: a shield, a floor, two round hips, and its rider apart
def scooter():
    parts = [blob([(-.86, .05, .50, .06, .9), (-.80, .13, .52, .13, .9), (-.62, .185, .53, .19, .85), (-.40, .20, .53, .215, .85), (-.20, .175, .52, .20, .85), (-.08, .12, .50, .16, .9), (-.02, .06, .48, .10, 1)], 'paint')]
    parts.append(blob([(-.10, .17, .255, .025, .6), (.05, .185, .25, .025, .6), (.28, .185, .25, .025, .6), (.38, .17, .29, .03, .6)], 'paint'))
    # the shield, curved round the legs
    rings = []
    for t in np.linspace(0, 1, 12):
        z, w = lerp(.27, .93, t), .235 * (1 - .35 * t ** 3) * (.82 + .18 * smoothstep(0, .25, t))
        x = .40 - .10 * t - .05 * math.sin(math.pi * t)
        rings.append([(x + d - .10 * (y / .24) ** 2, y, z) for d, ys in ((.014, np.linspace(-w, w, 11)), (-.014, np.linspace(w, -w, 11))) for y in ys])
    parts.append(outward(loft(rings, 'paint', 40)))
    parts.append(blob([(.30, .05, .40, .10, 1), (.36, .085, .55, .24, 1), (.43, .075, .56, .22, 1), (.47, .02, .52, .10, 1)], 'paint'))
    # head, lamp and bars
    parts.append(blob([(.12, .05, 1.00, .04, 1), (.18, .10, 1.01, .065, 1), (.28, .105, 1.00, .075, 1), (.35, .085, .99, .07, 1), (.375, .075, .985, .062, 1)], 'paint'))
    parts.append(moved(outward(lathe([[0, .028], [.05, .022], [.062, .008], [.068, .010], [.070, -.02]], ['head', 'head', 'chrome', 'chrome'], 28, 40)), rot('z', -math.pi / 2), (.372, 0, .985)))
    for s in (1, -1):
        parts.append(tube([(.22, s * .08, 1.01), (.19, s * .22, 1.02), (.15, s * .35, 1.00)], [.018, .016, .019], 'plastic', 10))
        parts.append(tube([(.21, s * .18, 1.03), (.20, s * .24, 1.14), (.20, s * .26, 1.19)], .005, 'chrome', 6))
        parts.append(moved(outward(lathe([[0, .006], [.052, .004], [.055, -.012], [0, -.02]], 'chrome', 20, 40)), rot('z', math.pi / 2), (.20, s * .265, 1.23)))
    # mudguard, seat, lamp, exhaust, plate
    parts.append(blob([(.36, .03, .34, .05, 1), (.42, .075, .40, .10, 1), (.54, .085, .42, .10, 1), (.66, .075, .37, .10, 1), (.735, .03, .30, .05, 1)], 'paint'))
    parts.append(blob([(-.74, .07, .755, .02, .8), (-.68, .125, .765, .04, .8), (-.45, .14, .775, .05, .8), (-.22, .125, .765, .05, .8), (-.10, .07, .745, .03, .8)], 'plastic'))
    parts.append(box(-.865, 0, .60, .03, .11, .055, 'tail', .01))
    parts.append(box(-.885, 0, .45, .01, .17, .17, 'plate', .003))
    parts.append(tube([(-.35, -.16, .22), (-.60, -.17, .22), (-.84, -.17, .24)], [.03, .045, .03], 'metal', 12))
    parts.append(tube([(.50, 0, .215), (.50, .07, .23), (.36, .04, .52)], .018, 'chrome', 8))
    w = wheel(.215, .125, .095, 'chrome')
    # the rider, sitting easy
    R = [blob([(-.46, .02, .84, .02, 1), (-.45, .165, .86, .10, .9), (-.42, .17, .98, .12, .9), (-.40, .16, 1.0, .12, .9)], 'cloth')] if False else []
    torso = []
    keys = np.array([(0, .165, .115, -.42), (.18, .168, .122, -.43), (.42, .160, .114, -.42), (.68, .188, .120, -.38), (.86, .185, .105, -.35), (.95, .125, .078, -.335), (1, .062, .058, -.325)])
    w3, d3, x3 = (curve(keys[:, 0], keys[:, k]) for k in (1, 2, 3))
    for t in np.linspace(0, 1, 26):
        # a loose jacket: it bags at the waist and pulls across the back
        fold = lambda a: 1 + .035 * math.sin(a * 3 + t * 21) * math.sin(t * math.pi) + .025 * math.sin(a * 5 - t * 33) * math.sin(t * math.pi)
        torso.append([(float(x3(t)) + float(d3(t)) * fold(a) * math.cos(a), float(w3(t)) * fold(a) * math.sin(a), lerp(.80, 1.36, t)) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)])
    R.append(outward(loft(torso, 'cloth', 70)))
    for s in (1, -1):
        R.append(limb([(-.37, s * .175, 1.27), (-.27, s * .27, 1.08), (-.05, s * .30, 1.02), (.12, s * .315, 1.01)], [.062, .052, .042, .034], 'cloth' if s else 'cloth'))
        R.append(limb([(-.40, s * .09, .85), (-.12, s * .135, .84), (.10, s * .13, .78), (.13, s * .12, .52), (.12, s * .115, .33)], [.095, .088, .070, .055, .042], 'ink'))
        R.append(blob([(.04, .03, .31, .03, 1, s * .115), (.10, .045, .31, .04, .9, s * .115), (.22, .045, .30, .03, .9, s * .12), (.30, .02, .29, .015, 1, s * .12)], 'plastic'))
    R.append(tube([(-.325, 0, 1.33), (-.30, 0, 1.45)], .052, 'skin', 10))
    hel = blob([(-.43, .04, 1.56, .05, 1), (-.39, .105, 1.565, .105, 1), (-.29, .132, 1.57, .132, 1), (-.19, .118, 1.565, .115, 1), (-.155, .06, 1.56, .06, 1)], 'helmet', 3, 12)
    R.append(hel)
    R.append(blob([(-.26, .085, 1.475, .06, 1), (-.21, .085, 1.485, .07, 1), (-.175, .06, 1.48, .05, 1), (-.165, .02, 1.48, .02, 1)], 'skin', 2))
    # goggles pushed up, hands on the bars
    R.append(blob([(-.175, .085, 1.60, .022, .8), (-.155, .075, 1.60, .026, .8), (-.148, .05, 1.60, .018, .8)], 'lens', 2))
    for s in (1, -1): R.append(blob([(.085, .018, 1.01, .02, 1, s * .318), (.12, .034, 1.015, .026, 1, s * .318), (.165, .032, 1.015, .026, 1, s * .32), (.19, .015, 1.01, .015, 1, s * .32)], 'skin', 2))
    return join(parts), w, [(.50, 0), (-.60, 0)], join(R)

obs = []
h, hw, hp = hatchback()
obs += [to_object('hatch', h), to_object('hatch_wheel', hw, (0, 0, .272))]
v, vw, vp = van()
obs += [to_object('van', v), to_object('van_wheel', vw, (0, 0, .31))]
b, bw, bp, rider = scooter()
obs += [to_object('scooter', b), to_object('scooter_wheel', bw, (0, 0, .215)), to_object('rider', rider)]
say('wheels at', hp, vp, bp)

if PREVIEW:
    show, gap = [], {'hatch': 0, 'van': 2.6, 'scooter': -2.0}
    for name, places, r in (('hatch', hp, .272), ('van', vp, .31), ('scooter', bp, .215)):
        for s in ((1, -1) if name != 'scooter' else (1,)):
            for x, y in places:
                o = bpy.data.objects.new('w', bpy.data.objects[name + '_wheel'].data)
                o.location, o.rotation_euler = (x, s * y + gap[name], r), (0, 0, 0 if s > 0 else math.pi)
                bpy.context.scene.collection.objects.link(o); show.append(o)
        bpy.data.objects[name].location.y = gap[name]
    bpy.data.objects['rider'].location.y = gap['scooter']
    for n in ('hatch_wheel', 'van_wheel', 'scooter_wheel'): bpy.data.objects[n].location.z = -5
    dress(obs + show, {'paint': (.62, .58, .47), 'cloth': (.35, .42, .5), 'caliper': (.5, .3, .2)})
    photograph(obs + show, PREVIEW, [('t_front', (6.5, -3.6, 1.7), (0, .4, .8), 45), ('t_rear', (-6.0, -4.2, 1.8), (0, .3, .8), 45), ('t_scoot', (1.6, -4.6, 1.2), (-.1, -2, .8), 60), ('t_scootb', (-2.6, -3.4, 1.4), (-.1, -2, .8), 60)], samples=48)
    for name in gap: bpy.data.objects[name].location.y = 0
    bpy.data.objects['rider'].location.y = 0
    for o in show: bpy.data.objects.remove(o)
for name, r in (('hatch_wheel', .272), ('van_wheel', .31), ('scooter_wheel', .215)): bpy.data.objects[name].location = (0, 0, r)
# each baked with only its own things round it
for group in (['hatch'], ['van'], ['scooter', 'rider'], ['hatch_wheel'], ['van_wheel'], ['scooter_wheel']):
    for o in bpy.data.objects: o.hide_render = o.name not in group
    bake([bpy.data.objects[n] for n in group], samples=64)
for o in obs: o.hide_render = False
for n in ('hatch_wheel', 'van_wheel', 'scooter_wheel'): bpy.data.objects[n].location = (0, 0, 0)
export(obs, OUT)
