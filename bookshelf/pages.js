// Everything printed on paper or cloth: page spreads, covers, spines, endpapers.
// All drawn to 2D canvases and handed to three.js as textures.

export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const PAPER = '#f6f4ef';
export const INK = '#0a0a0a';

const imgCache = new Map();
export function loadImage(src) {
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise((res, rej) => {
      const im = new Image();
      im.decoding = 'async';
      if (/^https?:/.test(src)) im.crossOrigin = 'anonymous';   // Blob photos: keeps the page canvas usable as a texture
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Could not load ' + src));
      im.src = src;
    }));
  }
  return imgCache.get(src);
}
export function forgetImage(src) { imgCache.delete(src); }

const LAYOUTS = ['bleed', 'framed', 'small', 'split'];

// ---------- the sequence of pages in one album ----------
export function buildSides(album) {
  const sides = [{ type: 'title' }, { type: 'contents' }];
  album.chapters.forEach((ch, ci) => {
    sides.push({ type: 'opener', ci });
    ch.photos.forEach((p, pi) => {
      sides.push({ type: 'photo', ci, pi, photo: p, layout: LAYOUTS[(pi + ci * 2) % LAYOUTS.length] });
    });
  });
  sides.push({ type: 'colophon' });
  if (sides.length % 2) sides.splice(sides.length - 1, 0, { type: 'blank' });
  // the contents page needs to know where each chapter starts
  album._chapterStarts = album.chapters.map((_, ci) => sides.findIndex(s => s.type === 'opener' && s.ci === ci));
  return sides;
}


// ---------- helpers ----------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function font(ctx, weight, px, italic = false) { ctx.font = `${italic ? 'italic ' : ''}${weight} ${Math.round(px)}px ${FONT}`; }
function track(ctx, em, px) { if ('letterSpacing' in ctx) ctx.letterSpacing = `${(em * px).toFixed(2)}px`; }

function cover(ctx, img, x, y, w, h, fx = 0.5, fy = 0.5) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.width - sw) * fx, (img.height - sh) * fy, sw, sh, x, y, w, h);
}
// largest size (up to px) at which every line fits in maxW
function fitSize(ctx, lines, weight, px, em, maxW) {
  let size = px;
  lines.forEach((t, i) => {
    font(ctx, weight, px, i > 0); track(ctx, em, px);
    const w = ctx.measureText(t).width;
    if (w > maxW) size = Math.min(size, px * maxW / w);
  });
  return size;
}
function contain(img, w, h) { const s = Math.min(w / img.width, h / img.height); return [img.width * s, img.height * s]; }

let grainTile;
function grain() {
  if (grainTile) return grainTile;
  grainTile = canvas(128, 128);
  const g = grainTile.getContext('2d'), d = g.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) { const v = 120 + Math.random() * 135; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return grainTile;
}
function paperGrain(ctx, w, h, alpha) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = ctx.createPattern(grain(), 'repeat'); ctx.fillRect(0, 0, w, h); ctx.restore();
}

