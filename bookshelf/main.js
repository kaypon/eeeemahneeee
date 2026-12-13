import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ALBUMS } from './albums.js';
import {
  buildSides, sideSources, loadImage, drawSide, drawCover, drawBack, drawSpine, drawEndpaper, drawPageEdge, PAPER,
} from './pages.js';

// ---------- basics ----------
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const ease = {
  inOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOTION = reduceMotion ? 0.12 : 1;
const coarse = matchMedia('(pointer: coarse)').matches;
// moving focus around only helps keyboard users; for taps and clicks it just lights up stray UI
let usingKeys = false;
addEventListener('keydown', e => { if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ') usingKeys = true; }, true);
addEventListener('pointerdown', () => { usingKeys = false; }, true);

const canvas = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color('#d9d7d2');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.28;

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 60);

// ---------- tweens ----------
let now = performance.now() / 1000;
const tweens = new Set();
function tween(dur, fn, easeFn = ease.inOut, delay = 0) {
  return new Promise(res => tweens.add({ t0: now + delay * MOTION, dur: Math.max(dur * MOTION, 1e-4), fn, easeFn, res }));
}
function runTweens() {
  for (const tw of tweens) {
    if (now < tw.t0) continue;
    const k = clamp((now - tw.t0) / tw.dur, 0, 1);
    tw.fn(tw.easeFn(k), k);
    if (k >= 1) { tweens.delete(tw); tw.res(); }
  }
}

// ---------- room ----------
const SHELF_Y = 0;            // top surface of the shelf
const SHELF_W = 2.3, SHELF_D = 0.74;
const WALL_Z = -SHELF_D - 0.02;
const SPINE_Z = -0.045;       // books' spines sit just behind the shelf's front edge

const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 9),
  new THREE.MeshStandardMaterial({ color: '#f1f1ef', roughness: 0.96 }));
wall.position.set(0, 0.6, WALL_Z);
wall.receiveShadow = true;
scene.add(wall);

const steel = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.42, metalness: 0.55 });
const shelf = new THREE.Mesh(new THREE.BoxGeometry(SHELF_W, 0.03, SHELF_D), steel);
shelf.position.set(0, SHELF_Y - 0.015, WALL_Z + SHELF_D / 2);
shelf.castShadow = shelf.receiveShadow = true;
scene.add(shelf);

// a framed piece of her art leaning on the wall, a vase, and a stack of books lying flat
function decor() {
  const g = new THREE.Group();
  const fw = 0.4, fh = 0.52, fd = 0.025, border = 0.022;
  const frame = new THREE.Group();
  const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), steel);
  frameMesh.castShadow = true;
  const matBoard = new THREE.Mesh(new THREE.PlaneGeometry(fw - border * 2, fh - border * 2),
    new THREE.MeshStandardMaterial({ color: '#f7f6f2', roughness: 0.9 }));
  matBoard.position.z = fd / 2 + 0.001;
  const artMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 });
  const art = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), artMat);
  art.position.z = fd / 2 + 0.002;
  new THREE.TextureLoader().load('assets/art/chakra-blooms/crown.webp', t => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    const a = t.image.width / t.image.height, bw = fw - border * 2 - 0.06, bh = fh - border * 2 - 0.06;
    const s = Math.min(bw / a, bh);
    art.scale.set(s * a, s, 1); artMat.map = t; artMat.needsUpdate = true;
  });
  frame.add(frameMesh, matBoard, art);
  frame.position.set(-0.78, SHELF_Y + fh / 2 * Math.cos(0.09), WALL_Z + 0.07);
  frame.rotation.x = -0.09;
  g.add(frame);

  const profile = [[0, 0], [0.05, 0], [0.068, 0.02], [0.074, 0.07], [0.066, 0.14], [0.042, 0.2], [0.03, 0.235], [0.034, 0.26], [0.031, 0.262], [0.026, 0.24], [0.026, 0.2]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const vase = new THREE.Mesh(new THREE.LatheGeometry(profile, 48),
    new THREE.MeshStandardMaterial({ color: '#e7e1d6', roughness: 0.55 }));
  vase.position.set(0.5, SHELF_Y, -0.32);
  vase.castShadow = vase.receiveShadow = true;
  g.add(vase);
  const stemMat = new THREE.MeshStandardMaterial({ color: '#6f6248', roughness: 0.8 });
  [[0.02, 0.42, 0.12], [-0.03, 0.36, -0.18], [0.01, 0.3, 0.3]].forEach(([dx, len, lean]) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.004, len, 6), stemMat);
    stem.position.set(0.5 + dx + Math.sin(lean) * len / 2, SHELF_Y + 0.2 + Math.cos(lean) * len / 2, -0.32);
    stem.rotation.z = -lean;
    stem.castShadow = true;
    g.add(stem);
  });

  const lying = [['#2a2927', 0.05, 0.62, 0.46], ['#d9d2c3', 0.04, 0.58, 0.42]];
  let y = SHELF_Y;
  lying.forEach(([col, t, w, d], i) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }));
    b.position.set(0.86 + i * 0.012, y + t / 2, WALL_Z + d / 2 + 0.06);
    b.rotation.y = i ? 0.05 : -0.03;
    b.castShadow = b.receiveShadow = true;
    y += t;
    g.add(b);
  });
  return g;
}
scene.add(decor());

