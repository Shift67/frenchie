// 頭的存檔（IndexedDB）和設定（localStorage）。每一步都可能失敗，失敗就回報，不會讓遊戲壞掉
import { CONFIG } from '../config';
import { type FaceData, FRAME, ctx2d, makeCanvas } from './types';

const DB = 'frenchie', STORE = 'face', KEY = 'head';
interface Saved { v: 1; png: ArrayBuffer; nose: [number, number]; mouth: number; faceW: number; hair: [number, number, number] | null }

function open() {
  return new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('資料庫被別的分頁占住'));
  });
}
export async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const t = db.transaction(STORE, mode), r = f(t.objectStore(STORE));
      t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? new Error('存檔中斷'));
    });
  } finally { db.close(); }
}
const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('轉檔失敗'))), 'image/png'));

/** 存起來，回傳有沒有成功 */
export async function saveFace(f: FaceData) {
  try {
    const png = await (await toPng(f.image)).arrayBuffer();
    const s: Saved = { v: 1, png, nose: f.nose, mouth: f.mouth, faceW: f.faceW, hair: f.hair };
    await run('readwrite', (o) => o.put(s, KEY));
    return true;
  } catch (e) { console.warn('頭存不起來', e); return false; }
}
export async function loadFace(): Promise<FaceData | null> {
  try {
    const s = (await run('readonly', (o) => o.get(KEY))) as Saved | undefined;
    if (!s?.png) return null;
    const url = URL.createObjectURL(new Blob([s.png], { type: 'image/png' }));
    try {
      const im = new Image(); im.src = url; await im.decode();
      const image = makeCanvas(FRAME.w, FRAME.h); ctx2d(image).drawImage(im, 0, 0, FRAME.w, FRAME.h);
      return { image, nose: s.nose ?? FRAME.nose, mouth: s.mouth ?? FRAME.mouth, faceW: s.faceW ?? FRAME.faceW, hair: s.hair ?? null };
    } finally { URL.revokeObjectURL(url); }
  } catch (e) { console.warn('頭讀不出來', e); return null; }
}
/** 真的刪掉，刪完再讀一次確認 */
export async function deleteFace() {
  try { await run('readwrite', (o) => o.delete(KEY)); return (await run('readonly', (o) => o.count(KEY))) === 0; }
  catch (e) { console.warn('頭刪不掉', e); return false; }
}

export interface Settings { headSize: number; sound: boolean }
const SKEY = 'frenchie.settings';
export function loadSettings(): Settings {
  const d: Settings = { headSize: CONFIG.head.size, sound: false };
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) ?? '{}');
    if (typeof s.headSize === 'number' && isFinite(s.headSize)) d.headSize = Math.max(CONFIG.head.min, Math.min(CONFIG.head.max, s.headSize));
    if (s.sound === true) d.sound = true;
  } catch { /* 讀不到就用預設 */ }
  return d;
}
export function saveSettings(s: Settings) {
  try {
    let old = {}; try { old = JSON.parse(localStorage.getItem(SKEY) ?? '{}'); } catch { /* 壞掉的舊存檔就蓋掉 */ }
    localStorage.setItem(SKEY, JSON.stringify({ ...old, ...s })); // 保留不認得的欄位，新舊版本才能互通
  } catch { /* 存不了就只在這次有效 */ }
}