// spine side: 'left' for a right-hand page, 'right' for a left-hand page
function gutter(ctx, w, h, side) {
  const gw = w * 0.11;
  const g = side === 'left' ? ctx.createLinearGradient(0, 0, gw, 0) : ctx.createLinearGradient(w, 0, w - gw, 0);
  g.addColorStop(0, 'rgba(60,45,30,.28)'); g.addColorStop(0.35, 'rgba(60,45,30,.08)'); g.addColorStop(1, 'rgba(60,45,30,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

function folio(ctx, w, h, n, side, album) {
  const m = w * 0.085, px = w * 0.022;
  font(ctx, 400, px); track(ctx, 0.02, px); ctx.fillStyle = INK; ctx.textBaseline = 'alphabetic';
  if (side === 'left') { ctx.textAlign = 'right'; ctx.fillText(String(n), w - m, h - m * 0.7); ctx.textAlign = 'left'; font(ctx, 400, px, true); ctx.fillText(album.title, m, h - m * 0.7); }
  else { ctx.textAlign = 'left'; ctx.fillText(String(n), m, h - m * 0.7); }
  ctx.textAlign = 'left';
}

// ---------- one page side ----------
// index: position in the book (0 = first right-hand page). Returns { canvas, hotspots }.
export function drawSide(album, sides, index, w, images) {
  const h = Math.round(w * 1.3);
  const c = canvas(w, h), ctx = c.getContext('2d');
  const s = sides[index];
  const right = index % 2 === 0;           // right-hand page: spine on the canvas's left
  const spine = right ? 'left' : 'right';
  const m = w * 0.085;
  const L = right ? m * 1.25 : m, R = right ? m : m * 1.25;   // canvas left/right margins: a touch more at the gutter
  const hotspots = [];

  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = INK; ctx.textBaseline = 'alphabetic';

  if (s.type === 'title') {
    const words = album.title.split(' ');
    const big = fitSize(ctx, words, 900, w * 0.15, -0.055, w - L - R);
    let y = h * 0.62;
    words.forEach((wd, i) => { font(ctx, 900, big, i > 0); ctx.fillText(wd, L, y); y += big * 0.86; });
    const sm = w * 0.03;
    font(ctx, 400, sm, true); track(ctx, 0, sm);
    ctx.fillText('A photo album by eemahnee', L, y + sm * 0.9);
    font(ctx, 400, sm); ctx.fillText(album.year, L, h - m);
  }

  else if (s.type === 'contents') {
    const hd = w * 0.085;
    font(ctx, 900, hd); track(ctx, -0.04, hd);
    ctx.fillText('Contents', L, m + hd);
    // rows shrink to fit when there are many chapters
    const top = m + hd, bottom = h - m * 2.2, count = Math.max(1, album.chapters.length);
    const gap = Math.min(w * 0.046 * 2.6, (bottom - top) / (count + 0.6)), row = Math.min(w * 0.046, gap / 1.9);
    let y = top + gap * 1.1;
    album.chapters.forEach((ch, ci) => {
      const page = album._chapterStarts[ci] + 1;
      font(ctx, 400, row * 0.7); track(ctx, 0.02, row * 0.7);
      ctx.fillText(String(ci + 1), L, y);
      const titleSize = fitSize(ctx, [ch.title], 700, row, -0.02, w - L - R - w * 0.2);
      font(ctx, 700, titleSize); track(ctx, -0.02, titleSize);
      ctx.fillText(ch.title, L + w * 0.1, y);
      font(ctx, 400, row * 0.7); ctx.textAlign = 'right';
      ctx.fillText(String(page), w - R, y);
      ctx.textAlign = 'left';
      // thin leader between title and page number
      ctx.fillStyle = 'rgba(10,10,10,.18)';
      ctx.fillRect(L + w * 0.1, y + row * 0.45, w - L - R - w * 0.1, Math.max(1, w * 0.0015));
      ctx.fillStyle = INK;
      hotspots.push({ y0: (y - gap * 0.55) / h, y1: (y + gap * 0.4) / h, goto: album._chapterStarts[ci] });
      y += gap;
    });
    const sm = w * 0.026;
    font(ctx, 400, sm, true); track(ctx, 0, sm); ctx.fillStyle = 'rgba(10,10,10,.55)';
    ctx.fillText('Tap a chapter to jump to it.', L, h - m);
    ctx.fillStyle = INK;
  }

  else if (s.type === 'opener') {
    const ch = album.chapters[s.ci];
    const num = w * 0.36;
    font(ctx, 900, num); track(ctx, -0.06, num);
    ctx.fillText(String(s.ci + 1), L - num * 0.04, m + num * 0.78);
    const t = w * 0.085;
    font(ctx, 900, t, true); track(ctx, -0.045, t);
    ctx.fillText(ch.title, L, m + num * 0.78 + t * 1.5);
    // the chapter's last photo, so it doesn't repeat the photo on the facing page
    const pick = ch.photos[ch.photos.length - 1];
    const img = pick && images.get(pick.page);
    if (img) {
      const bw = w * 0.34, bh = bw * 1.25;
      cover(ctx, img, right ? w - R - bw : L, h - m - bh - w * 0.04, bw, bh);
    }
    folio(ctx, w, h, index + 1, right ? 'right' : 'left', album);
  }

  else if (s.type === 'photo') {
    const img = images.get(s.photo.page);
    const caption = s.photo.caption || '';
    const cap = w * 0.024;
    const capLine = (x, y) => {
      if (!caption) return;
      const size = fitSize(ctx, [caption], 400, cap, 0, w - L - R);
      font(ctx, 400, size, true); track(ctx, 0, size); ctx.fillStyle = INK; ctx.fillText(caption, x, y);
    };
    if (!img) { /* image failed to load: leave the paper blank */ }
    else if (s.layout === 'bleed') {
      cover(ctx, img, 0, 0, w, h, 0.5, 0.45);
    } else if (s.layout === 'framed') {
      const bw = w - L - R, bh = h - m * 2 - cap * 4;
      const [iw, ih] = contain(img, bw, bh);
      const x = L + (bw - iw) / 2, y = m + (bh - ih) / 2;
      ctx.drawImage(img, x, y, iw, ih);
      capLine(x, y + ih + cap * 1.9);
      folio(ctx, w, h, index + 1, right ? 'right' : 'left', album);
    } else if (s.layout === 'small') {
      const bw = w * 0.46;
      const [iw, ih] = contain(img, bw, h * 0.42);
      const x = right ? w - R - iw : L, y = h * 0.16;
      ctx.drawImage(img, x, y, iw, ih);
      capLine(x, y + ih + cap * 1.9);
      folio(ctx, w, h, index + 1, right ? 'right' : 'left', album);
    } else if (s.layout === 'split') {
      const gap = w * 0.02, x = L, bw = w - L - R;
      const bh = (h - m * 2 - cap * 4 - gap) / 2;
      cover(ctx, img, x, m, bw, bh, 0.5, 0.25);
      cover(ctx, img, x, m + bh + gap, bw, bh, 0.5, 0.8);
      capLine(x, m + bh * 2 + gap + cap * 1.9);
      folio(ctx, w, h, index + 1, right ? 'right' : 'left', album);
    }
  }

  else if (s.type === 'colophon') {
    const t = w * 0.06;
    font(ctx, 900, t); track(ctx, -0.04, t);
    ctx.fillText("We're All", L, h * 0.5);
    font(ctx, 900, t, true); ctx.fillText('We Got.', L, h * 0.5 + t * 0.9);
    const sm = w * 0.026;
    font(ctx, 400, sm); track(ctx, 0, sm);
    ctx.fillText(`${album.title}. Photographs by eemahnee, ${album.year}.`, L, h - m);
  }

  paperGrain(ctx, w, h, 0.06);
  gutter(ctx, w, h, spine);
  return { canvas: c, hotspots };
}

// ---------- cloth, covers, spines ----------
function hexToRgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

// one small woven tile per colour, repeated: far cheaper than weaving every pixel of every cover
const clothTiles = new Map();
function clothTile(hex) {
  if (clothTiles.has(hex)) return clothTiles.get(hex);
  const n = 96, t = canvas(n, n), tc = t.getContext('2d');
  const [r, g, b] = hexToRgb(hex);
  const d = tc.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const weave = ((x % 3 === 0) ? -9 : 0) + ((y % 3 === 0) ? -7 : 0) + (Math.random() - 0.5) * 16;
    d.data[i] = r + weave; d.data[i + 1] = g + weave; d.data[i + 2] = b + weave; d.data[i + 3] = 255;
  }
  tc.putImageData(d, 0, 0);
  clothTiles.set(hex, t);
  return t;
}
function cloth(ctx, w, h, hex) {
  ctx.fillStyle = ctx.createPattern(clothTile(hex), 'repeat');
  ctx.fillRect(0, 0, w, h);
}

// map: printed cloth; foil: white where foil is stamped (used as metalness map)
export function drawCover(album, w, h) {
  const map = canvas(w, h), foil = canvas(w, h);
  const a = map.getContext('2d'), f = foil.getContext('2d');
  cloth(a, w, h, album.cloth);
  f.fillStyle = '#000'; f.fillRect(0, 0, w, h);
  const m = w * 0.1;
  const stamp = (fn) => { a.fillStyle = album.foil; fn(a); f.fillStyle = '#fff'; fn(f); };
  const words = album.title.split(' ');
  const big = fitSize(a, words, 900, w * 0.17, -0.055, w - m * 2);
  stamp(ctx => {
    ctx.textBaseline = 'alphabetic';
    let y = h - m - (words.length - 1) * big * 0.86 - w * 0.08;
    words.forEach((wd, i) => { font(ctx, 900, big, i > 0); track(ctx, -0.055, big); ctx.fillText(wd, m, y); y += big * 0.86; });
    const sm = w * 0.045;
    font(ctx, 700, sm, true); track(ctx, -0.02, sm);
    ctx.fillText('eemahnee', m, m + sm);
  });
  return { map, foil };
}

export function drawBack(album, w, h) {
  const map = canvas(w, h); const a = map.getContext('2d');
  cloth(a, w, h, album.cloth);
  return { map };
}

export function drawSpine(album, w, h) {
  const map = canvas(w, h), foil = canvas(w, h);
  const a = map.getContext('2d'), f = foil.getContext('2d');
  cloth(a, w, h, album.cloth);
  f.fillStyle = '#000'; f.fillRect(0, 0, w, h);
  const title = album.spine || album.title;
  const stamp = (fn) => { a.fillStyle = album.foil; fn(a); f.fillStyle = '#fff'; fn(f); };
  stamp(ctx => {
    ctx.save();
    ctx.translate(w / 2, 0); ctx.rotate(Math.PI / 2);   // text runs top to bottom
    const px = fitSize(ctx, [title], 900, Math.min(w * 0.42, h * 0.075), -0.04, h * 0.6);
    font(ctx, 900, px); track(ctx, -0.04, px); ctx.textBaseline = 'middle';
    ctx.fillText(title, h * 0.09, 0);
    const sm = w * 0.24;
    font(ctx, 700, sm, true); track(ctx, -0.02, sm); ctx.textAlign = 'right';
    ctx.fillText('eemahnee', h * 0.94, 0);
    ctx.restore();
    ctx.fillRect(w * 0.12, h * 0.035, w * 0.76, Math.max(2, h * 0.004));   // foil rules top and bottom
    ctx.fillRect(w * 0.12, h * 0.961, w * 0.76, Math.max(2, h * 0.004));
  });
  return { map, foil };
}

// endpapers: a field of little e's in the book's colour
// turnIn: the strip of cloth wrapped round the board's edge, as a fraction of the cover's width
export function drawEndpaper(album, w, h, turnIn = 0.03) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = album.cloth; ctx.globalAlpha = 0.9;
  const px = w * 0.06;
  font(ctx, 900, px); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const step = px * 1.35;
  for (let y = step / 2, r = 0; y < h + step; y += step * 0.86, r++)
    for (let x = (r % 2 ? step / 2 : 0); x < w + step; x += step) ctx.fillText('e', x, y);
  ctx.globalAlpha = 1;
  paperGrain(ctx, w, h, 0.05);
  // cloth turn-in on every edge but the hinge (hinge is u = 0 on the inside of both boards)
  const b = Math.ceil(w * turnIn * 1.15);
  const fill = ctx.createPattern((() => { const t = canvas(64, 64); cloth(t.getContext('2d'), 64, 64, album.cloth); return t; })(), 'repeat');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, b); ctx.fillRect(0, h - b, w, b);
  ctx.fillRect(0, 0, b, h); ctx.fillRect(w - b, 0, b, h);
  return c;
}

// the closed book's page edges: fine lines, one per sheet. across = lines run along the texture's v axis
export function drawPageEdge(w, h, across = false) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = '#efebe2'; ctx.fillRect(0, 0, w, h);
  const n = across ? w : h;
  for (let i = 0; i < n; i += 2) {
    ctx.fillStyle = `rgba(90,75,55,${0.05 + Math.random() * 0.1})`;
    across ? ctx.fillRect(i, 0, 1, h) : ctx.fillRect(0, i, w, 1);
  }
  return c;
}
