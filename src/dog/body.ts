// 法鬥的身體：胸寬、腰窄、背微微拱起、腿短而粗、後腳踝低而垂直。
// 每一塊肌肉都掛在一根骨頭上，融成一整片網格，權重也從這裡算出來。
import * as THREE from 'three';
import { CONFIG } from '../config';
import { smooth } from '../core/util';
import { BONE_NAMES, type BoneName } from './skeleton';
import { cap, ell, join, nets } from './sdf';

/** 形狀：骨頭、融合半徑、距離。腳的只寫左邊，右邊自動鏡射 */
type Part = [bone: string, k: number, d: (x: number, y: number, z: number) => number];
const PARTS: Part[] = [
  // 軀幹
  ['spine2', 0, (x, y, z) => ell(x, y, z, 0, 1.4, 0.42, 0.64, 0.63, 0.66)],
  ['spine2', 0.3, (x, y, z) => ell(x, y, z, 0, 1.18, 0.72, 0.44, 0.42, 0.42)],
  ['spine1', 0.35, (x, y, z) => ell(x, y, z, 0, 1.5, -0.2, 0.52, 0.53, 0.66)],
  ['spine1', 0.35, (x, y, z) => ell(x, y, z, 0, 1.66, -0.62, 0.4, 0.4, 0.5)],
  ['pelvis', 0.3, (x, y, z) => ell(x, y, z, 0, 1.55, -1, 0.44, 0.45, 0.4)],
  // 粗脖子
  ['neck', 0.4, (x, y, z) => cap(x, y, z, 0, 1.62, 0.6, 0, 2.05, 1.0, 0.52, 0.46)],
  ['head', 0.25, (x, y, z) => cap(x, y, z, 0, 2.1, 1.05, 0, 2.36, 1.2, 0.44, 0.33)],
  // 短尾巴
  ['tail', 0.1, (x, y, z) => cap(x, y, z, 0, 1.74, -1.3, 0, 1.63, -1.48, 0.12, 0.065)],
  // 前腳：肩膀肌肉、上臂、前臂、腳掌
  ['flUp', 0.3, (x, y, z) => ell(x, y, z, 0.51, 1.28, 0.58, 0.27, 0.45, 0.34)],
  ['flUp', 0.16, (x, y, z) => cap(x, y, z, 0.58, 1.2, 0.56, 0.62, 0.88, 0.5, 0.26, 0.21)],
  ['flLo', 0.14, (x, y, z) => cap(x, y, z, 0.62, 0.88, 0.5, 0.64, 0.34, 0.57, 0.205, 0.165)],
  ['flFt', 0.12, (x, y, z) => cap(x, y, z, 0.64, 0.3, 0.57, 0.65, 0.17, 0.62, 0.16, 0.16)],
  ['flFt', 0.12, (x, y, z) => ell(x, y, z, 0.66, 0.125, 0.7, 0.2, 0.135, 0.25)],
  // 後腳：大腿、膝蓋、小腿、低低的踝、腳掌
  ['hlUp', 0.25, (x, y, z) => ell(x, y, z, 0.31, 1.3, -0.98, 0.25, 0.46, 0.4)],
  ['hlUp', 0.2, (x, y, z) => cap(x, y, z, 0.36, 1.15, -0.88, 0.41, 0.88, -0.84, 0.27, 0.21)],
  ['hlLo', 0.2, (x, y, z) => cap(x, y, z, 0.42, 0.88, -0.86, 0.45, 0.46, -1.13, 0.21, 0.135)],
  ['hlFt', 0.12, (x, y, z) => cap(x, y, z, 0.45, 0.42, -1.15, 0.46, 0.16, -1.12, 0.128, 0.132)],
  ['hlFt', 0.12, (x, y, z) => ell(x, y, z, 0.47, 0.115, -1.0, 0.165, 0.12, 0.23)],
];

const dist = new Float64Array(PARTS.length);
function field(X: number, y: number, z: number) {
  const x = Math.abs(X);
  let d = PARTS[0][2](x, y, z);
  for (let i = 1; i < PARTS.length; i++) d = join(d, PARTS[i][2](x, y, z), PARTS[i][1]);
  return Math.max(d, 0.004 - y); // 腳底是平的
}

/** 毛色和項圈。公的淺棕，母的奶油色 */
export interface Coat { fur: string; dark: string; collar: string }
export const COATS: Record<'male' | 'female', Coat> = { male: { fur: '#c08a55', dark: '#a06e41', collar: '#d3281f' }, female: { fur: '#e6cfa8', dark: '#cdaa7a', collar: '#d9688a' } };
const FAWN = new THREE.Color(), DARK = new THREE.Color(), WHITE = new THREE.Color('#efe6d8');
const wear = (c: Coat) => { FAWN.set(c.fur); DARK.set(c.dark); };

