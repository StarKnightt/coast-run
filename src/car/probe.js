// What the red car mirrors: the world round it, drawn small into the six sides of a cube that travels with it. Each side
// remembers where it was taken from, and every texel how far away the thing in it is, so a reflection lands where it
// belongs even when the picture is a few frames old.
import * as THREE from 'three/webgpu';
import { uniformArray, cubeTexture } from 'three/tsl';
import { U } from '../core/uniforms.js';

export class Probe {
  constructor(renderer, scene, size) {
    this.renderer = renderer;
    this.scene = scene;
    this.rt = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cube = new THREE.CubeCamera(0.3, 26000, this.rt);
    this.cube.coordinateSystem = THREE.WebGPUCoordinateSystem;
    this.cube.updateCoordinateSystem();
    this.lods = Math.log2(size);
    this.from = Array.from({ length: 6 }, () => new THREE.Vector3(0, -900, 0));
    this.places = uniformArray(this.from, 'vec3');
    this.next = 0;
    this.node = cubeTexture(this.rt.texture);
  }

  /** Take `count` sides from `at`. `hide`: what must not be in the picture. */
  update(at, hide, count = 6) {
    const r = this.renderer, eye = U.camPos.value.clone(), shown = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    U.camPos.value.copy(at);
    this.cube.position.copy(at);
    this.cube.updateMatrixWorld(true);
    // the smaller copies are made once, after the last side. But the very first draw has to ask for them, or the cube is
    // made without room for any and every soft look into it comes back razor sharp
    const mips = true;
    this.rt.texture.generateMipmaps = !this.made;
    this.made = true;
    for (let i = 0; i < count; i++) {
      const side = this.next;
      this.next = (side + 1) % 6;
      this.from[side].copy(at);
      if (i === count - 1) this.rt.texture.generateMipmaps = mips;
      r.setRenderTarget(this.rt, side);
      r.render(this.scene, this.cube.children[side]);
    }
    r.setRenderTarget(null);
    this.rt.texture.generateMipmaps = mips;
    U.camPos.value.copy(eye);
    hide.forEach((o, i) => { o.visible = shown[i]; });
  }
}