// ---------- light ----------
scene.add(new THREE.HemisphereLight('#ffffff', '#d6d3cd', 0.62));

const key = new THREE.SpotLight('#fffaf3', 1.9, 0, 0.62, 1, 0);
key.position.set(0.5, 2.7, 4.2);
key.target.position.set(0, 0.35, WALL_Z);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
key.shadow.radius = 14;
key.shadow.blurSamples = 20;
scene.add(key, key.target);

// the reading lamp: only on while a book is open, so the turning page throws a shadow
const lamp = new THREE.SpotLight('#fff6ea', 0, 0, 0.5, 0.7, 0);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
lamp.shadow.bias = -0.0002;
lamp.shadow.normalBias = 0.01;
lamp.shadow.radius = 8;
lamp.shadow.blurSamples = 16;
scene.add(lamp, lamp.target);

// a dark veil between the shelf and an open book
const veil = new THREE.Mesh(new THREE.PlaneGeometry(40, 40),
  new THREE.MeshBasicMaterial({ color: '#100e0c', transparent: true, opacity: 0, depthWrite: false }));
veil.position.z = 0.02;
veil.visible = false;
scene.add(veil);

// ---------- textures ----------
function tex(cv, srgb = true) {
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = ANISO;
  return t;
}
// foil stamping is shiny, cloth is not: turn the foil mask into a roughness map
function roughFromFoil(foil) {
  const c = document.createElement('canvas'); c.width = foil.width; c.height = foil.height;
  const x = c.getContext('2d');
  x.fillStyle = '#d4d4d4'; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'difference'; x.drawImage(foil, 0, 0);
  return c;
}

// ---------- books ----------
const COVER_T = 0.016;
const SEG_X = 30, SEG_Y = 6;
const SHAPES = [{ H: 0.92, eps: 0.0135 }, { H: 0.86, eps: 0.012 }, { H: 0.96, eps: 0.015 }, { H: 0.9, eps: 0.0145 }, { H: 0.84, eps: 0.0125 }];
const white = new THREE.Color('#ffffff');

function clothMaterial(album, map, foil) {
  return new THREE.MeshPhysicalMaterial({
    map, roughness: 1, envMap: foil ? scene.environment : null, envMapIntensity: 1.6, roughnessMap: foil ? tex(roughFromFoil(foil), false) : null,
    metalness: foil ? 1 : 0, metalnessMap: foil ? tex(foil, false) : null,
    sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(album.cloth).lerp(white, 0.45),
  });
}

