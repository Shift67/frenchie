import * as THREE from 'three';
import { CONFIG } from '../config';
import { BX, BZ } from './kit';
import { type Wall, HOUSE_BOX, buildFences, buildHouse, buildNeighbours } from './house';
import { buildLawn, buildSky, wind } from './lawn';
import { buildFlowerbed, buildTree } from './plants';
import { buildClothesline, buildKennel, buildStones, buildToys } from './props';

/** 可以整個藏起來、免得擋到狗的東西 */
interface Blocker { g: THREE.Object3D; c: THREE.Vector3; r: number }

export class Yard {
  root = new THREE.Group();
  readonly houseBox = HOUSE_BOX;
  private walls: Wall[];
  private grass: THREE.InstancedMesh;
  private blockers: Blocker[] = [];
  private ray = new THREE.Ray();
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    buildSky(scene);
    this.grass = buildLawn(this.root);
    this.walls = buildFences(this.root);
    buildHouse(this.root); buildNeighbours(this.root); buildStones(this.root); buildToys(this.root); buildFlowerbed(this.root); buildClothesline(this.root);
    const part = (f: (o: THREE.Object3D) => void, c: THREE.Vector3, r: number) => { const g = new THREE.Group(); this.root.add(g); f(g); this.blockers.push({ g, c, r }); };
    part(buildTree, new THREE.Vector3(8.4, 5, -4.5), 2.7);
    part(buildKennel, new THREE.Vector3(5, 1.3, -4.4), 1.6);
    this.root.updateMatrixWorld(true);
    this.root.traverse((o) => { o.matrixAutoUpdate = false; });
  }

  setGrass(ratio: number) { this.grass.count = Math.round(CONFIG.yard.grass * ratio); }

  update(time: number, still: boolean) { if (!still) wind.value = time * CONFIG.yard.wind; }

  /** 鏡頭跑到圍籬外，或樹、狗屋擋在鏡頭和狗中間時，把擋住的藏起來 */
  hideBlockers(cam: THREE.Vector3, target: THREE.Vector3) {
    for (const w of this.walls) w.g.visible = w.nx ? cam.x * w.nx < BX - 0.3 : cam.z * w.nz < BZ - 0.3;
    const d = this.tmp.copy(cam).sub(target), len = d.length();
    this.ray.set(target, d.normalize());
    for (const b of this.blockers) {
      const along = Math.max(0, Math.min(len, b.c.clone().sub(target).dot(d)));
      b.g.visible = this.ray.at(along, new THREE.Vector3()).distanceTo(b.c) > b.r;
    }
  }
}
