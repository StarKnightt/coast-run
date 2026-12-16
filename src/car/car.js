// The red car on the road: the model Blender wrote, its wheels turned, steered and hung where they belong.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clamp, lerp, smoothstep } from '../core/math.js';
import { carMaterial, glassMaterial, armBlur } from './material.js';
import { FRONT, REAR } from './spec.js';
import file from './car.glb?url';

export async function loadModel(url) {
  const bytes = await (await fetch(url)).arrayBuffer(), gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, ''), out = {};
  gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingSphere(); out[o.name] = o.geometry; } });
  return out;
}

const RED = [0.235, 0.0110, 0.0120], LEATHER = [0.22, 0.105, 0.045];
const WHEELS = [['front', FRONT, -0.812, 0.342], ['front', FRONT, 0.812, 0.342], ['rear', REAR, -0.80, 0.356], ['rear', REAR, 0.80, 0.356]];
// it sits this much lower on its springs than it was drawn
const LOW = 0.022;
// where the arms' faces lie and where they end, from tools/blender/car.py
const FACE = { front: [0.0893, 0.258], rear: [0.1137, 0.270] };

export class Car {
  async build(deps, probe) {
    const geo = await loadModel(file);
    this.lights = uniform(new THREE.Vector4(7, 1.4, 0, 0));
    this.turn = uniform(0);
    this.sweep = uniform(0);
    const mat = carMaterial(deps, probe, { paint: RED, cloth: LEATHER, lights: this.lights, grime: 0.55 });
    this.group = new THREE.Group();
    this.body = new THREE.Mesh(geo.body, mat);
    this.glass = new THREE.Mesh(geo.glass, glassMaterial(deps, probe));
    this.glass.renderOrder = 4;
    this.group.add(this.body, this.glass);
    this.wheels = WHEELS.map(([end, x, z, r]) => {
      const w = { x, z, r, end, hub: new THREE.Mesh(geo[`wheel_${end}`], mat), arms: new THREE.Mesh(geo[`arms_${end}`], mat), caliper: new THREE.Mesh(geo[`caliper_${end}`], mat) };
      const [face, rim] = FACE[end];
      w.blur = new THREE.Mesh(new THREE.RingGeometry(0.001, rim, 48, 6).translate(0, 0, -face), armBlur(deps, probe, rim, z < 0 ? this.turn : this.turn.negate(), this.sweep));
      w.blur.renderOrder = 5;
      this.group.add(w.hub, w.arms, w.caliper, w.blur);
      return w;
    });
    this.meshes = this.group.children.slice();
    for (const m of this.meshes) { m.matrixAutoUpdate = false; m.frustumCulled = false; }
    // what throws a shadow
    this.casters = this.meshes.filter((m) => m !== this.glass && !this.wheels.some((w) => w.blur === m || w.arms === m));
    return this;
  }

  /** `car`: a state from film/run or the driver. `shutter`: seconds the camera's shutter is open, for the spokes. */
  update(car, shutter) {
    const m = new THREE.Matrix4(), k = new THREE.Matrix4();
    this.body.matrix.copy(car.body).multiply(k.makeTranslation(0, -LOW, 0));
    this.glass.matrix.copy(this.body.matrix);
    const inv = car.matrix.clone().invert().multiply(car.body);
    const rate = car.spinRate ?? car.v / 0.348, sweep = Math.abs(rate) * shutter, blurred = sweep > 0.035;
    this.turn.value = -car.spin % (Math.PI * 2);
    this.sweep.value = Math.min(sweep, 2.6);
    for (const w of this.wheels) {
      // each wheel follows the road, the body leans over it; a little of the lean shows as camber
      const e = inv.elements, bodyY = e[1] * w.x + e[9] * w.z + e[13];
      const steer = w.end === 'front' ? -car.steer * (w.z * car.steer > 0 ? 1.06 : 0.95) : 0, side = Math.sign(w.z), spin = w.end === 'rear' && car.locked ? car.lockedSpin ?? car.spin : car.spin;
      m.copy(car.matrix).multiply(k.makeTranslation(w.x, w.r + clamp(bodyY, -0.05, 0.05) * 0.12, w.z + side * 0.012)).multiply(k.makeRotationY(steer)).multiply(k.makeRotationX(side * -0.022 + bodyY * side * 0.3));
      const flip = side > 0 ? k.makeRotationY(Math.PI) : k.identity();
      const still = m.clone();
      w.hub.matrix.copy(m).multiply(new THREE.Matrix4().makeRotationZ(-spin)).multiply(flip);
      w.arms.matrix.copy(w.hub.matrix);
      w.blur.matrix.copy(still).multiply(flip);
      w.caliper.matrix.copy(still).multiply(side > 0 ? new THREE.Matrix4().makeScale(1, 1, -1) : k.identity());
      w.arms.visible = !blurred;
      w.blur.visible = blurred;
    }
    this.lights.value.set(9, lerp(1.6, 26, smoothstep(0.02, 0.2, car.brake)), smoothstep(0.03, 0.22, sweep), 0);
    this.group.updateMatrixWorld(true);
    for (const o of this.meshes) o.matrixWorld.copy(o.matrix);
  }
}
