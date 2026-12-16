# Shared tools for the vehicles: smooth guide curves, cages rounded off by subdivision, cutting a skin along drawn curves,
# pressing parts of it inward, and writing the result out with exact normals, baked shade and one number per material.
#
# Vehicle space in Blender: x forward, y to the left, z up, the ground at 0, metres.
import math
import sys
import time

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

T0 = time.time()
say = lambda *a: print(f'[car {time.time() - T0:5.1f}s]', *a, flush=True)

# what each number means to the page's car material (src/car/material.js)
MAT = dict(paint=0, glass=1, gloss=2, plastic=3, mesh=4, lens=5, head=6, tail=7, metal=8, tyre=9, rim=10, caliper=11, gap=12, plate=13, disc=14, ink=15, chrome=16, cloth=17, amber=18, skin=19, helmet=20, trim=21, shirt=22, sidewall=23)

clamp = lambda v, a=0.0, b=1.0: np.clip(v, a, b)
lerp = lambda a, b, t: a + (b - a) * t
def smoothstep(a, b, x):
    t = clamp((np.asarray(x, float) - a) / (b - a))
    return t * t * (3 - 2 * t)

def curve(xs, ys):
    """Smooth curve through keys that never overshoots them."""
    x, y = np.array(xs, float), np.array(ys, float)
    if x[0] > x[-1]: x, y = x[::-1], y[::-1]
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros(len(x))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    def f(v):
        v = clamp(np.asarray(v, float), x[0], x[-1])
        i = np.clip(np.searchsorted(x, v, side='right') - 1, 0, len(h) - 1)
        t = (v - x[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1]
    return f

def round_line(points, closed=False, n=24, sharp=()):
    """A drawn line as a dense one: centripetal Catmull-Rom through its points, with corners where asked."""
    p = [np.array(q, float) for q in points]
    N = len(p)
    out = []
    for i in range(N if closed else N - 1):
        p1, p2 = p[i], p[(i + 1) % N]
        p0 = p[(i - 1) % N] if closed or i > 0 else 2 * p1 - p2
        p3 = p[(i + 2) % N] if closed or i < N - 2 else 2 * p2 - p1
        if i in sharp: p0 = 2 * p1 - p2
        if (i + 1) % N in sharp: p3 = 2 * p2 - p1
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-6) ** 0.5
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-6) ** 0.5
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-6) ** 0.5
        for k in range(n):
            t = lerp(t1, t2, k / n)
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
            B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
    if not closed: out.append(p[-1])
    return np.array(out)

def distance(line, q, closed):
    """Signed distance of points q (N,2) from a line (M,2): negative inside a closed one, or to the left of an open one.
    Also how far along it the nearest place is, and whether that is off one of its ends."""
    a = line
    b = np.roll(line, -1, 0) if closed else line[1:]
    if not closed: a = line[:-1]
    d = b - a
    L2 = np.maximum((d * d).sum(1), 1e-14)
    best, sign, along, off = np.full(len(q), 1e9), np.ones(len(q)), np.zeros(len(q)), np.zeros(len(q), bool)
    run = np.concatenate([[0], np.cumsum(np.sqrt(L2))])
    for s in range(0, len(q), 4000):
        w = q[s:s + 4000, None, :] - a[None]
        t = (w * d[None]).sum(2) / L2[None]
        tc = clamp(t)
        r = w - tc[..., None] * d[None]
        dd = (r * r).sum(2)
        k = dd.argmin(1)
        i = np.arange(len(k))
        best[s:s + 4000] = np.sqrt(dd[i, k])
        cross = d[k, 0] * w[i, k, 1] - d[k, 1] * w[i, k, 0]
        sign[s:s + 4000] = np.where(cross > 0, -1, 1)
        along[s:s + 4000] = run[k] + tc[i, k] * np.sqrt(L2[k])
        if not closed: off[s:s + 4000] = ((k == 0) & (t[i, k] < 0)) | ((k == len(a) - 1) & (t[i, k] > 1))
    if closed:
        x, y = q[:, 0], q[:, 1]
        inside = np.zeros(len(q), bool)
        for (ax, ay), (bx, by) in zip(a, b):
            c = (ay > y) != (by > y)
            with np.errstate(divide='ignore', invalid='ignore'):
                inside ^= c & (x < (bx - ax) * (y - ay) / (by - ay if by != ay else 1e-12) + ax)
        sign = np.where(inside, -1, 1)
    return best * sign, along, off