function makeBook(album, i) {
  const sides = buildSides(album);
  const n = sides.length / 2;
  const { H, eps } = SHAPES[i % SHAPES.length];
  const W = H * 0.74, c = COVER_T, T = 2 * c + n * eps;
  const Wp = W - 0.018, Hp = H - 0.03;

  const edge = new THREE.MeshPhysicalMaterial({ color: album.cloth, roughness: 0.9, sheen: 0.5, sheenColor: new THREE.Color(album.cloth).lerp(white, 0.4) });
  const cv = drawCover(album, 640, Math.round(640 * H / W));
  const coverMat = clothMaterial(album, tex(cv.map), cv.foil);
  const backMat = clothMaterial(album, tex(drawBack(album, 320, Math.round(320 * H / W)).map));
  const sp = drawSpine(album, 128, Math.min(1400, Math.round(128 * H / T)));
  const spineMat = clothMaterial(album, tex(sp.map), sp.foil);
  const endMat = new THREE.MeshStandardMaterial({ map: tex(drawEndpaper(album, 512, Math.round(512 * H / W), 0.018 / W)), roughness: 0.9 });

  const root = new THREE.Group();
  const book = new THREE.Group();
  root.add(book);

  const backCover = new THREE.Mesh(new THREE.BoxGeometry(W, H, c), [edge, edge, edge, edge, endMat, backMat]);
  backCover.position.set(W / 2, 0, c / 2);
  const frontPivot = new THREE.Group();
  const frontCover = new THREE.Mesh(new THREE.BoxGeometry(W, H, c), [edge, edge, edge, edge, coverMat, endMat]);
  frontCover.position.x = W / 2;
  frontPivot.add(frontCover);
  const spine = new THREE.Mesh(new THREE.BoxGeometry(c, H, T), [edge, spineMat, edge, edge, edge, edge]);
  spine.position.set(-c / 2, 0, T / 2);

  const paper = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.9 });
  const fore = new THREE.MeshStandardMaterial({ map: tex(drawPageEdge(256, 64, true)), roughness: 0.95 });
  const topEdge = new THREE.MeshStandardMaterial({ map: tex(drawPageEdge(256, 64)), roughness: 0.95 });
  const block = new THREE.Mesh(new THREE.BoxGeometry(Wp, Hp, T - 2 * c - 0.002), [fore, paper, topEdge, topEdge, paper, paper]);
  block.position.set(Wp / 2 + 0.001, 0, T / 2);

  for (const m of [backCover, frontCover, spine, block]) { m.castShadow = m.receiveShadow = true; }
  book.add(backCover, frontPivot, spine, block);

  const B = {
    album, sides, n, W, H, T, c, eps, Wp, Hp, root, book, frontPivot, spine, block,
    open: 0, hover: 0, leaves: null, current: 0, hotspots: [],
    shelfPos: new THREE.Vector3(), shelfQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
    disposables: [edge, coverMat, backMat, spineMat, endMat, paper, fore, topEdge],
  };
  root.traverse(o => { o.userData.B = B; });
  setOpen(B, 0);
  return B;
}

function setOpen(B, o) {
  B.open = o;
  const s = smooth(o);
  B.book.position.x = -B.W / 2 * (1 - s);              // keep the closed book centred, the open spread centred on the spine
  B.frontPivot.rotation.y = -Math.PI * o;
  B.frontPivot.position.z = lerp(B.T - B.c / 2, B.c / 2, s);
  B.spine.scale.z = lerp(1, B.c / B.T, s);
  B.spine.position.z = lerp(B.T / 2, B.c / 2, s);
  if (B.leaves) B.leaves.forEach((_, i) => deformLeaf(B, i));
}

const books = ALBUMS.map(makeBook);
{
  const gap = 0.006;
  const total = books.reduce((s, B) => s + B.T, 0) + gap * (books.length - 1);
  let x = -0.36;
  books.forEach(B => {
    B.shelfPos.set(x, SHELF_Y + B.H / 2 + 0.001, SPINE_Z - B.W / 2 - B.c);
    B.root.position.copy(B.shelfPos);
    B.root.quaternion.copy(B.shelfQuat);
    x += B.T + gap;
    scene.add(B.root);
  });
  books.minX = -0.36; books.maxX = -0.36 + total;
}

