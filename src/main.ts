import './ui/style.css';
import { $, toast } from './ui/dom';
import { CONFIG } from './config';
import { RELEASES, VERSION } from './version';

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
for (const id of ['log', 'settings']) $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); });

function fail(text: string) { const w = $('wait'); w.textContent = text; w.className = 'fail'; $('bar').querySelector<HTMLElement>('.main')!.hidden = true; }

async function start() {
  const canvas = $<HTMLCanvasElement>('stage');
  const THREE = await import('three');
  let renderer: InstanceType<typeof THREE.WebGLRenderer>;
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('沒有 WebGL2');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { console.warn(e); fail('這個瀏覽器不能顯示 3D 畫面。更新瀏覽器，或換一台裝置再試。'); return; }

  const [{ YardLight }, { Yard }, { Dog }, { Ball }, { OrbitCam }, { Input }, { Play }, { PhotoFlow }, { sampleFace }, store, { Sounds }, { soundPanel }] = await Promise.all([
    import('./yard/light'), import('./yard'), import('./dog'), import('./ball/ball'), import('./camera'), import('./ui/input'), import('./ball/play'), import('./ui/photo'), import('./face/sample'), import('./face/store'), import('./audio'), import('./ui/sounds'),
  ]);

  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), yard = new Yard(scene), ball = new Ball(scene), dog = new Dog(scene, ball), light = new YardLight(scene, yard.root), orbit = new OrbitCam(yard.houseBox);
  const settings = store.loadSettings();
  dog.setHeadSize(settings.headSize);
  const saved = await store.loadFace();
  dog.setFace(saved ?? sampleFace());

  // 畫面大小和畫質
  const query = new URLSearchParams(location.search), locked = query.has('q');
  let level = locked ? Math.min(CONFIG.quality.levels.length - 1, Math.max(0, Number(query.get('q')) || 0)) : 0;
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(CONFIG.quality.levels[level][0], devicePixelRatio)); renderer.setSize(w, h, false); orbit.resize(w, h);
  };
  const quality = () => { yard.setGrass(CONFIG.quality.levels[level][1]); fit(); };
  new ResizeObserver(fit).observe(canvas);

  // 坐下和丟球
  const play = new Play(canvas, dog, ball, orbit), hint = $('hint'), sit = $('b-sit'), toss = $('b-ball');
  let thrown = false;
  play.onChange = () => {
    sit.textContent = dog.cmd.sit ? '起來' : '坐下';
    toss.textContent = play.on ? '收球' : '丟球'; toss.classList.toggle('red', !play.on);
    if (play.on && !thrown) { hint.textContent = '抓住球，往上滑出去'; hint.hidden = ball.hold !== 'hand'; } else if (hint.dataset.done || thrown) hint.hidden = true; else hint.textContent = '摸摸牠的頭';
  };
  play.onThrow = () => { thrown = true; hint.dataset.done = '1'; hint.hidden = true; };
  sit.onclick = () => play.toggleSit();
  toss.onclick = () => play.toggle();
  const input = new Input(canvas, dog, orbit, play);
  input.onFirstPet = () => { hint.dataset.done = '1'; if (!play.on) hint.hidden = true; };

  // 換照片和設定
  let hasPhoto = !!saved;
  const flow = new PhotoFlow((face) => {
    dog.setFace(face); hasPhoto = true;
    orbit.lookAtFace(dog.root.rotation.y); dog.machine.go('shake');
    void store.saveFace(face).then((ok) => { if (!ok) toast('頭裝好了，但這台裝置存不起來，重新整理就會不見。'); });
  });
  $('b-photo').onclick = () => flow.pick();
  const box = $<HTMLDialogElement>('settings'), size = $<HTMLInputElement>('s-size'), out = $('s-size-out');
  size.min = String(CONFIG.head.min); size.max = String(CONFIG.head.max); size.value = String(settings.headSize); out.textContent = settings.headSize.toFixed(2);
  size.oninput = () => { settings.headSize = +size.value; out.textContent = settings.headSize.toFixed(2); dog.setHeadSize(settings.headSize); store.saveSettings(settings); };
  const sounds = new Sounds(settings.sound), drawSounds = soundPanel(sounds, (on) => { settings.sound = on; store.saveSettings(settings); });
  void sounds.load();
  $('b-settings').onclick = () => { drawSounds(); $('s-adjust').hidden = !flow.canAdjust; $('s-remove').hidden = !hasPhoto; $('s-sure').hidden = true; box.showModal(); };
  $('s-close').onclick = () => box.close();
  $('s-adjust').onclick = () => { box.close(); flow.adjust(); };
  $('s-remove').onclick = () => { $('s-sure').hidden = false; $('s-remove').hidden = true; };
  $('s-no').onclick = () => { $('s-sure').hidden = true; $('s-remove').hidden = false; };
  $('s-yes').onclick = async () => {
    const ok = await store.deleteFace();
    box.close();
    if (!ok) { toast('刪不掉，重新整理後再試一次。'); return; }
    flow.forget(); hasPhoto = false; dog.setFace(sampleFace()); toast('照片刪掉了。');
  };

  // 主迴圈
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, last = 0, time = 0, acc = 0, frames = 0, warm = 0, fps = 0;
  const eye = new THREE.Vector3();
  const step = (dt: number) => {
    time += dt;
    yard.update(time, reduce.matches);
    orbit.update(dt, dog.cmd.base ?? dog.root.position, play.watch());
    dog.update(dt, time, orbit.cam.position);
    play.update(dt);
    ball.update(dt);
    sounds.update(dt, dog, ball);
    light.follow(dog.root.position);
    yard.hideBlockers(orbit.cam.position, eye.set(dog.root.position.x, 0.95, dog.root.position.z));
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
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; dog.petEnd(); play.release(false); sounds.pause(true); } else { run(); sounds.pause(false); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; fail('3D 畫面中斷了，重新整理就會回來。'); $('wait').hidden = false; });

  quality();
  orbit.update(1, dog.root.position);
  dog.update(0.016, 0, orbit.cam.position);
  light.bake(renderer, orbit.cam, dog.root);
  $('wait').hidden = true; $('hint').hidden = false;
  run();

  // 網址加 #test 才有，自動測試用
  if (location.hash === '#test') Object.assign(window, { game: { dog, sounds, ball, play, orbit, input, yard, renderer, step, stop: () => { cancelAnimationFrame(raf); raf = -1; }, info: () => ({ fps, level, tris: dog.triangles(), calls: renderer.info.render.calls, all: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }) } });
}
start().catch((e) => { console.error(e); fail('院子打不開，重新整理再試一次。'); });
