// Shadow maps from the one sun: two large ones drawn once (the town, the coast road), because nothing in them moves, and
// a small sharp one that follows the car and holds whatever is driving near it.
import * as THREE from 'three/webgpu';
import { vec4 } from 'three/tsl';
import { U } from './uniforms.js';
import { SUN_V } from './env.js';

/** East of this x the coast road's map takes over from the town's. */
export const SPLIT = 322;
export const TOWN = new THREE.Box3(new THREE.Vector3(-330, -3, -270), new THREE.Vector3(330, 92, 210));
export const COAST = new THREE.Box3(new THREE.Vector3(316, -3, -90), new THREE.Vector3(1730, 150, 590));

function depthTarget(size) {
  const rt = new THREE.RenderTarget(size, size, { type: THREE.UnsignedByteType });
  const depth = new THREE.DepthTexture(size, size);
  depth.type = THREE.FloatType;
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  rt.depthTexture = depth;
  return rt;
}

class Map {
  constructor(renderer, size) {
    this.renderer = renderer;
    this.rt = depthTarget(size);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this.camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
    this.scene = new THREE.Scene();
  }

  get map() { return this.rt.depthTexture; }

  /** Make a mesh (plain or instanced) cast. `positionNode` repeats any vertex animation it has. */
  add(source, positionNode = null, extra = null) {
    const m = new THREE.NodeMaterial();
    if (positionNode) m.positionNode = positionNode;
    m.fragmentNode = extra ?? vec4(0);
    m.side = THREE.DoubleSide;
    m.colorWrite = false;
    let caster;
    if (source.isInstancedMesh) {
      caster = new THREE.InstancedMesh(source.geometry, m, source.count);
      caster.instanceMatrix = source.instanceMatrix;
    } else caster = new THREE.Mesh(source.geometry, m);
    caster.frustumCulled = false;
    caster.matrixAutoUpdate = false;
    caster.matrixWorldAutoUpdate = false;
    caster.matrixWorld = source.matrixWorld;
    this.scene.add(caster);
    return caster;
  }

  draw(matrix) {
    const cam = this.camera, r = this.renderer;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    matrix.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);
    r.setRenderTarget(null);
  }
}

export class StillShadow extends Map {
  constructor(renderer, size, box, matrix) {
    super(renderer, size);
    this.box = box;
    this.matrix = matrix;
  }

  render() {
    const cam = this.camera, { min, max } = this.box, centre = this.box.getCenter(new THREE.Vector3());
    cam.position.copy(centre).addScaledVector(SUN_V, 1600);
    cam.lookAt(centre);
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorld.clone().invert(), box = new THREE.Box3();
    for (let i = 0; i < 8; i++) box.expandByPoint(new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(inv));
    cam.left = box.min.x; cam.right = box.max.x; cam.bottom = box.min.y; cam.top = box.max.y;
    cam.near = Math.max(1, -box.max.z - 60); cam.far = -box.min.z + 60;
    this.draw(this.matrix);
  }
}

export class CarShadow extends Map {
  /** `centre`: the car. The map reaches round it far enough for its long evening shadow and whoever it is passing. */
  render(centre) {
    const cam = this.camera, R = 15;
    cam.position.copy(centre).addScaledVector(SUN_V, 60);
    cam.lookAt(centre);
    cam.left = cam.bottom = -R;
    cam.right = cam.top = R;
    cam.near = 1;
    cam.far = 140;
    this.draw(U.carMat);
  }
}
