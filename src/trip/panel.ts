// 出門時畫面上的字和按鈕
import { $ } from '../ui/dom';

export interface Btn { id: string; text: string; red?: boolean; off?: boolean; act: () => void }
const show = (id: string, on: boolean) => { $(id).hidden = !on; };
export const panel = {
  open(on: boolean) { show('trip', on); document.body.classList.toggle('away', on); if (!on) { for (const e of document.querySelectorAll('.lens')) e.remove(); } },
  clear() { panel.say(''); panel.meter(null); panel.clock(null); panel.note(null); panel.buttons([]); },
  say(t: string) { if ($('trip-say').textContent !== t) $('trip-say').textContent = t; },
  meter(k: number | null, t = '') { show('trip-meter', k !== null); if (k !== null) { $('trip-fill').style.width = `${Math.round(k * 100)}%`; $('trip-num').textContent = t; } },
  clock(t: string | null) { show('trip-clock', t !== null); if (t !== null) $('trip-clock').textContent = t; },
  note(t: string | null) { show('trip-note', !!t); if (t) $('trip-note').textContent = t; },
  buttons(list: Btn[]) {
    $('trip-bar').replaceChildren(...list.map((b) => { const e = document.createElement('button'); e.type = 'button'; e.className = b.red ? 'btn red' : 'btn'; e.id = `t-${b.id}`; e.textContent = b.text; e.disabled = !!b.off; e.onclick = b.act; return e; }));
  },
  /** 水滴甩到螢幕上 */
  splash(n: number) {
    for (let i = 0; i < n; i++) { const d = document.createElement('div'), s = 14 + Math.random() * 44; d.className = 'lens'; d.style.cssText = `left:${Math.random() * 96}%;top:${Math.random() * 74}%;width:${s}px;height:${s * 1.15}px`; d.onanimationend = () => d.remove(); $('trip').prepend(d); }
  },
};