function colour(x: number, y: number, z: number, ny: number, c: THREE.Color) {
  c.copy(FAWN).lerp(DARK, smooth(1.55, 2.15, y) * 0.75);
  const edge = Math.sin(x * 17 + y * 9) * 0.03 + Math.sin(z * 21 - y * 13) * 0.025;
  // 胸口一片白，往上到喉嚨、往下到前胸
  const chest = Math.hypot(x / 0.44, (y - 1.35) / 0.62);
  c.lerp(WHITE, (1 - smooth(0.72, 1.02, chest + edge)) * smooth(0.62, 0.86, z));
  c.lerp(WHITE, 1 - smooth(0.2, 0.36, y + edge)); // 白腳尖
  if (y > 0.75) c.lerp(WHITE, smooth(0.35, 0.95, -ny) * 0.55); // 肚子比較淺
  return c;
}

const UNI = { fur: { value: CONFIG.body.fur } };
/** 毛流：很淡的深淺，順著身體往後、順著腿往下 */
export function furMaterial(press?: { value: THREE.Vector4 }, breath?: { value: number }, toes = !!press) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFur = UNI.fur; s.uniforms.uToe = { value: toes ? 1 : 0 };
    s.vertexShader = 'varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    if (press) dent(s, press, 0.34);
    if (breath) {
      // 吸氣時胸口和肚子往外鼓，腳和脖子不動
      s.uniforms.uBreath = breath;
      s.vertexShader = 'uniform float uBreath;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 q = (position - vec3(0., 1.35, .1)) / vec3(.8, .62, .75); transformed += normal * uBreath * exp(-dot(q,q)); }`);
    }
    s.fragmentShader = `varying vec3 vRest; uniform float uFur, uToe;
      float hash3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float noise3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
        return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
    ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float leg = 1. - smoothstep(.7, 1.15, vRest.y);
      vec3 along = mix(vec3(46.,46.,8.), vec3(46.,8.,46.), leg);
      float strand = noise3(vRest*along + noise3(vRest*5.)*2.) * .65 + noise3(vRest*along*2.1) * .35;
      float fade = 1. - smoothstep(5., 13., length(vViewPosition));
      diffuseColor.rgb *= 1. + (strand - .5) * uFur * 2. * fade;
      diffuseColor.rgb *= .97 + .06 * noise3(vRest*3.);
      // 腳趾之間的線
      float front = step(0., vRest.z), tx = abs(vRest.x) - mix(.47, .66, front), tz = vRest.z - mix(-.92, .8, front);
      float gap = min(abs(tx), min(abs(tx - .085 + tz*.05), abs(tx + .085 - tz*.05)));
      diffuseColor.rgb *= 1. - .5 * uToe * (1. - smoothstep(.006, .02, gap)) * smoothstep(-.02, .06, tz) * (1. - smoothstep(.15, .23, vRest.y));`)
      // 邊緣一點點絨毛感
      .replace('#include <opaque_fragment>', `float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
      outgoingLight += diffuseColor.rgb * rim * .22;
      #include <opaque_fragment>`);
  };
  return m;
}

/** 手壓下去的凹陷：位置和法線一起改，光影才看得出來 */
export function dent(s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }, press: { value: THREE.Vector4 }, radius: number) {
  s.uniforms.uPress = press;
  const r2 = (radius * radius).toFixed(4);
  s.vertexShader = 'uniform vec4 uPress;\n' + s.vertexShader
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vec3 pd = position - uPress.xyz; float pg = exp(-dot(pd,pd)/${r2});
      vec3 pn = objectNormal; vec3 pt = pd - pn*dot(pd,pn);
      objectNormal = normalize(pn - pt * (uPress.w * pg * 2./${r2}));`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 q = position - uPress.xyz; transformed -= normal * uPress.w * exp(-dot(q,q)/${r2}); }`);
}