// ---------- pages ----------
function buildLeaves(B) {
  B.leaves = [];
  for (let i = 0; i < B.n; i++) {
    const geo = new THREE.PlaneGeometry(B.Wp, B.Hp, SEG_X, SEG_Y);
    geo.translate(B.Wp / 2, 0, 0);
    const front = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.8, side: THREE.FrontSide });
    const back = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.8, side: THREE.BackSide });
    const mf = new THREE.Mesh(geo, front), mb = new THREE.Mesh(geo, back);
    mf.castShadow = true; mf.receiveShadow = mb.receiveShadow = true;
    mf.userData = { B, leaf: i, side: i * 2 }; mb.userData = { B, leaf: i, side: i * 2 + 1 };
    B.book.add(mf, mb);
    B.leaves.push({ geo, base: geo.attributes.position.array.slice(), mf, mb, prog: 0, target: 0, anim: null, sign: 1 });
  }
  B.block.visible = false;
  B.current = 0;
  B.leaves.forEach((_, i) => deformLeaf(B, i));
}

function disposeLeaves(B) {
  if (!B.leaves) return;
  for (const L of B.leaves) {
    for (const m of [L.mf, L.mb]) { m.material.map?.dispose(); m.material.dispose(); B.book.remove(m); }
    L.geo.dispose();
  }
  B.leaves = null;
  B.block.visible = true;
  B.pending = null;
}

// The page as a strip bent along its width. Each column's angle is the turn angle plus a curl
// that peaks mid-turn (the edge you pull leads), and a little rise at the gutter like a real open book.
function deformLeaf(B, i) {
  const L = B.leaves[i], t = L.prog;
  const pos = L.geo.attributes.position.array, base = L.base;
  const zR = B.c + (B.n - 1 - i + 0.5) * B.eps, zL = B.c + (i + 0.5) * B.eps;
  const zh = lerp(zR, zL, smooth(t));
  const theta = t * Math.PI;
  const bend = L.sign * 0.95 * Math.sin(Math.PI * t);
  const lift = 0.32 * smooth(B.open);
  const cols = SEG_X + 1, dx = B.Wp / SEG_X;
  for (let r = 0; r <= SEG_Y; r++) {
    const yn = base[r * cols * 3 + 1] / (B.Hp / 2);
    let x = 0, z = zh;
    for (let k = 0; k < cols; k++) {
      const idx = (r * cols + k) * 3;
      if (k > 0) {
        const d = (k - 0.5) * dx, u = d / B.Wp;
        const a = clamp(theta + bend * u * (1 + 0.22 * yn) + lift * Math.exp(-d / 0.05) * (1 - 2 * t), 0, Math.PI);
        x += Math.cos(a) * dx; z += Math.sin(a) * dx;
      }
      pos[idx] = x; pos[idx + 1] = base[idx + 1]; pos[idx + 2] = z;
    }
  }
  L.geo.attributes.position.needsUpdate = true;
  L.geo.computeVertexNormals();
  L.geo.computeBoundingSphere();
}

// page art is drawn a few sides per frame so opening a book never stalls
function queuePageArt(B, px) {
  B.pending = B.sides.map((_, s) => s);
  B.pagePx = px;
  B.hotspots = [];
}
function drawPendingPages(budget = 2) {
  const B = active;
  if (!B || !B.pending || !B.leaves) return;
  while (budget-- > 0 && B.pending.length) {
    const s = B.pending.shift();
    const { canvas: cv, hotspots } = drawSide(B.album, B.sides, s, B.pagePx, images);
    B.hotspots[s] = hotspots;
    const t = tex(cv);
    const L = B.leaves[s >> 1];
    const mat = s % 2 ? L.mb.material : L.mf.material;
    if (s % 2) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; }   // the back of a sheet reads mirrored
    mat.map = t; mat.color.set('#ffffff'); mat.needsUpdate = true;
  }
}

