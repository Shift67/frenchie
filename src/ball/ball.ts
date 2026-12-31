// 網球。階段一只是放在草地上，丟球在階段二
import * as THREE from 'three';
import { add, mat } from '../yard/kit';

export const BALL_R = 0.17;
export function createBall() {
  const g = new THREE.Group();
  add(new THREE.SphereGeometry(BALL_R, 28, 20), mat('#cfe04a', { roughness: 0.95 }), g);
  add(new THREE.TorusGeometry(BALL_R + 0.001, 0.012, 6, 40), mat('#fff'), g).rotation.set(0.8, 0.5, 0);
  g.position.set(1.35, BALL_R, 2.5);
  return g;
}
