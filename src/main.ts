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

  const [{ YardLight }, { Yard }, { Dog }, { Ball }, { OrbitCam }, { Input }, { Play }, { PhotoFlow }, { sampleFace }, store, { Sounds }, { soundPanel }, { headPanel }, { Fx }, { Meals }, { FOODS, portraits, shoot }, { ACTIONS }, { HOUND, createHound }, { COATS, createEarGeometry, furMaterial }, { Stick }, { Outing }, { Bath }, { Race }] = await Promise.all([
    import('./yard/light'), import('./yard'), import('./dog'), import('./ball/ball'), import('./camera'), import('./ui/input'), import('./ball/play'), import('./ui/photo'), import('./face/sample'), import('./face/store'), import('./audio'), import('./ui/sounds'), import('./ui/heads'), import('./fx'), import('./food'), import('./food/models'), import('./dog/states'), import('./dog/hound'), import('./dog/body'), import('./ui/stick'), import('./trip'), import('./trip/bath'), import('./trip/race'),
  ]);

  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), yard = new Yard(scene), ball = new Ball(scene), fx = new Fx(scene), dog = new Dog(scene, ball, fx), light = new YardLight(scene), orbit = new OrbitCam(yard.houseBox);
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
  const play = new Play(canvas, () => dogs, ball, orbit), hint = $('hint'), toss = $('b-ball'), acts = $('acts'), foods = $('foods'), games = $('games');
  let thrown = false;
  // 第一次玩的提示：先摸頭，再教搖桿。教過就不再出現
  let taught = false; try { taught = !!localStorage.getItem('frenchie:tips'); } catch { /* 無痕模式 */ }
  const tips = ['摸摸牠的頭', '按住畫面左下角，可以帶牠走'];
  const chip = (text: string, f: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn chip'; b.textContent = text; b.onclick = f; return b; };
  // 有兩隻時，左上角選叫誰
  const whom = $('who'), names = [['all', '兩隻'], [0, '公狗'], [1, '母狗']] as const;
  for (const [v, t] of names) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.id = `who-${v}`; b.onclick = () => { who = v; refresh(); }; whom.append(b); }
  const sit = chip('坐下', () => play.command('sit', picked())), lie = chip('趴下', () => play.command('lie', picked())); sit.id = 'b-sit'; lie.id = 'b-lie';
  const pairs: HTMLElement[] = [];
  // 拉屎要先吃過東西；地上有屎才會冒出吃屎
  const poo = chip('拉屎', () => { const full = picked().filter((d) => d.belly.length); if (full.length) play.command('poop', full); else toast('肚子空空的，先餵牠吃東西。'); }); poo.id = 'b-poop'; poo.classList.add('gold');
  const eatPoo = $('b-eat-poop'); eatPoo.onclick = () => { const p = picked(); play.command('up', p); meals.feast(p); };
  const checkPoo = () => { poo.classList.toggle('empty', !picked().some((d) => d.belly.length)); eatPoo.hidden = !meals.piles.length; eatAll.hidden = !meals.leftovers; };
  // 地上有食物就能叫牠放下手邊的事去吃光
  const eatAll = $('b-eat-all'); eatAll.onclick = () => { const p = picked(); if (play.on) play.toggle(); play.command('up', p); meals.finish(p); };
  // 出門：洗澡、障礙賽。第一次去才蓋場景
  let bath: InstanceType<typeof Bath> | null = null, race: InstanceType<typeof Race> | null = null;
  const travel = (stage: () => Parameters<InstanceType<typeof Outing>['go']>[0], d: D, walk: boolean) => { if (outing.busy) return; if (play.on) play.toggle(); play.command('up', dogs); meals.release(d); if (ball.hold === 'mouth' && ball.owner === d.walk) ball.take('free', ball.pos, 0.01); try { outing.go(stage(), d, walk); } catch (e) { console.error(e); toast('打不開，重新整理再試一次。'); } };
  const wash = chip('洗澡', () => { const p = picked(); travel(() => (bath ??= new Bath(canvas, orbit, fx)), p.reduce((a, b) => (b.dirt.amount > a.dirt.amount + 0.05 ? b : a)), true); }); wash.id = 'b-bath';
  const compete = chip('障礙賽', () => travel(() => (race ??= new Race(canvas, orbit, fx)), picked()[0], false)); compete.id = 'b-race';
  const making = (list: typeof ACTIONS) => list.map((a) => { const b = chip(a.name, () => play.command(a.id, a.pair ? [picked()[0]] : picked())); b.dataset.act = a.id; if (a.pair) { b.hidden = true; pairs.push(b); } return b; });
  const toy = (a: { id: string }) => a.id === 'mud' || a.id === 'invite';
  acts.append(poo, sit, lie, ...making(ACTIONS.filter((a) => a.id !== 'poop' && !toy(a)))); games.append(compete, wash, ...making(ACTIONS.filter(toy)));
  const refresh = () => {
    const p = picked(); whom.hidden = dogs.length < 2; for (const b of pairs) b.hidden = dogs.length < 2;
    for (const [v] of names) $(`who-${v}`).setAttribute('aria-pressed', String(who === v));
    sit.textContent = p.every((d) => d.cmd.sit) ? '起來' : '坐下'; lie.textContent = p.every((d) => d.cmd.lie && d.cmd.stay) ? '起來' : '趴下';
    for (const b of [sit, lie]) b.setAttribute('aria-pressed', String(b.textContent === '起來'));
  };
  play.onChange = () => {
    refresh();
    toss.textContent = play.on ? '收球' : '丟球'; toss.classList.toggle('red', play.on); if (play.on !== document.body.classList.contains('playing')) { document.body.classList.toggle('playing', play.on); if (play.on) tray('games'); }
    if (play.on && !thrown) { hint.textContent = '抓住球，往上滑出去'; hint.hidden = ball.hold !== 'hand'; } else if (thrown || (hint.dataset.done && taught)) hint.hidden = true; else if (hint.dataset.done) { hint.textContent = tips[1]; hint.hidden = false; } else hint.textContent = tips[0];
  };
  play.onThrow = () => { thrown = true; hint.dataset.done = '1'; hint.hidden = true; };
  toss.onclick = () => play.toggle();
  // 下面的分類，同時只開一個，再按一次就收起來
  const TRAYS = { acts: 'b-acts', foods: 'b-food', games: 'b-play' } as const; type Tray = keyof typeof TRAYS;
  const tray = (open: Tray | null) => {
    if (open === 'foods' && !foods.childElementCount) { let pics: string[] = []; try { pics = portraits(); } catch (e) { console.warn('食物的小圖畫不出來', e); }
      foods.append(...FOODS.map((f, i) => { const b = chip(f.name, () => { if (!meals.serve(f.id, orbit.cam.position, picked()[Math.floor(Math.random() * picked().length)])) toast('先等牠吃完，地上放不下了。'); }); b.classList.add('food'); b.dataset.food = f.id; if (pics[i]) { const im = new Image(); im.src = pics[i]; im.alt = ''; b.prepend(im); } return b; })); }
    for (const k of Object.keys(TRAYS) as Tray[]) { $(k).hidden = k !== open; $(TRAYS[k]).setAttribute('aria-expanded', String(k === open)); }
  };
  for (const k of Object.keys(TRAYS) as Tray[]) { $(TRAYS[k]).onclick = () => tray($(k).hidden ? k : null); $(k).addEventListener('wheel', (v) => { if (!v.deltaX && $(k).scrollWidth > $(k).clientWidth) $(k).scrollLeft += v.deltaY; }, { passive: true }); }
  // 手機畫面小：一開始先收起來，碰到院子也自動收，才看得到狗
  const small = matchMedia('(max-width: 480px), (max-height: 480px)');
  if (small.matches) tray(null);
  canvas.addEventListener('pointerdown', () => { if (small.matches && !play.on) tray(null); });
  // 隱藏：只留一顆「顯示」，摸、搖桿、丟球、轉鏡頭都照樣能用
  const hide = $('b-hide');
  hide.onclick = () => { const on = document.body.classList.toggle('bare'); hide.textContent = on ? '顯示' : '隱藏'; hide.setAttribute('aria-pressed', String(on)); };
  // 全螢幕：手機順便轉成橫的。iPhone 的 Safari 沒有開放，就不放這顆按鈕
  const full = $('s-full'); full.hidden = !document.fullscreenEnabled;
  full.onclick = async () => {
    box.close();
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (small.matches) await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => { /* 不能鎖方向就自己轉 */ });
    } catch { toast('這台裝置不能全螢幕。'); }
  };
  document.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement ? '離開全螢幕' : small.matches ? '全螢幕橫放' : '全螢幕'; });
  if (small.matches) full.textContent = '全螢幕橫放';
  // 搖桿一出現，狗就放下手邊的事跟著走
  const stick = new Stick(orbit, () => ball.hold !== 'hand', () => { const p = picked(); if (play.on) play.toggle(); play.command('up', p); for (const d of p) meals.release(d); return p; });
  const input = new Input(canvas, () => dogs, orbit, play, stick), outing = new Outing(scene, renderer, light, orbit, yard, input);
  input.onFirstPet = () => { hint.dataset.done = '1'; if (play.on) return; hint.hidden = taught; hint.textContent = tips[1]; };
  stick.onUse = () => { taught = true; if (!play.on) hint.hidden = true; try { localStorage.setItem('frenchie:tips', '1'); } catch { /* 存不起來就下次再教 */ } };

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
  const focus = () => { const p = outing.dog ? [outing.dog] : picked(); eye.set(0, 0.95, 0); for (const d of p) { eye.x += d.root.position.x / p.length; eye.z += d.root.position.z / p.length; } return eye; };
  const step = (dt: number) => {
    time += dt;
    if (outing.away) { // 不在院子裡：院子先停住
      const d = outing.dog!; d.update(dt, time, orbit.cam.position); outing.update(dt); fx.update(dt); sounds.update(dt, [d], ball);
      if (outing.away) { light.follow(d.walk, 2); renderer.render(scene, orbit.cam); return; }
    }
    yard.update(time, reduce.matches);
    orbit.update(dt, dog.cmd.base ?? focus(), !outing.busy && (who === 'all' || play.on) ? play.watch() : []);
    stick.update(); meals.update(dt); checkPoo();
    for (const d of dogs) d.update(dt, time, orbit.cam.position);
    outing.update(dt); if (outing.away) return;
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
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; input.drop(); sounds.pause(true); } else { run(); sounds.pause(false); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; fail('3D 畫面中斷了，重新整理就會回來。'); $('wait').hidden = false; });

  quality();
  orbit.update(1, dog.root.position);
  dog.update(0.016, 0, orbit.cam.position);
  light.bake(renderer, orbit.cam, yard.root, [dog.root]);
  if (settings.second) await second(true, false);
  refresh();
  $('wait').hidden = true; $('hint').hidden = false;
  run();

  // 網址加 #test 才有，自動測試用
  if (location.hash === '#test') Object.assign(window, { game: { outing, stick, get bath() { return bath; }, get race() { return race; }, meals, fx, dogs, dog, second: (on: boolean) => { settings.second = on; return second(on, false); }, tris: () => dogs.reduce((n, d) => n + d.triangles(), 0), sounds, ball, play, orbit, input, yard, renderer, step, stop: () => { cancelAnimationFrame(raf); raf = -1; }, info: () => ({ fps, level, tris: dog.triangles(), calls: renderer.info.render.calls, all: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }) } });
}
start().catch((e) => { console.error(e); fail('院子打不開，重新整理再試一次。'); });