// photos load per album, when it's opened, so the shelf itself stays light
const images = new Map();
function loadAlbum(B) {
  return Promise.all(sideSources(B.sides).map(src =>
    loadImage(src).then(im => images.set(src, im)).catch(err => console.warn(err.message))));
}

// ---------- camera framing ----------
let fitShelf = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
function frameShelf() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const narrow = aspect < 0.85;
  // on a phone, frame the books themselves; on wider screens, the whole shelf
  const cx = narrow ? (books.minX + books.maxX) / 2 : 0.04;
  const fitW = narrow ? (books.maxX - books.minX) + 0.5 : SHELF_W + 0.25;
  const short = innerHeight < 520;                      // phone on its side: leave room for the header
  const fitH = short ? 1.85 : 1.55;
  const D = Math.max(fitW / 2 / (tanH * aspect), fitH / 2 / tanH) + 0.2;
  const lookY = narrow ? 0.44 : short ? 0.52 : 0.4;
  fitShelf.look.set(cx, lookY, -0.3);
  fitShelf.pos.set(cx, lookY + D * 0.14, D);
  camera.position.copy(fitShelf.pos);
  camera.lookAt(fitShelf.look);
  camera.updateProjectionMatrix();
}

const READ_Z = 1.0;
const TILT = -0.3;
function readingPose(B) {
  const aspect = camera.aspect;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const dz = camera.position.distanceTo(new THREE.Vector3(camera.position.x, camera.position.y, READ_Z)) * 0.96;
  const visH = 2 * dz * tanH, visW = visH * aspect;
  const narrow = aspect < 0.85, short = innerHeight < 520;     // phone upright / phone on its side
  const fillW = narrow ? 0.96 : short ? 0.9 : 0.8, fillH = narrow ? 0.6 : short ? 0.7 : 0.66;
  const s = Math.min(visW * fillW / (2 * B.W + 0.02), visH * fillH / (B.H * Math.cos(TILT)));
  const pos = new THREE.Vector3(0, short ? -visH * 0.01 : visH * 0.01, -dz).applyMatrix4(camera.matrixWorld);
  const quat = camera.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT, 0, 0)));
  // how many screen pixels one page is wide, for sharp page art
  const pagePx = B.Wp * s / visW * innerWidth * renderer.getPixelRatio();
  return { pos, quat, scale: s, pagePx };
}

function placeLamp(pose) {
  lamp.position.copy(pose.pos).add(new THREE.Vector3(-0.9, 2.0, 1.2).multiplyScalar(pose.scale));
  lamp.target.position.copy(pose.pos);
  lamp.target.updateMatrixWorld();
  lamp.shadow.camera.near = 0.2 * pose.scale; lamp.shadow.camera.far = 6 * pose.scale;
}

// ---------- state ----------
let state = 'shelf';     // shelf | opening | reading | closing
let active = null;
let hovered = null;
let dim = 0;

const ui = {
  hint: $('#hint'), label: $('#label'), close: $('#close'), folio: $('#folio'), list: $('#book-list'),
};
function setHint(text) { ui.hint.querySelector('.act').textContent = text; }
const SHELF_HINT = coarse ? 'Tap a book to open it' : 'Click a book to open it';
const READ_HINT = coarse ? 'Swipe or tap a page to turn it' : 'Drag a page, tap it, or use the arrow keys';
setHint(SHELF_HINT);