# ---------------------------------------------------------------- skins
class Skin:
    """Half a body (y >= 0) as a dense mesh that remembers the true normal of the surface it came from."""
    def __init__(self, verts, faces, creases=(), levels=3, half=True):
        me = bpy.data.meshes.new('cage')
        me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
        me.update()
        ob = bpy.data.objects.new('cage', me)
        bpy.context.scene.collection.objects.link(ob)
        if creases:
            key = {tuple(sorted(e.vertices)): e.index for e in me.edges}
            at = me.attributes.new('crease_edge', 'FLOAT', 'EDGE')
            for a, b, w in creases:
                i = key.get(tuple(sorted((a, b))))
                if i is not None: at.data[i].value = w
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        m = ob.modifiers.new('s', 'SUBSURF')
        m.levels = m.render_levels = levels
        m.use_limit_surface = True
        bpy.ops.object.modifier_apply(modifier='s')
        self.bm = bm = bmesh.new()
        bm.from_mesh(me)
        bpy.data.objects.remove(ob)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.layers()
        if half:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_inner=True, dist=1e-5)
            for v in bm.verts:
                if abs(v.co.y) < 1e-4:
                    v.co.y = 0
                    n = v[self.nrm].copy(); n.y = 0
                    v[self.nrm] = n.normalized()

    def layers(self):
        bm = self.bm
        self.nrm = bm.verts.layers.float_vector.new('nrm')
        self.mat = bm.faces.layers.int.new('mat')
        self.wall = bm.faces.layers.int.new('wall')
        bm.normal_update()
        for v in bm.verts: v[self.nrm] = v.normal

    def bend(self, fn):
        """Move the surface: fn(points, normals) -> offsets along the normal. Normals are taken again afterwards."""
        bm = self.bm
        bm.verts.ensure_lookup_table()
        p, n = np.array([v.co for v in bm.verts]), np.array([v[self.nrm] for v in bm.verts])
        q = p + n * fn(p, n)[:, None]
        for v, c in zip(bm.verts, q): v.co = c
        bm.normal_update()
        for v in bm.verts:
            k = v.normal.copy()
            if abs(v.co.y) < 1e-6: k.y = 0
            v[self.nrm] = k.normalized()

    def cut(self, value, where):
        """Split the mesh along value(points) = 0, within faces that `where(centre, normal)` accepts. Returns those inside."""
        bm = self.bm
        bm.faces.ensure_lookup_table()
        c, n = np.array([f.calc_center_median() for f in bm.faces]), np.array([f.normal for f in bm.faces])
        walls = np.array([f[self.wall] for f in bm.faces], bool)
        ok = where(c, n) & ~walls
        faces = [f for f, k in zip(bm.faces, ok) if k]
        verts = list({v for f in faces for v in f.verts})
        if not verts: return []
        val = dict(zip(verts, value(np.array([v.co for v in verts]))))
        for e in {e for f in faces for e in f.edges}:
            a, b = e.verts
            if a not in val or b not in val: continue
            va, vb = val[a], val[b]
            if va * vb >= 0: continue
            t = va / (va - vb)
            if t < 0.02: val[a] = 0.0
            elif t > 0.98: val[b] = 0.0
            else:
                _, v = bmesh.utils.edge_split(e, a, t)
                val[v] = 0.0
        out = []
        todo = list(faces)
        while todo:
            f = todo.pop()
            vs = f.verts[:]
            s = [0 if abs(val.get(v, 1)) < 1e-12 else (1 if val.get(v, 1) > 0 else -1) for v in vs]
            if 1 in s and -1 in s:
                z = [i for i, k in enumerate(s) if k == 0]
                done = False
                for i in range(len(z)):
                    for j in range(i + 1, len(z)):
                        if (z[j] - z[i]) % len(vs) in (1, len(vs) - 1): continue
                        try: g, _ = bmesh.utils.face_split(f, vs[z[i]], vs[z[j]])
                        except ValueError: continue
                        if g: todo += [f, g]; done = True; break
                    if done: break
                if done: continue
            if sum(val.get(v, 1) for v in vs) < 0: out.append(f)
        bm.normal_update()
        return out

    def region(self, line, plane, where, mat=None, sharp=(), n=24, grow=0.0):
        """Faces inside a drawn closed line seen along one axis. plane: the two axes it is drawn in, as 'xz'."""
        ax = ['xyz'.index(k) for k in plane]
        L = round_line(line, True, n, sharp) if len(line) < 60 else np.array(line)
        fs = self.cut(lambda p: distance(L, p[:, ax], True)[0] - grow, where)
        if mat is not None:
            for f in fs: f[self.mat] = MAT[mat]
        return fs

    def seam(self, line, plane, where, width=0.0042, closed=False, sharp=(), mat='gap'):
        """A dark gap between two panels along a drawn line."""
        ax = ['xyz'.index(k) for k in plane]
        L = round_line(line, closed, 24, sharp)
        def near(c, n):
            d, _, off = distance(L, c[:, ax], closed)
            return where(c, n) & (np.abs(d) < 0.05) & ~off
        self.cut(lambda p: distance(L, p[:, ax], closed)[0] + width / 2, near)
        self.cut(lambda p: distance(L, p[:, ax], closed)[0] - width / 2, near)
        bm = self.bm
        bm.faces.ensure_lookup_table()
        c, n = np.array([f.calc_center_median() for f in bm.faces]), np.array([f.normal for f in bm.faces])
        d, _, off = distance(L, c[:, ax], closed)
        walls = np.array([f[self.wall] for f in bm.faces], bool)
        for i in np.nonzero(where(c, n) & (np.abs(d) < width / 2) & ~off & ~walls)[0]: bm.faces[int(i)][self.mat] = MAT[mat]

    def drop(self, faces): bmesh.ops.delete(self.bm, geom=faces, context='FACES')

    def press(self, faces, move, shrink=1.0, side='plastic', floor='mesh', keep=True):
        """Push a region inward: its outline becomes the wall of a recess. move: (x, y, z) or a function of the points."""
        bm = self.bm
        r = bmesh.ops.extrude_face_region(bm, geom=faces, use_keep_orig=False)
        new = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
        cap = {g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)}
        alive = [f for f in faces if f.is_valid]
        if alive: bmesh.ops.delete(bm, geom=alive, context='FACES')
        p = np.array([v.co for v in new])
        mid = p.mean(0)
        q = mid + (p - mid) * shrink + (move(p) if callable(move) else np.array(move))
        for v, c in zip(new, q):
            if abs(v.co.y) < 1e-6: c[1] = 0
            v.co = c
        s = set(new)
        for v in new:
            for f in v.link_faces:
                if f not in cap:
                    f[self.mat] = MAT[side]
                    f[self.wall] = 1
        for f in cap:
            if f.is_valid: f[self.mat] = MAT[floor]
        bm.normal_update()
        if not keep: self.drop([f for f in cap if f.is_valid])
        return [f for f in cap if f.is_valid]

    def part(self, mirror=True):
        """As plain arrays: points, corner lists, corner normals, materials."""
        bm = self.bm
        bm.normal_update()
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
        bm.verts.index_update()
        bm.faces.ensure_lookup_table()
        P = np.array([v.co for v in bm.verts])
        F = np.array([[v.index for v in f.verts] for f in bm.faces])
        M = np.array([f[self.mat] for f in bm.faces])
        W = np.array([f[self.wall] for f in bm.faces])
        nv = np.array([v[self.nrm] for v in bm.verts])
        N = nv[F].copy()
        if W.any(): N[W == 1] = soft_normals(P, F[W == 1], 35)
        # a corner whose stored normal has gone wrong takes its face's own
        fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        bad = (N * fn[:, None]).sum(2) < 0.2
        N[bad] = np.repeat(fn[:, None], 3, 1)[bad]
        p = (P, F, N, M)
        return join([p, flip(p)]) if mirror else p

