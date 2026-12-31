import './ui/style.css';
import { $, toast } from './ui/dom';
import { CONFIG } from './config';
import { RELEASES, VERSION } from './version';
import { nearestFree } from './yard/nav';

$('b-version').textContent = VERSION;
$('b-version').onclick = () => $<HTMLDialogElement>('log').showModal();
$('log-close').onclick = () => $<HTMLDialogElement>('log').close();
for (const r of RELEASES) {
  const h = document.createElement('h3'), u = document.createElement('ul');
  h.textContent = `v${r.v}（${r.date}）`;
  for (const i of r.items) { const l = document.createElement('li'); l.textContent = i; u.append(l); }
  $('log-body').append(h, u);
}
// 點視窗外面就關掉（換照片除外，怕調到一半不小心關掉）
for (const id of ['log', 'settings', 'heads']) $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); });

function fail(text: string) { const w = $('wait'); w.textContent = text; w.className = 'fail'; $('bar').querySelector<HTMLElement>('.main')!.hidden = true; }

async function start() {
  const canvas = $<HTMLCanvasElement>('stage');
  const THREE = await import('three');
  let renderer: InstanceType<typeof THREE.WebGLRenderer>;
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('沒有 WebGL2');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { console.warn(e); fail('這個瀏覽器不能顯示 3D 畫面。更新瀏覽器，或換一台裝置再試。'); return; }

  const [{ YardLight }, { Yard }, { Dog }, { Ball }, { OrbitCam }, { Input }, { Play }, { PhotoFlow }, { sampleFace }, store, { Sounds }, { soundPanel }, { headPanel }, { Fx }, { Meals }, { FOODS, portraits, shoot }, { ACTIONS }, { HOUND, createHound }, { COATS, createEarGeometry, furMaterial }] = await Promise.all([
    import('./yard/light'), import('./yard'), import('./dog'), import('./ball/ball'), import('./camera'), import('./ui/input'), import('./ball/play'), import('./ui/photo'), import('./face/sample'), import('./face/store'), import('./audio'), import('./ui/sounds'), import('./ui/heads'), import('./fx'), import('./food'), import('./food/models'), import('./dog/states'), import('./dog/hound'), import('./dog/body'),
  ]);

  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), yard = new Yard(scene), ball = new Ball(scene), fx = new Fx(scene), dog = new Dog(scene, ball, fx), light = new YardLight(scene, yard.root), orbit = new OrbitCam(yard.houseBox);
  const settings = store.loadSettings();
  dog.setHeadSize(settings.headSize);
  // 頭：先把舊版存的那顆搬進庫存
  const old = await store.moveOldHead(); if (old) { settings.heads[0] = old; store.saveSettings(settings); }
  /** 戴上庫存裡的頭，null 是預設的 */
  const wear = async (d: InstanceType<typeof Dog>, i: number, id: string | null) => {
    if (id === HOUND || (!id && i === 1)) { d.setFace(null); return true; }
    const f = id ? await store.loadHead(id) : null;
    d.setFace(f ?? (i === 1 ? null : sampleFace())); return !id || !!f;
  };
  await wear(dog, 0, settings.heads[0]);
  type D = typeof dog;
  const dogs: D[] = [dog]; let mate: D | null = null;
  /** 按鈕叫誰做：all 是全部 */
  let who: 'all' | 0 | 1 = 'all';
  const picked = () => (dogs.length < 2 || who === 'all' ? dogs : [dogs[who]]);
  const meals = new Meals(scene, () => dogs);

  // 畫面大小和畫質
  const query = new URLSearchParams(location.search), locked = query.has('q');
  let level = locked ? Math.min(CONFIG.quality.levels.length - 1, Math.max(0, Number(query.get('q')) || 0)) : 0;
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(CONFIG.quality.levels[level][0], devicePixelRatio)); renderer.setSize(w, h, false); orbit.resize(w, h);
  };
  const quality = () => { yard.setGrass(CONFIG.quality.levels[level][1]); fit(); };
  new ResizeObserver(fit).observe(canvas);

  // 下面的按鈕：動作一排、食物一排、主要按鈕一排
  const play = new Play(canvas, () => dogs, ball, orbit), hint = $('hint'), toss = $('b-ball'), feed = $('b-food'), acts = $('acts'), foods = $('foods');
  let thrown = false;
  const chip = (text: string, f: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn chip'; b.textContent = text; b.onclick = f; return b; };
  const whom = chip('兩隻', () => { who = who === 'all' ? 0 : who === 0 ? 1 : 'all'; refresh(); }); whom.id = 'b-who'; whom.hidden = true;
  const sit = chip('坐下', () => play.command('sit', picked())), lie = chip('趴下', () => play.command('lie', picked())); sit.id = 'b-sit'; lie.id = 'b-lie';
  const pairs: HTMLElement[] = [];
  // 拉屎要先吃過東西；地上有屎才會冒出吃屎
  const poo = chip('拉屎', () => { const full = picked().filter((d) => d.belly.length); if (full.length) play.command('poop', full); else toast('肚子空空的，先餵牠吃東西。'); }); poo.id = 'b-poop'; poo.classList.add('gold');
  const eatPoo = $('b-eat-poop'); eatPoo.onclick = () => { const p = picked(); play.command('up', p); meals.feast(p); };
  const checkPoo = () => { poo.classList.toggle('empty', !picked().some((d) => d.belly.length)); eatPoo.hidden = !meals.piles.length; };
  acts.append(whom, poo, sit, lie, ...ACTIONS.filter((a) => a.id !== 'poop').map((a) => { const b = chip(a.name, () => play.command(a.id, a.pair ? [picked()[0]] : picked())); b.dataset.act = a.id; if (a.pair) { b.hidden = true; pairs.push(b); } return b; }));
  const refresh = () => {
    const p = picked(); whom.hidden = dogs.length < 2; for (const b of pairs) b.hidden = dogs.length < 2;
    whom.textContent = who === 'all' ? '叫兩隻' : who === 0 ? '叫公狗' : '叫母狗'; whom.setAttribute('aria-label', `${whom.textContent}，按一下換`);
    sit.textContent = p.every((d) => d.cmd.sit) ? '起來' : '坐下'; lie.textContent = p.every((d) => d.cmd.lie && d.cmd.stay) ? '起來' : '趴下';
  };
  play.onChange = () => {
    refresh();
    toss.textContent = play.on ? '收球' : '丟球'; toss.classList.toggle('red', !play.on);
    if (play.on && !thrown) { hint.textContent = '抓住球，往上滑出去'; hint.hidden = ball.hold !== 'hand'; } else if (hint.dataset.done || thrown) hint.hidden = true; else hint.textContent = '摸摸牠的頭';
  };
  play.onThrow = () => { thrown = true; hint.dataset.done = '1'; hint.hidden = true; };
  toss.onclick = () => play.toggle();
  const tray = (open: boolean) => {
    if (open && !foods.childElementCount) { let pics: string[] = []; try { pics = portraits(); } catch (e) { console.warn('食物的小圖畫不出來', e); }
      foods.append(...FOODS.map((f, i) => { const b = chip(f.name, () => { if (!meals.serve(f.id, orbit.cam.position, picked()[Math.floor(Math.random() * picked().length)])) toast('先等牠吃完，地上放不下了。'); }); b.classList.add('food'); b.dataset.food = f.id; if (pics[i]) { const im = new Image(); im.src = pics[i]; im.alt = ''; b.prepend(im); } return b; })); }
    foods.hidden = !open; acts.hidden = open; feed.textContent = open ? '收起來' : '餵食'; feed.setAttribute('aria-expanded', String(open));
  };
  feed.onclick = () => tray(foods.hidden);
  for (const e of [acts, foods]) e.addEventListener('wheel', (v) => { if (!v.deltaX) e.scrollLeft += v.deltaY; }, { passive: true });
  const input = new Input(canvas, () => dogs, orbit, play);
  input.onFirstPet = () => { hint.dataset.done = '1'; if (!play.on) hint.hidden = true; };

  // 換頭
  let target = 0;
  const wore = (i: number) => { orbit.lookAtFace(dogs[i].root.rotation.y); if (dogs[i].machine.current.sit) dogs[i].machine.go('shake'); };
  const flow = new PhotoFlow((face, again) => {
    const i = Math.min(target, dogs.length - 1), back = again ? (settings.heads[i] ?? undefined) : undefined;
    dogs[i].setFace(face); wore(i);
    void store.saveHead(face, back).then((id) => { if (!id) { toast('頭裝好了，但這台裝置存不起來，重新整理就會不見。'); return; } settings.heads[i] = id; store.saveSettings(settings); });
  });
  const pics: string[] = [];
  const basics = (i: number) => {
    if (!pics[i]) try { [pics[i]] = shoot([() => { const c = COATS[i ? 'female' : 'male'], h = createHound(c), g = new THREE.Group(), eg = createEarGeometry(c); g.add(h.mesh); for (const s of [1, -1]) { const e = new THREE.Mesh(eg, furMaterial()), at = h.ears[s > 0 ? 'L' : 'R'].at; e.position.copy(at); e.scale.x = s; e.rotation.z = -s * h.ears.L.tilt; g.add(e); } return g; }], 200, [0.9, 1.25, 5.6], [0, 0.88, 0]); } catch (e) { console.warn('狗頭的小圖畫不出來', e); }
    const im = new Image(); im.alt = ''; im.src = pics[i] ?? '';
    const hound = { id: i ? null : HOUND, name: '一般狗頭', pic: im as HTMLElement };
    return i ? [hound] : [{ id: null, name: '預設的頭', pic: sampleFace().image as HTMLElement }, hound];
  };
  const openHeads = headPanel({
    count: () => dogs.length, worn: (i) => settings.heads[i], basics,
    wear: async (i, id) => { const ok = await wear(dogs[i], i, id); settings.heads[i] = ok ? id : null; store.saveSettings(settings); flow.forget(); wore(i); return ok; },
    add: (i) => { target = i; flow.pick(); },
    gone: (id) => { flow.forget(); [dog, mate].forEach((d, i) => { if (settings.heads[i] === id) { settings.heads[i] = null; d?.setFace(i ? null : sampleFace()); } }); store.saveSettings(settings); },
  });
  $('b-photo').onclick = () => void openHeads(who === 1 ? 1 : 0);

  // 第二隻狗：從狗屋那邊跑出來
  const second = async (on: boolean, greet: boolean) => {
    if (on && !mate) { mate = new Dog(scene, ball, fx, true); mate.setHeadSize(settings.headSize); await wear(mate, 1, settings.heads[1]); mate.show(false); }
    if (!mate || on === dogs.includes(mate) || on !== settings.second) return;
    if (on) {
      const p = nearestFree(greet ? { x: 4.1, z: -2.2 } : { x: dog.walk.x + 1.5, z: dog.walk.z - 0.5 });
      mate.place(p.x, p.z, Math.atan2(dog.walk.x - p.x, dog.walk.z - p.z)); mate.show(true); dogs.push(mate);
      dog.pal = mate; mate.pal = dog; dog.walk.others = [mate.walk]; mate.walk.others = [dog.walk];
      if (play.on) mate.cmd.base = nearestFree({ x: dog.cmd.base!.x + 1.25, z: dog.cmd.base!.z }); else if (greet) mate.machine.go('greet');
    } else {
      if (target === 1) { target = 0; flow.forget(); } // 不然重新對位會蓋到另一隻的頭
      play.gone(mate); meals.release(mate); mate.petEnd(); Object.assign(mate.cmd, { sit: false, lie: false, act: null }); mate.machine.go('stand');
      mate.show(false); dogs.pop(); dog.pal = mate.pal = null; dog.walk.others = []; who = 'all';
    }
    refresh();
  };

  const box = $<HTMLDialogElement>('settings'), size = $<HTMLInputElement>('s-size'), out = $('s-size-out');
  size.min = String(CONFIG.head.min); size.max = String(CONFIG.head.max); size.value = String(settings.headSize); out.textContent = settings.headSize.toFixed(2);
  size.oninput = () => { settings.headSize = +size.value; out.textContent = settings.headSize.toFixed(2); for (const d of [dog, mate]) d?.setHeadSize(settings.headSize); store.saveSettings(settings); };
  const sounds = new Sounds(settings.sound), openSounds = soundPanel(sounds, (on) => { settings.sound = on; store.saveSettings(settings); });
  void sounds.load();
  const pair = $<HTMLInputElement>('s-second'); pair.checked = settings.second;
  pair.onchange = () => { settings.second = pair.checked; store.saveSettings(settings); void second(pair.checked, true).catch((e) => { console.error(e); toast('第二隻狗出不來，重新整理再試一次。'); }); };
  $('b-settings').onclick = () => { $('s-adjust').hidden = !flow.canAdjust; box.showModal(); };
  $('s-close').onclick = () => box.close();
  $('s-sounds').onclick = () => { box.close(); openSounds(); };
  $('s-adjust').onclick = () => { box.close(); flow.adjust(); };

  // 主迴圈
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, last = 0, time = 0, acc = 0, frames = 0, warm = 0, fps = 0;
  const eye = new THREE.Vector3();
  /** 鏡頭繞著誰轉：兩隻都在就是中間，指定一隻就跟那隻 */
  const focus = () => { const p = picked(); eye.set(0, 0.95, 0); for (const d of p) { eye.x += d.root.position.x / p.length; eye.z += d.root.position.z / p.length; } return eye; };
  const step = (dt: number) => {
    time += dt;
    yard.update(time, reduce.matches);
    orbit.update(dt, dog.cmd.base ?? focus(), who === 'all' || play.on ? play.watch() : []);
    meals.update(dt); checkPoo();
    for (const d of dogs) d.update(dt, time, orbit.cam.position);
    play.update(dt);
    ball.update(dt);
    fx.update(dt);
    sounds.update(dt, dogs, ball);
    const [a, b] = dogs, mid = b ? { x: (a.walk.x + b.walk.x) / 2, z: (a.walk.z + b.walk.z) / 2 } : a.walk;
    light.follow(mid, b ? Math.max(2, Math.ceil(Math.hypot(a.walk.x - b.walk.x, a.walk.z - b.walk.z) + 3) / 2 + 0.3) : 2);
    yard.hideBlockers(orbit.cam.position, focus());
    renderer.render(scene, orbit.cam);
  };
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const real = (now - last) / 1000; last = now;
    step(Math.min(0.05, Math.max(0.001, real)));
    input.frame();
    // 量格數，太慢就降一級。剛開始那兩秒在編譯，不算
    warm += real; if (warm < 2 || real > 0.5) return;
    acc += real; frames++;
    if (acc > 1.5) {
      fps = frames / acc; acc = frames = 0;
      if (!locked && fps < CONFIG.quality.minFps && level < CONFIG.quality.levels.length - 1) { level++; quality(); warm = 1; }
    }
  };
  const run = () => { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; for (const d of dogs) d.petEnd(); play.release(false); sounds.pause(true); } else { run(); sounds.pause(false); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; fail('3D 畫面中斷了，重新整理就會回來。'); $('wait').hidden = false; });

  quality();
  orbit.update(1, dog.root.position);
  dog.update(0.016, 0, orbit.cam.position);
  light.bake(renderer, orbit.cam, dog.root);
  if (settings.second) await second(true, false);
  refresh();
  $('wait').hidden = true; $('hint').hidden = false;
  run();

  // 網址加 #test 才有，自動測試用
  if (location.hash === '#test') Object.assign(window, { game: { meals, fx, dogs, dog, second: (on: boolean) => { settings.second = on; return second(on, false); }, tris: () => dogs.reduce((n, d) => n + d.triangles(), 0), sounds, ball, play, orbit, input, yard, renderer, step, stop: () => { cancelAnimationFrame(raf); raf = -1; }, info: () => ({ fps, level, tris: dog.triangles(), calls: renderer.info.render.calls, all: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }) } });
}
start().catch((e) => { console.error(e); fail('院子打不開，重新整理再試一次。'); });