// Safari paints the strips beside the notch, and tints its toolbar, with the page's own colour:
// keep that colour in step with the room so there's no pale band next to a dark scene
const ROOM_LIGHT = new THREE.Color('#d9d7d2'), ROOM_DARK = new THREE.Color('#33312e'), roomColor = new THREE.Color();
const themeMeta = document.querySelector('meta[name="theme-color"]');
function setPageColor(v) {
  const css = '#' + roomColor.copy(ROOM_LIGHT).lerp(ROOM_DARK, v).getHexString();
  document.documentElement.style.backgroundColor = css;
  document.body.style.backgroundColor = css;
  themeMeta?.setAttribute('content', css);
}
function setDim(v) {
  dim = v;
  setPageColor(v);
  veil.visible = v > 0.001;
  veil.material.opacity = v * 0.78;
  lamp.intensity = v * 1.6;
  key.intensity = lerp(1.9, 1.0, v);
  document.body.classList.toggle('reading', v > 0.5);
}

function updateFolio() {
  if (!active) return;
  const total = active.sides.length, c = active.current;
  const left = c * 2, right = c * 2 + 1;                  // page numbers on the open spread
  ui.folio.textContent = c === 0 ? `Page 1 of ${total}` : c === active.n ? `Page ${total} of ${total}` : `Pages ${left}–${right} of ${total}`;
}

async function openBook(B) {
  if (state !== 'shelf') return;
  state = 'opening';
  active = B; hovered = null;
  ui.label.classList.remove('on');
  history.replaceState(null, '', '#' + B.album.id);
  document.title = `${B.album.title} — eemahnee`;
  const photos = loadAlbum(B);

  const fromPos = B.root.position.clone();
  const out = B.shelfPos.clone().add(new THREE.Vector3(0, 0.05, B.W + B.c + 0.08));
  await tween(0.5, k => B.root.position.lerpVectors(fromPos, out, k), ease.out);

  let waiting = true;
  photos.then(() => { waiting = false; });
  setTimeout(() => { if (waiting) setHint('Loading photos…'); }, 150);
  await photos;
  waiting = false;
  const pose = readingPose(B);
  placeLamp(pose);
  buildLeaves(B);
  queuePageArt(B, clamp(Math.round(pose.pagePx / 64) * 64, 512, 1152));
  const q0 = B.root.quaternion.clone();
  const arc = new THREE.Vector3();
  await tween(1.0, k => {
    arc.lerpVectors(out, pose.pos, k); arc.y += Math.sin(Math.PI * k) * 0.25 * pose.scale;
    B.root.position.copy(arc);
    B.root.quaternion.slerpQuaternions(q0, pose.quat, k);
    B.root.scale.setScalar(lerp(1, pose.scale, k));
    setDim(k);
  });
  await tween(1.05, k => setOpen(B, k));
  state = 'reading';
  ui.close.hidden = false; ui.folio.hidden = false;
  setHint(READ_HINT);
  updateFolio();
  if (usingKeys) ui.close.focus({ preventScroll: true });
}

async function closeBook() {
  if (state !== 'reading' || !active) return;
  const B = active;
  state = 'closing';
  ui.close.hidden = true; ui.folio.hidden = true;
  drag = null;
  // close any turned pages, last first, then the cover
  const turned = B.leaves.map((L, i) => i).filter(i => B.leaves[i].target > 0).reverse();
  await Promise.all(turned.map((i, j) => turnLeaf(B, i, 0, 0.45, j * 0.05)));
  B.current = 0;
  await tween(0.8, k => setOpen(B, 1 - k));
  disposeLeaves(B);
  const from = B.root.position.clone(), q0 = B.root.quaternion.clone(), s0 = B.root.scale.x;
  const out = B.shelfPos.clone().add(new THREE.Vector3(0, 0.05, B.W + B.c + 0.08));
  await tween(0.9, k => {
    B.root.position.lerpVectors(from, out, k);
    B.root.quaternion.slerpQuaternions(q0, B.shelfQuat, k);
    B.root.scale.setScalar(lerp(s0, 1, k));
    setDim(1 - k);
  });
  await tween(0.45, k => B.root.position.lerpVectors(out, B.shelfPos, k), ease.inOut);
  B.hover = 0; active = null; state = 'shelf';
  history.replaceState(null, '', location.pathname);
  document.title = 'Bookshelf — eemahnee';
  setHint(SHELF_HINT);
  if (usingKeys) ui.list.querySelector(`[data-id="${B.album.id}"]`)?.focus({ preventScroll: true });
  else document.activeElement?.blur();
}

