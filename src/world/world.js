// Everything in the scene. In the film every moving thing is a function of film time, so any frame can be drawn alone.
import * as THREE from 'three/webgpu';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { makeNoise2D, makeFoamTexture } from '../core/noise.js';
import { StillShadow, CarShadow, TOWN, COAST } from '../core/shadow.js';
import { makeCloudNoise, makeBlueNoise } from '../sky/cloudnoise.js';
import { Sky } from '../sky/dome.js';
import { OceanSim } from '../ocean/sim.js';
import { OceanSurface } from '../ocean/surface.js';
import { Blocks, buildTown } from './town.js';
import { builtMaterial } from './mesher.js';
import { Heights } from './heights.js';
import { buildVegetation } from './vegetation.js';
import { buildBoats } from './boats.js';
import { buildPeople } from '../life/people.js';
import { buildBirds } from '../life/birds.js';
import { rng } from '../core/math.js';
import { buildTerrain, buildCoastMap } from './terrain.js';
import { buildRoad } from '../road/road.js';
import { AT } from '../road/path.js';
import { Probe } from '../car/probe.js';
import { Car } from '../car/car.js';
import { Traffic } from '../car/traffic.js';
import { Dust } from '../car/dust.js';

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.eye = new THREE.Vector3();
  }

  async build(progress = () => {}) {
    const r = this.renderer, small = config.tier === 'low';
    const breathe = () => new Promise((done) => setTimeout(done));
    progress(0.03, 'mixing the air');
    this.noise2D = makeNoise2D(r, small ? 512 : 1024);
    this.froth = makeFoamTexture(r, small ? 512 : 1024);
    this.noise = await makeCloudNoise(r);
    this.blue = makeBlueNoise();
    progress(0.1, 'warming the evening sky');
    this.sky = new Sky(r, this.noise);
    await this.sky.bake((f) => progress(0.1 + f * 0.2, 'warming the evening sky'));
    this.shadow = new StillShadow(r, config.shadowSize, TOWN, U.shadowMat);
    this.coastShadow = new StillShadow(r, config.shadowSize, COAST, U.coastMat);
    this.carShadow = new CarShadow(r, config.carShadow);
    this.heights = new Heights(small ? 512 : 1024);
    const deps = this.deps = { heights: this.heights.texture, noise2D: this.noise2D, rock: this.noise.shape, froth: this.froth, sky: this.sky, shadow: this.shadow, coastShadow: this.coastShadow, carShadow: this.carShadow };
    progress(0.32, 'filling the bay');
    await breathe();
    this.sim = new OceanSim(r, config.fftSize);
    this.coast = buildCoastMap();
    progress(0.4, 'raising the cliffs');
    await breathe();
    const land = buildTerrain(deps);
    this.terrain = land.grid;
    for (const m of [land.grid, ...land.strips]) this.add(m, true, land.caster);
    progress(0.5, 'laying the road');
    await breathe();
    this.road = buildRoad(deps).map((m) => this.add(m));
    progress(0.55, 'building the town');
    await breathe();
    const blocks = new Blocks();
    this.town = buildTown(blocks, rng(2031));
    const material = this.built = builtMaterial(deps);
    let verts = 0;
    this.buildings = blocks.build().map((g) => {
      verts += g.attributes.position.count;
      return this.add(new THREE.Mesh(g, material), true);
    });
    console.log(`[town] ${this.town.roofs.length} houses in ${this.buildings.length} blocks, ${(verts / 1e6).toFixed(2)}M vertices`);
    this.heights.render(r, [this.terrain, ...this.buildings]);
    await this.heights.readBack(r);

    progress(0.72, 'planting the hills');
    await breathe();
    const plants = buildVegetation(deps, this.town.blocked);
    for (const p of plants.all) this.add(p, plants.casters.includes(p));
    this.plants = plants.all;
    this.boats = buildBoats(material);
    for (const b of this.boats.meshes) this.scene.add(b);
    this.people = buildPeople(deps, this.town);
    this.birds = buildBirds(this.boats.working);
    this.scene.add(this.people.mesh, this.birds.mesh);

    progress(0.86, 'warming the engine');
    await breathe();
    this.probe = new Probe(r, this.scene, config.probe);
    this.car = await new Car().build(deps, this.probe);
    this.traffic = await new Traffic().build(deps, this.probe);
    this.dust = new Dust(deps);
    this.scene.add(this.car.group, this.traffic.group, ...this.traffic.parked, this.dust.mesh);
    for (const m of [...this.car.casters, ...this.traffic.casters]) this.carShadow.add(m);
    for (const m of this.traffic.parked) { this.shadow.add(m); m.updateMatrixWorld(true); }

    this.ocean = new OceanSurface({ ...deps, sim: this.sim, coast: this.coast });
    this.scene.add(this.sky.mesh, this.ocean.mesh);
    U.waveAmp.value.set(0.62, 0.72, 1);
    this.shadow.render();
    this.coastShadow.render();
    progress(1, 'ready');
  }

  add(mesh, casts = false, extra = null) {
    this.scene.add(mesh);
    mesh.updateMatrixWorld(true);
    if (casts) { this.shadow.add(mesh, null, extra); this.coastShadow.add(mesh, null, extra); }
    return mesh;
  }

  /**
   * `car`: where the car is and what it is doing at t, as car/run or the driver gives it. `live`: seconds since the last
   * picture on a drive, or null in the film. `shutter`: how long it is open. `sides`: how many sides of the car's mirror to renew.
   */
  update(t, camera, car, { live = null, shutter = 0, sides = 6, trail } = {}) {
    U.carMatrix.value.copy(car.matrix);
    U.carInv.value.copy(car.matrix).invert();
    this.car.update(car, shutter);
    if (live === null) this.traffic.film(t, car); else this.traffic.live(live, car);
    this.dust.update(t, trail);
    this.carShadow.render(car.pos);
    for (const p of this.plants) if (p.reach) p.visible = p.boundingSphere.distanceToPoint(camera.position) < p.reach;
    this.boats.update(t, this.ocean.wakes);
    this.people.update(t, car.pos);
    // the engine coming into the square puts up the pigeons
    if (live === null) this.birds.film(t, 20.3);
    else if (car.s > AT.square - 36 && car.s < AT.squareOut && Math.abs(car.v) > 9) this.birds.startle(t);
    this.birds.update(t);
    this.sim.update(t);
    this.sky.update(camera);
    this.ocean.update(camera);
    this.probe.update(this.eye.copy(car.pos).addScaledVector(car.up, 0.75), this.unmirrored ??= [this.car.group, this.traffic.group, this.dust.mesh, ...this.traffic.parked, this.people.mesh, this.birds.mesh, ...this.plants.filter((p) => p.reach)], sides);
  }
}
