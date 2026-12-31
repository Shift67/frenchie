// 摳圖工具的下載：第一次按「換照片」才開始，進度是真的收到幾個位元組
import type { FaceDetector, ImageSegmenter } from '@mediapipe/tasks-vision';

// 套件會把「啟動成功」之類的訊息寫進 console.error，看起來像壞掉，濾掉這幾種就好
const NOISE = /^(INFO: |[IW]\d{4} \d\d:|Graph successfully)/;
function hush() {
  for (const k of ['log', 'warn', 'error'] as const) { const old = console[k].bind(console); console[k] = (...a: unknown[]) => { if (!(typeof a[0] === 'string' && NOISE.test(a[0]))) old(...a); }; }
}

const CACHE = 'frenchie-cutout-1', DIR = 'mediapipe/';
const JS = 'vision_wasm_internal.js', WASM = 'vision_wasm_internal.wasm', SEG = 'selfie_multiclass_256x256.tflite', DET = 'blaze_face_short_range.tflite';
const SIZES = __MODEL_SIZES__;
export const TOTAL_BYTES = [WASM, SEG, DET].reduce((s, f) => s + SIZES[f], 0);

export interface Tools { detector: FaceDetector; segmenter: ImageSegmenter }
let ready: Promise<Tools> | null = null;
let listener: ((bytes: number) => void) | null = null;
const got: Record<string, number> = {};
const report = () => listener?.(Object.values(got).reduce((a, b) => a + b, 0));

async function grab(name: string, signal: AbortSignal) {
  const url = new URL(DIR + name, document.baseURI).href;
  let cache: Cache | null = null;
  try { cache = await caches.open(CACHE); } catch { /* 無痕模式可能不給用，直接下載就好 */ }
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); if (b.length === SIZES[name]) { got[name] = b.length; report(); return b; } }
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) throw new Error(`下載失敗 ${name} ${res.status}`);
  const out = new Uint8Array(SIZES[name]), rd = res.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if (n + value.length > out.length) throw new Error(`檔案大小不對 ${name}`);
    out.set(value, n); n += value.length; got[name] = n; report();
  }
  if (n !== out.length) throw new Error(`下載沒有完成 ${name}`);
  try { await cache?.put(url, new Response(out)); } catch { /* 空間不夠就算了，下次再下載 */ }
  return out;
}

let hushed = false;
async function load(): Promise<Tools> {
  if (!hushed) { hush(); hushed = true; }
  const stop = new AbortController();
  const [wasm, seg, det, mp] = await Promise.all([grab(WASM, stop.signal), grab(SEG, stop.signal), grab(DET, stop.signal), import('@mediapipe/tasks-vision')])
    .catch((e) => { stop.abort(); listener = null; throw e; }); // 一個失敗就全部停，不要再回報進度
  const wasmUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  const files = { wasmLoaderPath: new URL(DIR + JS, document.baseURI).href, wasmBinaryPath: wasmUrl };
  const detector = await mp.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetBuffer: det, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.5 });
  const segmenter = await mp.ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetBuffer: seg, delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true });
  URL.revokeObjectURL(wasmUrl);
  return { detector, segmenter };
}

export function loadTools(onProgress: (bytes: number) => void) {
  listener = onProgress;
  // 失敗就清掉，下次按可以重試
  ready ??= load().catch((e) => { ready = null; for (const k in got) delete got[k]; throw e; });
  report();
  return ready;
}