// ---------- turning ----------
function turnLeaf(B, i, to, dur = 0.85, delay = 0) {
  const L = B.leaves[i];
  L.target = to;
  return new Promise(res => {
    L.anim = { from: L.prog, to, t0: now + delay * MOTION, dur: dur * MOTION * Math.max(0.35, Math.abs(to - L.prog)), res };
    L.sign = to > L.prog ? 1 : -1;
  });
}
function stepLeaves() {
  const B = active;
  if (!B || !B.leaves) return;
  B.leaves.forEach((L, i) => {
    const A = L.anim;
    if (!A || now < A.t0) return;
    const k = clamp((now - A.t0) / A.dur, 0, 1);
    L.prog = lerp(A.from, A.to, ease.inOut(k));
    deformLeaf(B, i);
    if (k >= 1) { L.anim = null; A.res(); }
  });
}
function goTo(B, target) {
  target = clamp(target, 0, B.n);
  if (target === B.current) return;
  const fwd = target > B.current;
  const list = [];
  if (fwd) for (let i = B.current; i < target; i++) list.push(i);
  else for (let i = B.current - 1; i >= target; i--) list.push(i);
  const stagger = list.length > 1 ? 0.1 : 0;
  list.forEach((i, j) => turnLeaf(B, i, fwd ? 1 : 0, list.length > 1 ? 0.75 : 0.9, j * stagger));
  B.current = target;
  updateFolio();
}

// ---------- pointer ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(e, objects) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.intersectObjects(objects, true)[0];
}
function screenX(v) { return (v.clone().project(camera).x + 1) / 2 * innerWidth; }

let down = null, drag = null;

canvas.addEventListener('pointermove', e => {
  if (state === 'shelf' && e.pointerType === 'mouse') {
    const hit = pick(e, books.map(B => B.root));
    setHovered(hit ? hit.object.userData.B : null);
  }
  if (state === 'reading' && down && active) {
    const dx = e.clientX - down.x;
    if (!drag && Math.abs(dx) > 8) startDrag(dx);
    if (drag) {
      const p = clamp((drag.dir > 0 ? -dx : dx) / (drag.pageW * 1.5), 0, 1);
      const L = active.leaves[drag.leaf];
      L.prog = drag.dir > 0 ? p : 1 - p;
      L.sign = drag.dir;
      deformLeaf(active, drag.leaf);
      drag.samples.push([now, e.clientX]); if (drag.samples.length > 6) drag.samples.shift();
    }
  }
});

function setHovered(B) {
  if (B === hovered) return;
  hovered = B;
  canvas.style.cursor = B ? 'pointer' : '';
  if (B) { ui.label.textContent = B.album.title; ui.label.classList.add('on'); }
  else ui.label.classList.remove('on');
}

canvas.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY, t: now, e };
  if (state === 'reading') canvas.setPointerCapture(e.pointerId);
});

function startDrag(dx) {
  const B = active;
  const spineX = screenX(B.root.localToWorld(new THREE.Vector3(0, 0, 0)));
  const edgeX = screenX(B.root.localToWorld(new THREE.Vector3(B.Wp, 0, 0)));
  const pageW = Math.max(40, Math.abs(edgeX - spineX));
  const dir = dx < 0 ? 1 : -1;                        // swipe left turns forward
  const leaf = dir > 0 ? B.current : B.current - 1;
  if (leaf < 0 || leaf >= B.n || B.leaves[leaf].anim) return;
  drag = { leaf, dir, pageW, samples: [[now, down.x]] };
}

