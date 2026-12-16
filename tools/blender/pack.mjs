// Packs what Blender wrote (plain floats) into the small file the page carries.
//   node tools/blender/pack.mjs car-raw.glb src/car/car.glb
// Each corner keeps its place, its normal and four bytes: baked shade, material number, two spare.
import { NodeIO, Accessor } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, reorder, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';

const [src, dst] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src), buffer = doc.getRoot().listBuffers()[0];
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const ao = prim.getAttribute('_AO').getArray(), mat = prim.getAttribute('_MAT').getArray(), n = ao.length, fx = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { fx[i * 4] = Math.round(Math.max(0, Math.min(1, ao[i])) * 255); fx[i * 4 + 1] = Math.round(mat[i]); fx[i * 4 + 3] = 255; }
  for (const name of prim.listSemantics()) if (!['POSITION', 'NORMAL'].includes(name)) prim.setAttribute(name, null);
  prim.setAttribute('_FX', doc.createAccessor().setType(Accessor.Type.VEC4).setNormalized(true).setArray(fx).setBuffer(buffer));
  const p = prim.getAttribute('POSITION'), nr = prim.getAttribute('NORMAL');
  p.setArray(Float32Array.from(p.getArray(), (x) => Math.round(x * 4096) / 4096));
  nr.setNormalized(true).setArray(Int16Array.from(nr.getArray(), (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767)));
}
await doc.transform(weld(), prune({ keepAttributes: true, keepExtras: true }), dedup(), reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
console.log(`${dst}: ${(fs.statSync(dst).size / 1e6).toFixed(2)} MB`);
for (const node of doc.getRoot().listNodes()) if (node.getMesh()) { const p = node.getMesh().listPrimitives()[0]; console.log(' ', node.getName(), p.getAttribute('POSITION').getCount(), 'points', p.getIndices().getCount() / 3, 'triangles at', node.getTranslation().map((v) => v.toFixed(3)).join(' ')); }
