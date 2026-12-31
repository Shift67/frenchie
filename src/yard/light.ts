// 下午的斜陽。院子的影子只算一次，狗的影子每格算：
// 太陽負責照明和院子的影子；第二盞燈亮度是 0，只提供狗的影子，再乘進太陽裡。
import * as THREE from 'three';

const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
const SUN = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
if (!chunk.lights_fragment_begin.includes(SUN)) console.warn('three 換版本了，狗的影子要重接');
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(SUN, `#if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHT_SHADOWS > 1
		directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
		#endif
		${SUN}`);

export const SUN_DIR = new THREE.Vector3(12, 17, 11);

export class YardLight {
  private sun = new THREE.DirectionalLight('#ffeccb', 3.4);
  private spot = new THREE.DirectionalLight('#ffeccb', 0);
  private baked = false; private casters = new Map<THREE.Object3D, THREE.Object3D[]>();
  private sky = new THREE.HemisphereLight('#dcefff', '#8a9a5c', 1.7);
  constructor(private scene: THREE.Scene) {
    scene.add(this.sky);
    const { sun, spot } = this;
    sun.position.copy(SUN_DIR); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, far: 60 });
    sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0005;
    spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024);
    Object.assign(spot.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 30 });
    spot.shadow.normalBias = 0.012; spot.shadow.bias = -0.0006;
    scene.add(sun, sun.target, spot, spot.target);
  }
  /** 換地方時算一次那裡的影子，之後就固定。still 是那個地方，dogs 先藏起來 */
  bake(renderer: THREE.WebGLRenderer, camera: THREE.Camera, still: THREE.Object3D, dogs: THREE.Object3D[]) {
    let list = this.casters.get(still);
    if (!list) { list = []; still.traverse((o) => { if (o.castShadow) list!.push(o); }); this.casters.set(still, list); }
    const seen = dogs.map((d) => d.visible); for (const d of dogs) d.visible = false;
    for (const o of list) o.castShadow = true;
    this.sun.shadow.needsUpdate = true; renderer.render(this.scene, camera); this.sun.shadow.autoUpdate = false;
    for (const o of list) o.castShadow = false;
    dogs.forEach((d, i) => { d.visible = seen[i]; });
    this.baked = true;
  }
  /** 屋裡的光比較白、比較柔 */
  mood(inside: boolean) {
    this.sky.color.set(inside ? '#ffffff' : '#dcefff'); this.sky.groundColor.set(inside ? '#d9cfc2' : '#8a9a5c'); this.sky.intensity = inside ? 2.1 : 1.7;
    this.sun.color.set(inside ? '#fff6e6' : '#ffeccb'); this.sun.intensity = inside ? 1.9 : 3.4;
  }
  /** reach 是影子要包到多遠，兩隻狗離得遠就要大一點 */
  follow(p: { x: number; z: number }, reach = 2) {
    if (!this.baked) return;
    const c = this.spot.shadow.camera;
    if (Math.abs(c.right - reach) > 0.15) { c.left = c.bottom = -reach; c.right = c.top = reach; c.updateProjectionMatrix(); }
    this.spot.target.position.set(p.x, 0, p.z);
    this.spot.position.set(p.x, 0, p.z).addScaledVector(SUN_DIR, 0.6);
  }
}