def soft_normals(P, F, angle):
    """Corner normals averaged over neighbours that bend by less than `angle`."""
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    l = np.linalg.norm(fn, axis=1, keepdims=True)
    unit = fn / np.maximum(l, 1e-14)
    key = np.round(P * 20000).astype(np.int64)
    _, ids = np.unique(key, axis=0, return_inverse=True)
    ids = ids.reshape(-1)
    G = ids[F]
    order = [[] for _ in range(ids.max() + 1)]
    for i, tri in enumerate(G):
        for k in tri: order[k].append(i)
    cosA, N = math.cos(math.radians(angle)), np.zeros((len(F), 3, 3))
    for i, tri in enumerate(G):
        for c, k in enumerate(tri):
            near = order[k]
            take = [j for j in near if unit[j] @ unit[i] > cosA]
            N[i, c] = fn[take].sum(0)
    return N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-12)

# ---------------------------------------------------------------- parts as arrays
def flip(p):
    P, F, N, M = p
    s = np.array([1, -1, 1])
    return P * s, F[:, ::-1], (N * s)[:, ::-1], M
def join(parts):
    at, out = 0, [[], [], [], []]
    for P, F, N, M in parts:
        out[0].append(P); out[1].append(F + at); out[2].append(N); out[3].append(M)
        at += len(P)
    return tuple(np.concatenate(o) for o in out)
