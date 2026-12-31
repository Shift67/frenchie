// 換頭：用過的頭都在這裡，點一下就裝上去
import { type HeadInfo, deleteHead, listHeads } from '../face/store';
import { $, toast } from './dom';

interface Hooks {
  /** 現在有幾隻狗 */ count: () => number;
  /** 某隻狗戴的頭 */ worn: (dog: number) => string | null;
  /** 不用照片的頭。id 是 null 就是這隻狗的預設 */ basics: (dog: number) => { id: string | null; name: string; pic: HTMLElement }[];
  wear: (dog: number, id: string | null) => Promise<boolean>;
  /** 選新照片 */ add: (dog: number) => void;
  /** 頭被刪掉 */ gone: (id: string) => void;
}
export function headPanel(h: Hooks) {
  const box = $<HTMLDialogElement>('heads'), grid = $('head-grid'), who = $('head-who'), edit = $('heads-edit'), sure = $('head-sure'), say = $('head-say');
  let dog = 0, heads: HeadInfo[] = [], editing = false, doomed: HeadInfo | null = null;
  const free = () => { for (const i of heads) URL.revokeObjectURL(i.url); heads = []; };
  const cell = (label: string, on: boolean, f: () => void, pic?: HTMLElement) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'head'; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(on)); b.onclick = f;
    if (pic) b.append(pic); else { b.textContent = label; b.classList.add('text'); }
    return b;
  };
  const draw = () => {
    who.hidden = h.count() < 2; [...who.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === dog)));
    edit.textContent = editing ? '完成' : '刪除'; edit.hidden = !heads.length; sure.hidden = !doomed;
    say.textContent = editing ? '點要刪掉的頭。' : '點一顆就換上去。';
    grid.classList.toggle('editing', editing);
    const worn = h.worn(dog), out: HTMLElement[] = [];
    if (!editing) out.push(cell('加新照片', false, () => { box.close(); h.add(dog); }), ...h.basics(dog).map((b) => cell(b.name, worn === b.id, () => void pick(b.id), b.pic)));
    heads.forEach((i, n) => { const im = new Image(); im.src = i.url; im.alt = ''; out.push(cell(editing ? `刪掉第 ${n + 1} 顆頭` : `第 ${n + 1} 顆頭`, editing ? doomed === i : worn === i.id, () => { if (editing) { doomed = i; draw(); sure.scrollIntoView({ block: 'nearest' }); } else void pick(i.id); }, im)); });
    grid.replaceChildren(...out);
  };
  const pick = async (id: string | null) => { box.close(); if (!(await h.wear(dog, id))) toast('這顆頭讀不出來，換一顆試試。'); };
  [...who.children].forEach((b, i) => { (b as HTMLElement).onclick = () => { dog = i; draw(); }; });
  edit.onclick = () => { editing = !editing; doomed = null; draw(); };
  $('head-no').onclick = () => { doomed = null; draw(); };
  $('head-yes').onclick = async () => {
    const d = doomed; if (!d) return;
    doomed = null;
    if (!(await deleteHead(d.id))) { toast('刪不掉，再試一次。'); draw(); return; }
    h.gone(d.id); URL.revokeObjectURL(d.url); heads = heads.filter((x) => x !== d); if (!heads.length) editing = false; draw();
  };
  $('heads-close').onclick = () => box.close();
  box.addEventListener('close', () => { if (!box.open) free(); });
  return async (d = 0) => {
    dog = Math.min(d, h.count() - 1); editing = false; doomed = null; free();
    try { heads = await listHeads(); } catch (e) { console.warn('頭的庫存讀不出來', e); }
    draw(); if (!box.open) box.showModal();
  };
}
