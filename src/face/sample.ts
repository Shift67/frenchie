// 沒有照片時用的假人臉（跟預覽檔同一張）
import { FRAME, type FaceData, ctx2d, makeCanvas } from './types';

export const HEAD_BOX = { x: 64, y: 74, w: 512, h: 640 };
/** 手動對位用的頭形外框 */
export function headPath(c: CanvasRenderingContext2D) {
  const { x, y } = HEAD_BOX, p = (a: number, b: number) => [a + x, b + y] as const;
  c.beginPath(); c.moveTo(...p(24, 270));
  c.bezierCurveTo(...p(24, -70), ...p(488, -70), ...p(488, 270));
  c.bezierCurveTo(...p(488, 460), ...p(400, 632), ...p(256, 632));
  c.bezierCurveTo(...p(112, 632), ...p(24, 460), ...p(24, 270));
  c.closePath();
}

export function sampleFace(): FaceData {
  const image = makeCanvas(FRAME.w, FRAME.h), c = ctx2d(image);
  c.translate(HEAD_BOX.x, HEAD_BOX.y);
  const el = (x: number, y: number, a: number, b: number, f: string | CanvasGradient) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 7); c.fill(); };
  const rg = (x: number, y: number, r: number, a: string, b: string) => { const g = c.createRadialGradient(x, y, r * 0.1, x, y, r); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  el(256, 235, 215, 205, '#1f1a18'); el(62, 350, 34, 56, '#cf9670'); el(450, 350, 34, 56, '#cf9670');
  c.fillStyle = rg(230, 330, 310, '#f4c9a4', '#cc916a');
  c.beginPath(); c.moveTo(80, 250); c.bezierCurveTo(70, 440, 130, 612, 256, 616); c.bezierCurveTo(382, 612, 442, 440, 432, 250); c.bezierCurveTo(400, 130, 112, 130, 80, 250); c.fill();
  c.fillStyle = '#1f1a18';
  c.beginPath(); c.moveTo(60, 310); c.bezierCurveTo(70, 40, 440, 40, 452, 310); c.bezierCurveTo(430, 280, 420, 250, 404, 222); c.bezierCurveTo(330, 262, 220, 250, 170, 196); c.bezierCurveTo(150, 240, 90, 260, 60, 310); c.fill();
  c.strokeStyle = '#4a3b35'; c.lineWidth = 7; c.lineCap = 'round';
  for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(150 + i * 28, 92 + Math.abs(i - 4) * 7); c.quadraticCurveTo(130 + i * 32, 140, 150 + i * 29, 190); c.stroke(); }
  el(135, 430, 44, 30, 'rgba(222,96,80,.28)'); el(377, 430, 44, 30, 'rgba(222,96,80,.28)');
  for (const s of [-1, 1]) {
    const x = 256 + s * 86;
    el(x, 346, 42, 25, '#fff'); el(x + 3, 346, 21, 22, '#4b2d1c'); el(x + 3, 346, 11, 12, '#0d0a09'); el(x + 10, 338, 5, 5, '#fff');
    c.strokeStyle = '#2a1c17'; c.lineWidth = 8; c.beginPath(); c.moveTo(x - 46, 350); c.quadraticCurveTo(x, 300, x + 46, 350); c.stroke();
    c.lineWidth = 16; c.beginPath(); c.moveTo(x - 46, 292 - (s < 0 ? 12 : 0)); c.quadraticCurveTo(x, 262 - (s < 0 ? 16 : 0), x + 46, 290); c.stroke();
  }
  c.strokeStyle = '#a9684a'; c.lineWidth = 8; c.beginPath(); c.moveTo(262, 350); c.bezierCurveTo(272, 400, 300, 436, 284, 446); c.bezierCurveTo(262, 458, 246, 456, 228, 444); c.stroke();
  el(250, 415, 12, 28, 'rgba(255,240,220,.5)');
  c.fillStyle = '#6d1f22'; c.beginPath(); c.moveTo(168, 488); c.quadraticCurveTo(256, 512, 344, 484); c.quadraticCurveTo(326, 566, 256, 568); c.quadraticCurveTo(190, 564, 168, 488); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(178, 492); c.quadraticCurveTo(256, 514, 336, 488); c.lineTo(328, 512); c.quadraticCurveTo(256, 534, 188, 514); c.fill();
  el(256, 556, 42, 12, '#d9706c');
  c.setTransform(1, 0, 0, 1, 0, 0);
  return { image, nose: [320, 512], mouth: 560, faceW: 400, hair: [31, 26, 24] };
}