def moved(p, matrix=None, offset=(0, 0, 0)):
    P, F, N, M = p
    if matrix is not None:
        m = np.array(matrix, float)
        P = P @ m.T
        k = np.linalg.inv(m)
        N = N @ k
        N = N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-12)
        if np.linalg.det(m) < 0: F, N = F[:, ::-1], N[:, ::-1]
    return P + np.array(offset), F, N, M
def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])

def solid(P, quads, mat, angle=35):
    """A part from loose points and faces."""
    P = np.array(P, float)
    F = []
    for q in quads:
        for i in range(1, len(q) - 1): F.append((q[0], q[i], q[i + 1]))
    F = np.array(F)
    return P, F, soft_normals(P, F, angle), np.full(len(F), MAT[mat] if isinstance(mat, str) else mat)

def lathe(profile, mat, n=64, angle=35, close=False, arc=(0, 2 * math.pi)):
    """Turned about the y axis. profile: [radius, y] along its outline. mat: one name, or one per step."""
    full = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6
    m = n if full else n + 1
    P, Q, names = [], [], []
    for i in range(m):
        a = arc[0] + (arc[1] - arc[0]) * i / n
        P += [(r * math.cos(a), y, r * math.sin(a)) for r, y in profile]
    k = len(profile)
    for i in range(n):
        j = (i + 1) % m
        for q in range(k if close else k - 1):
            q1 = (q + 1) % k
            Q.append((i * k + q, j * k + q, j * k + q1, i * k + q1))
            names.append(mat if isinstance(mat, str) else mat[q])
    P, F, N, _ = solid(P, Q, 'paint', angle)
    return P, F, N, np.repeat([MAT[x] for x in names], 2)