let shape: THREE.BufferGeometry | null = null;
/** 形狀只算一次，第二隻狗換顏色就好 */
export function createBodyGeometry(coat: Coat) {
  wear(coat); const c = new THREE.Color();
  if (!shape) return (shape = buildBody());
  const g = shape.clone(), P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) { colour(Math.abs(P.getX(i)), P.getY(i), P.getZ(i), N.getY(i), c); C.setXYZ(i, c.r, c.g, c.b); }
  return g;
}
function buildBody() {
  const { P, N, I } = nets(field, [-1.02, -0.06, -1.66], [1.02, 2.96, 1.66], CONFIG.body.voxel);
  const n = P.length / 3, B = BONE_NAMES.length, C = new Float32Array(n * 3), c = new THREE.Color();
  let W = new Float32Array(n * B);
  for (let i = 0; i < n; i++) {
    const X = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], x = Math.abs(X);
    colour(x, y, z, N[i * 3 + 1], c).toArray(C, i * 3);
    let min = 1e9;
    for (let k = 0; k < PARTS.length; k++) min = Math.min(min, (dist[k] = PARTS[k][2](x, y, z)));
    for (let k = 0; k < PARTS.length; k++) {
      const w = Math.exp(-((dist[k] - min) / 0.075));
      if (w < 0.01) continue;
      let name = PARTS[k][0];
      // 靠近身體中線的地方不跟著單邊的腳動
      if (name[1] === 'l' && 'fh'.includes(name[0])) {
        const side = smooth(0.02, 0.3, x);
        if (X < 0) name = name[0] + 'r' + name.slice(2);
        W[i * B + BONE_NAMES.indexOf(name[0] === 'f' ? 'spine2' : 'pelvis')] += w * (1 - side);
        W[i * B + BONE_NAMES.indexOf(name as BoneName)] += w * side;
      } else W[i * B + BONE_NAMES.indexOf(name as BoneName)] += w;
    }
  }
  // 權重沿著表面抹開幾次，關節彎的時候皮膚才會順
  const nb: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) nb[I[i + e]].push(I[i + ((e + 1) % 3)]);
  for (let pass = 0; pass < 7; pass++) {
    const O = W.slice();
    for (let i = 0; i < n; i++) for (let b = 0; b < B; b++) {
      let s = O[i * B + b] * 2;
      for (const j of nb[i]) s += O[j * B + b];
      W[i * B + b] = s / (nb[i].length + 2);
    }
  }
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const top = Array.from({ length: B }, (_, b) => b).sort((a, b) => W[i * B + b] - W[i * B + a]).slice(0, 4);
    const sum = top.reduce((s, b) => s + W[i * B + b], 0) || 1;
    top.forEach((b, k) => { si[i * 4 + k] = b; sw[i * 4 + k] = W[i * B + b] / sum; });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(I);
  return g;
}

/** 蝙蝠耳：底寬、頂圓、直直立著，內側粉紅 */
export function createEarGeometry(coat: Coat) {
  wear(coat);
  const pink = new THREE.Color('#d79a8a'), c = new THREE.Color();
  const k = (y: number) => 1.04 - 0.42 * Math.max(0, y + 0.12) - 0.5 * Math.max(0, y - 0.12) ** 1.6;
  const outer = (x: number, y: number, z: number) => ell(x / k(y), y, z + 0.9 * x * x, 0, 0, 0, 0.37, 0.52, 0.13);
  const inner = (x: number, y: number, z: number) => ell(x / k(y), y, z, 0, -0.04, 0.16, 0.27, 0.42, 0.17);
  const { P, N, I } = nets((x, y, z) => -join(-outer(x, y, z), inner(x, y, z), 0.06) * 0.8, [-0.5, -0.6, -0.45], [0.5, 0.6, 0.3], 0.05);
  const C = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const inside = 1 - smooth(-0.02, 0.09, inner(P[i], P[i + 1], P[i + 2]));
    c.copy(FAWN).lerp(DARK, 0.45).lerp(pink, inside * 0.9).toArray(C, i);
    P[i + 1] += 0.24; // 轉軸放在耳根
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(I);
  return g;
}

/** 紅項圈和金色圓牌，蓋住脖子和頭的接縫 */
export function createCollar(coat: Coat) {
  const g = new THREE.Group(), seg = 56, prof = [[-0.0, -0.1], [0.045, -0.085], [0.06, 0], [0.045, 0.085], [0, 0.1], [-0.05, 0.06], [-0.05, -0.06]];
  const P: number[] = [], I: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    for (const [r, h] of prof) P.push(Math.sin(a) * (0.545 + r), h, Math.cos(a) * (0.525 + r));
    for (let j = 0; j < prof.length; j++) {
      const n = prof.length, p = i * n + j, q = i * n + ((j + 1) % n), s = ((i + 1) % seg) * n;
      I.push(p, s + j, q, q, s + j, s + ((j + 1) % n));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeVertexNormals();
  const band = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: coat.collar, roughness: 0.55 }));
  const gold = new THREE.MeshStandardMaterial({ color: '#d9b04a', metalness: 0.65, roughness: 0.34 });
  const tag = new THREE.Group(); tag.position.set(0, -0.07, 0.6);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 18), gold); ring.rotation.y = Math.PI / 2;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.03, 28), gold); disc.rotation.x = Math.PI / 2; disc.position.y = -0.16;
  tag.add(ring, disc); g.add(band, tag);
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return { group: g, tag };
}

/** 母狗耳朵旁的蝴蝶結 */
export function createBow(coat: Coat) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: coat.collar, roughness: 0.6 });
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), m), p = w.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.3 + 0.7 * smooth(-1, 0.4, p.getX(i) * s); p.setY(i, p.getY(i) * k); p.setZ(i, p.getZ(i) * k); } w.geometry.computeVertexNormals(); w.scale.set(0.2, 0.17, 0.075); w.position.x = s * 0.19; w.rotation.z = s * 0.15; g.add(w); }
  const k = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), m); g.add(k);
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return g;
}
