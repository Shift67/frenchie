export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let timer = 0;
/** 下面跳一行小字，幾秒後消失 */
export function toast(text: string, ms = 4200) {
  const t = $('toast'); t.textContent = text; t.hidden = false;
  clearTimeout(timer); timer = window.setTimeout(() => { t.hidden = true; }, ms);
}