def box(cx, cy, cz, sx, sy, sz, mat, bevel=0.0):
    """A block, its edges knocked off by `bevel`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = (v.co.x * sx, v.co.y * sy, v.co.z * sz)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=2, affect='EDGES', profile=0.5)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    P, F = np.array([v.co for v in bm.verts]), np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    P = P + np.array([cx, cy, cz])
    return P, F, soft_normals(P, F, 50), np.full(len(F), MAT[mat])

def loft(rings, mat, angle=35, caps=True, closed=True):
    """Rings of equal length joined one after another."""
    k = len(rings[0])
    P = [p for r in rings for p in r]
    Q = []
    for i in range(len(rings) - 1):
        for q in range(k if closed else k - 1):
            a, b = i * k + q, i * k + (q + 1) % k
            Q.append((a, b, b + k, a + k))
    if caps and closed:
        Q.append(tuple(range(k))[::-1])
        Q.append(tuple((len(rings) - 1) * k + q for q in range(k)))
    return solid(P, Q, mat, angle)

def tube(path, radius, mat, n=10, caps=True):
    path = [np.array(p, float) for p in path]
    rings = []
    up = np.array([0.1, 0.2, 1.0])
    for i, p in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        a = np.cross(d, up); a /= np.linalg.norm(a)
        b = np.cross(d, a)
        r = radius[i] if hasattr(radius, '__len__') else radius
        rings.append([p + r * (a * math.cos(t) + b * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)])
    return outward(loft(rings, mat, 50, caps))

def outward(p):
    """Turn a closed part right side out."""
    P, F, N, M = p
    vol = np.einsum('ij,ij->i', P[F[:, 0]], np.cross(P[F[:, 1]], P[F[:, 2]])).sum()
    return p if vol > 0 else (P, F[:, ::-1], -N[:, ::-1], M)

def text(s, size, depth, mat):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.size, cu.align_x, cu.align_y, cu.extrude = s, size, 'CENTER', 'CENTER', depth
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    P = np.array([v.co for v in me.vertices])
    Q = [tuple(f.vertices) for f in me.polygons]
    bpy.data.objects.remove(ob)
    return solid(P, Q, mat, 20)

def blob(S, mat, levels=2, n=10):
    """Closed soft form from rings along x: each (x, y half width, z middle, z half height, how square, y middle)."""
    V, F = [], []
    for x, w, z, h, p, *y0 in S:
        for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
            c, s = math.cos(a), math.sin(a)
            V.append((x, (y0[0] if y0 else 0) + w * math.copysign(abs(c) ** p, c), z + h * math.copysign(abs(s) ** p, s)))
    for i in range(len(S) - 1):
        for k in range(n): F.append((i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n))
    F += [tuple(range(n))[::-1], tuple((len(S) - 1) * n + k for k in range(n))]
    sk = Skin(V, F, levels=levels, half=False)
    for f in sk.bm.faces: f[sk.mat] = MAT[mat]
    return outward(sk.part(False))

def limb(points, radii, mat): return tube(round_line(points, False, 5), np.interp(np.linspace(0, 1, (len(points) - 1) * 5 + 1), np.linspace(0, 1, len(radii)), radii), mat, 12)

def only(p, keep):
    """The triangles of a part that `keep(material numbers)` picks."""
    P, F, N, M = p
    k = keep(M)
    return P, F[k], N[k], M[k]

# ---------------------------------------------------------------- into Blender, baked, and out
def to_object(name, p, at=(0, 0, 0)):
    P, F, N, M = p
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    me.update()
    # duplicate or flat triangles are dropped by nothing here, so corners still match
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.normals_split_custom_set(N.reshape(-1, 3).tolist())
    a = me.attributes.new('_MAT', 'FLOAT', 'CORNER')
    a.data.foreach_set('value', np.repeat(M, 3).astype(np.float32))
    ob = bpy.data.objects.new(name, me)
    ob.location = at
    bpy.context.scene.collection.objects.link(ob)
    say(f'{name}: {len(P)} points, {len(F)} triangles')
    return ob

def use_gpu():
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'OPTIX' and 'NVIDIA' in d.name
    names = [d.name for d in prefs.devices if d.use]
    if not names: raise SystemExit('no NVIDIA OptiX device: refusing to run on the CPU')
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'GPU'
    say('cycles on', names)

LOOK = {  # preview only: colour, roughness, metal, coat, glow
    'paint': ((0.48, 0.008, 0.006), 0.32, 0.0, 1.0, 0), 'glass': ((0.006, 0.007, 0.008), 0.02, 0, 1, 0), 'gloss': ((0.008, 0.008, 0.009), 0.12, 0, 1, 0),
    'plastic': ((0.016, 0.016, 0.017), 0.5, 0, 0, 0), 'mesh': ((0.006, 0.006, 0.006), 0.6, 0, 0, 0), 'lens': ((0.01, 0.01, 0.012), 0.03, 0, 1, 0),
    'head': ((0.9, 0.9, 0.9), 0.2, 0, 1, 6), 'tail': ((0.6, 0.01, 0.005), 0.2, 0, 1, 3), 'metal': ((0.3, 0.28, 0.26), 0.3, 1, 0, 0), 'tyre': ((0.018, 0.018, 0.018), 0.75, 0, 0, 0),
    'rim': ((0.1, 0.1, 0.105), 0.28, 1, 1, 0), 'caliper': ((0.75, 0.42, 0.02), 0.35, 0, 1, 0), 'gap': ((0.002, 0.002, 0.002), 0.9, 0, 0, 0), 'plate': ((0.75, 0.75, 0.72), 0.4, 0, 0, 0),
    'disc': ((0.23, 0.22, 0.21), 0.35, 1, 0, 0), 'ink': ((0.01, 0.01, 0.015), 0.5, 0, 0, 0), 'chrome': ((0.7, 0.7, 0.7), 0.08, 1, 0, 0), 'cloth': ((0.1, 0.06, 0.03), 0.8, 0, 0, 0), 'amber': ((0.8, 0.25, 0.01), 0.2, 0, 1, 0),
    'skin': ((0.42, 0.25, 0.17), 0.55, 0, 0, 0), 'helmet': ((0.6, 0.57, 0.48), 0.2, 0, 1, 0), 'trim': ((0.03, 0.028, 0.027), 0.8, 0, 0, 0), 'shirt': ((0.42, 0.46, 0.5), 0.85, 0, 0, 0), 'sidewall': ((0.06, 0.058, 0.055), 0.6, 0, 0, 0),
}

def preview_materials(colors={}):
    out = {}
    for name, i in MAT.items():
        c, r, me, coat, glow = LOOK[name]
        c = colors.get(name, c)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*c, 1)
        b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = r, me
        b.inputs['Coat Weight'].default_value, b.inputs['Coat Roughness'].default_value = coat, 0.02
        if name == 'glass': b.inputs['Base Color'].default_value, b.inputs['Transmission Weight'].default_value, b.inputs['IOR'].default_value = (.55, .6, .6, 1), 1, 1.08
        if glow: b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (*c, 1), glow
        out[i] = m
    return out

def dress(obs, colors={}):
    mats = preview_materials(colors)
    for ob in obs:
        v = np.empty(len(ob.data.loops), np.float32)
        ob.data.attributes['_MAT'].data.foreach_get('value', v)
        ob.data.materials.clear()
        for i in sorted(mats): ob.data.materials.append(mats[i])
        ob.data.polygons.foreach_set('material_index', v[::3].astype(np.int32))
        ob.data.update()

def bake(obs, distance=0.8, samples=128):
    """Shade from everything near, the ground under it included, into each object's corners."""
    use_gpu()
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('World')
    sc.world.light_settings.distance = distance
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    ground = bpy.context.object
    sc.render.bake.target = 'VERTEX_COLORS'
    sc.render.bake.use_selected_to_active = False
    for ob in obs:
        me = ob.data
        if not me.materials: me.materials.append(bpy.data.materials.new('b'))
        for m in me.materials: m.use_nodes = True
        col = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = len(me.color_attributes) - 1
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO')
        a = np.empty(len(me.loops) * 4, np.float32)
        me.color_attributes['AO'].data.foreach_get('color', a)
        ao = a.reshape(-1, 4)[:, 0].astype(float)
        # the same place in the same material gets one value, so no triangle shows
        vi, mt = np.empty(len(me.loops), np.int32), np.empty(len(me.loops), np.float32)
        me.loops.foreach_get('vertex_index', vi)
        me.attributes['_MAT'].data.foreach_get('value', mt)
        nr = np.empty(len(me.loops) * 3, np.float32)
        me.corner_normals.foreach_get('vector', nr)
        key = np.column_stack([vi, mt.astype(int), np.round(nr.reshape(-1, 3) * 3).astype(int)])
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        ao = (np.bincount(inv, ao) / np.bincount(inv))[inv]
        me.color_attributes.remove(me.color_attributes['AO'])
        s = me.attributes.new('_AO', 'FLOAT', 'CORNER')
        s.data.foreach_set('value', ao.astype(np.float32))
        say(f'{ob.name} shade {ao.min():.2f} .. {ao.max():.2f}, mean {ao.mean():.2f}')
    bpy.data.objects.remove(ground)

