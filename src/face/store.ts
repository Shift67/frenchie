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

// 頭的庫存：每顆頭一筆，鑰匙是 head:編號。v1.2 以前只有一顆，鑰匙是 head
const PRE = 'head:';
export interface HeadInfo { id: string; url: string }

/** 存起來。給 id 就是蓋掉那一顆。回傳編號，失敗是 null */
export async function saveHead(f: FaceData, id = `${PRE}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`): Promise<string | null> {
  try {
    const png = await (await toPng(f.image)).arrayBuffer();
    const s: Saved = { v: 1, png, nose: f.nose, mouth: f.mouth, faceW: f.faceW, hair: f.hair };
    await run('readwrite', (o) => o.put(s, id));
    void navigator.storage?.persist?.().catch(() => {}); // 請瀏覽器不要自己清掉
    return id;
  } catch (e) { console.warn('頭存不起來', e); return null; }
}
export async function loadHead(id: string): Promise<FaceData | null> {
  try {
    const s = (await run('readonly', (o) => o.get(id))) as Saved | undefined;
    if (!s?.png) return null;
    const url = URL.createObjectURL(new Blob([s.png], { type: 'image/png' }));
    try {
      const im = new Image(); im.src = url; await im.decode();
      const image = makeCanvas(FRAME.w, FRAME.h); ctx2d(image).drawImage(im, 0, 0, FRAME.w, FRAME.h);
      return { image, nose: s.nose ?? FRAME.nose, mouth: s.mouth ?? FRAME.mouth, faceW: s.faceW ?? FRAME.faceW, hair: s.hair ?? null };
    } finally { URL.revokeObjectURL(url); }
  } catch (e) { console.warn('頭讀不出來', e); return null; }
}
/** 所有的頭，新的在前面。url 用完要 revoke */
export async function listHeads(): Promise<HeadInfo[]> {
  const range = IDBKeyRange.bound(PRE, `${PRE}\uffff`);
  const keys = await run('readonly', (o) => o.getAllKeys(range)), all = (await run('readonly', (o) => o.getAll(range))) as Saved[];
  return keys.map((k, i) => ({ id: String(k), url: URL.createObjectURL(new Blob([all[i].png], { type: 'image/png' })) })).reverse();
}
/** 真的刪掉，刪完再讀一次確認 */
export async function deleteHead(id: string) {
  try { await run('readwrite', (o) => o.delete(id)); return (await run('readonly', (o) => o.count(id))) === 0; }
  catch (e) { console.warn('頭刪不掉', e); return false; }
}
/** 舊版只有一顆頭：搬進庫存。回傳新編號 */
export async function moveOldHead(): Promise<string | null> {
  try {
    const old = await run('readonly', (o) => o.get(KEY)); if (!old) return null;
    const id = `${PRE}0`; await run('readwrite', (o) => o.put(old, id)); await run('readwrite', (o) => o.delete(KEY)); return id;
  } catch (e) { console.warn('舊的頭搬不過來', e); return null; }
}

export interface Settings { headSize: number; sound: boolean; /** 公狗、母狗現在戴哪顆頭，null 是預設（公狗是假人、母狗是一般狗頭），dog 是一般狗頭 */ heads: [string | null, string | null]; /** 有沒有第二隻狗 */ second: boolean }
const SKEY = 'frenchie.settings';
export function loadSettings(): Settings {
  const d: Settings = { headSize: CONFIG.head.size, sound: false, heads: [null, null], second: false };
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) ?? '{}');
    if (typeof s.headSize === 'number' && isFinite(s.headSize)) d.headSize = Math.max(CONFIG.head.min, Math.min(CONFIG.head.max, s.headSize));
    if (s.sound === true) d.sound = true;
    if (s.second === true) d.second = true;
    if (Array.isArray(s.heads)) for (const i of [0, 1]) if (typeof s.heads[i] === 'string') d.heads[i] = s.heads[i];
  } catch { /* 讀不到就用預設 */ }
  return d;
}
export function saveSettings(s: Settings) {
  try {
    let old = {}; try { old = JSON.parse(localStorage.getItem(SKEY) ?? '{}'); } catch { /* 壞掉的舊存檔就蓋掉 */ }
    localStorage.setItem(SKEY, JSON.stringify({ ...old, ...s })); // 保留不認得的欄位，新舊版本才能互通
  } catch { /* 存不了就只在這次有效 */ }
}