canvas.addEventListener('pointerup', e => {
  const d = down; down = null;
  if (!d) return;
  const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
  if (state === 'shelf') {
    if (moved > 10) return;
    const hit = pick(e, books.map(B => B.root));
    if (hit) openBook(hit.object.userData.B);
    return;
  }
  if (state !== 'reading' || !active) return;
  const B = active;
  if (drag) {
    const { leaf, dir, samples } = drag; drag = null;
    const L = B.leaves[leaf];
    const [t0, x0] = samples[0];
    const v = (e.clientX - x0) / Math.max(now - t0, 1 / 60) / innerWidth;   // screen widths per second
    const done = dir > 0 ? (L.prog > 0.35 || v < -0.6) : (L.prog < 0.65 || v > 0.6);
    if (done) { turnLeaf(B, leaf, dir > 0 ? 1 : 0, 0.6); B.current += dir; updateFolio(); }
    else turnLeaf(B, leaf, dir > 0 ? 0 : 1, 0.45);
    return;
  }
  if (moved > 10) return;
  // a tap: on the contents page it jumps to a chapter, anywhere else it turns the page on that side
  const hit = pick(e, B.leaves.flatMap(L => [L.mf, L.mb]));
  if (hit && hit.object.userData.side != null) {
    const side = hit.object.userData.side;
    const spots = B.hotspots[side] || [];
    if (spots.length && hit.uv) {
      const cy = 1 - hit.uv.y;
      const spot = spots.find(s => cy >= s.y0 && cy <= s.y1);
      if (spot) { goTo(B, Math.ceil(spot.goto / 2)); return; }
    }
  }
  const spineX = screenX(B.root.localToWorld(new THREE.Vector3(0, 0, 0)));
  goTo(B, B.current + (e.clientX >= spineX ? 1 : -1));
});
canvas.addEventListener('pointercancel', () => {
  down = null;
  if (drag && active) { const L = active.leaves[drag.leaf]; turnLeaf(active, drag.leaf, drag.dir > 0 ? 0 : 1, 0.4); }
  drag = null;
});
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && state === 'shelf') setHovered(null); });

ui.close.addEventListener('click', closeBook);
addEventListener('keydown', e => {
  if (state === 'reading' && active) {
    if (e.key === 'ArrowRight') goTo(active, active.current + 1);
    else if (e.key === 'ArrowLeft') goTo(active, active.current - 1);
    else if (e.key === 'Escape') closeBook();
  }
});

// keyboard and screen-reader access to the shelf
books.forEach(B => {
  const b = document.createElement('button');
  b.textContent = `Open ${B.album.title}`;
  b.dataset.id = B.album.id;
  b.addEventListener('focus', () => state === 'shelf' && usingKeys && setHovered(B));
  b.addEventListener('blur', () => state === 'shelf' && setHovered(null));
  b.addEventListener('click', () => openBook(B));
  ui.list.append(b);
});

// ---------- loop ----------
frameShelf();
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  frameShelf();
  if (active && (state === 'reading')) {
    const pose = readingPose(active);
    active.root.position.copy(pose.pos); active.root.quaternion.copy(pose.quat); active.root.scale.setScalar(pose.scale);
    placeLamp(pose);
  }
});

let last = performance.now() / 1000;
renderer.setAnimationLoop(() => {
  now = performance.now() / 1000;
  const dt = Math.min(now - last, 0.05); last = now;
  runTweens();
  stepLeaves();
  drawPendingPages();
  if (state === 'shelf') {
    books.forEach(B => {
      const target = B === hovered && !reduceMotion ? 1 : 0;
      B.hover += (target - B.hover) * Math.min(1, dt * 10);
      B.root.position.set(B.shelfPos.x, B.shelfPos.y + B.hover * 0.012, B.shelfPos.z + B.hover * 0.09);
    });
  }
  renderer.render(scene, camera);
  if (!document.body.classList.contains('ready')) document.body.classList.add('ready');   // first frame drawn: lift the loader
});


// open straight to a book from a shared link like bookshelf.html#street
const linked = books.find(B => '#' + B.album.id === location.hash);
if (linked) setTimeout(() => openBook(linked), 500);
