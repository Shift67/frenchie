/** 頭的畫布：照片、人臉都放進這個框。寬 640、高 960，下巴固定在 y = 690 */
export const FRAME = { w: 640, h: 960, chin: 690, mouth: 590, nose: [320, 520] as [number, number], faceW: 400 };
/** 畫布一個像素等於狗座標多長 */
export const UNIT = 2.15 / 640;

export interface FaceData {
  /** 640×960，去背後的頭 */
  image: HTMLCanvasElement;
  /** 鼻尖在畫布上的位置，沒有偵測到就用預設 */
  nose: [number, number];
  mouth: number;
  /** 臉寬（像素） */
  faceW: number;
  /** 頭髮平均色，沒有就從頭頂取 */
  hair: [number, number, number] | null;
}
export const makeCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const ctx2d = (c: HTMLCanvasElement, read = false) => c.getContext('2d', { willReadFrequently: read })!;
