// 天空、割過的條紋草皮、會飄的草
import * as THREE from 'three';
import { CONFIG } from '../config';
import { BX, BZ, add, inst, mat, rnd } from './kit';

export const wind = { value: 0 };
export const STONES: [number, number][] = [[-5.6, -3.1], [-4.2, -2.2], [-2.7, -1.9], [-1.1, -2.2], [0.5, -2.6], [2.1, -2.9]];
const L = Math.hypot;
const blocked = (x: number, z: number) =>
  (x < -1.4 && z < -4) || L(x - 5, z + 4.4) < 1.75 || L(x - 8.6, z + 4.6) < 0.8 ||
  STONES.some((s) => L(x - s[0], z - s[1]) < 0.62) || (z < -6.9 && x > -1.4) || x > 10.1;

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
};

export function buildSky(scene: THREE.Scene) {
  const [c, q] = canvas(1024, 512), g = q.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, '#5fa6d6'); g.addColorStop(1, '#e2f0f2');
  q.fillStyle = g; q.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 9; i++) {
    const x = rnd(60, 960), y = rnd(95, 205), w = rnd(0.6, 1.3);
    for (let k = 0; k < 16; k++) {
      const a = x + rnd(-62, 62) * w, b = y - rnd(0, 13) * w, R = rnd(12, 25) * w, h = q.createRadialGradient(a, b, 0, a, b, R);
      h.addColorStop(0, 'rgba(255,255,255,.5)'); h.addColorStop(1, 'rgba(255,255,255,0)');
      q.fillStyle = h; q.fillRect(a - R, b - R, 2 * R, 2 * R);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 40, 20), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, toneMapped: false }));
  sky.userData.keep = true; scene.add(sky);
}

export function buildLawn(yard: THREE.Group) {
  const [c, q] = canvas(1024, 1024);
  q.fillStyle = '#6f9a3f'; q.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 10; i += 2) { q.fillStyle = '#7da94a'; q.fillRect(i * 102.4, 0, 102.4, 1024); }
  for (let i = 0; i < 15000; i++) {
    q.fillStyle = rnd() < 0.5 ? 'rgba(50,85,25,.22)' : 'rgba(185,205,105,.18)';
    q.fillRect(rnd(0, 1024), rnd(0, 1024), 2, rnd(3, 9));
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const ground = add(new THREE.PlaneGeometry(BX * 2, BZ * 2), mat('#fff', { map: t }), yard);
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;
  const far = add(new THREE.CircleGeometry(88, 48), mat('#87a65c'), yard);
  far.rotation.x = -Math.PI / 2; far.position.y = -0.03; far.castShadow = false;

  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute([-0.022, 0, 0, 0.022, 0, 0, -0.012, 0.6, 0.03, 0.012, 0.6, 0.03, 0, 1, 0.1], 3));
  b.setAttribute('normal', new THREE.Float32BufferAttribute(Array(5).fill([0, 1, 0.15]).flat(), 3));
  b.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.wind = wind;
    s.vertexShader = 'uniform float wind;\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(wind*1.8 + instanceMatrix[3][0]*.9 + instanceMatrix[3][2]*.6) * .12 * position.y * position.y;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.,1.,0.);');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  return inst(b, m, CONFIG.yard.grass, (d, col) => {
    let x: number, z: number;
    do { x = rnd(-BX, BX); z = rnd(-BZ, BZ); } while (blocked(x, z));
    d.position.set(x, 0, z);
    d.rotation.set(rnd(-0.25, 0.25), rnd(0, 6.3), rnd(-0.25, 0.25));
    d.scale.set(1, rnd(0.08, 0.19), 1);
    col.set(Math.floor((x + BX) / 2.2) % 2 ? '#6d9a3c' : '#86b14e').offsetHSL(rnd(-0.02, 0.02), rnd(-0.08, 0.08), rnd(-0.05, 0.06));
  }, yard, false);
}