def export(obs, path):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in obs: ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_attributes=True, export_normals=True, export_materials='NONE', export_texcoords=False, export_animations=False)
    say('wrote', path)

def photograph(obs, folder, views, size=(1280, 720), samples=96, target=(0, 0, 0.5)):
    import os
    os.makedirs(folder, exist_ok=True)
    use_gpu()
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=200)
    g = bpy.context.object
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.1, 0.095, 0.09, 1)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7
    g.data.materials.append(m)
    w = sc.world or bpy.data.worlds.new('World')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    # an evening: warm low band, blue above, dark hills, so the paint has something with an edge to mirror
    out, bg, tc, sep = nt.nodes.new('ShaderNodeOutputWorld'), nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    mp = nt.nodes.new('ShaderNodeMapRange')
    mp.inputs[1].default_value, mp.inputs[2].default_value = -1, 1
    nt.links.new(sep.outputs['Z'], mp.inputs[0])
    nt.links.new(mp.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.05, 0.045, 0.04, 1)
    e[1].position, e[1].color = 1.0, (0.12, 0.2, 0.42, 1)
    for pos, c in [(0.5, (0.06, 0.05, 0.045, 1)), (0.535, (0.07, 0.06, 0.05, 1)), (0.55, (1.1, 0.75, 0.4, 1)), (0.66, (0.5, 0.48, 0.5, 1))]:
        k = e.new(pos); k.color = c
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.data.color = 4.5, 0.01, (1, 0.8, 0.55)
    sun.rotation_euler = (math.radians(62), 0, math.radians(140))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.view_settings.view_transform = 'AgX'
    for name, pos, look, lens in views:
        cam.location = pos
        cam.data.lens = lens
        cam.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{folder}/{name}.png'
        bpy.ops.render.render(write_still=True)
    say('photographed', [v[0] for v in views])
    for o in (g, sun, cam): bpy.data.objects.remove(o)
