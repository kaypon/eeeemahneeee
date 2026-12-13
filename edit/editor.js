// The site editor: books, photos, colours, text, publishing.
// Everything she changes saves as a draft automatically; Publish puts the draft on the site.
import { upload } from 'https://esm.sh/@vercel/blob@2.9.0/client?bundle';
import Sortable from 'https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/modular/sortable.esm.js';
import { DEFAULT_CONTENT } from '../shared/defaults.js';
import { richText } from '../shared/content.js';
import { drawCover } from '../bookshelf/pages.js';

const app = document.getElementById('app');

// ---------- a small DOM helper ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.includes('-') || !(k in el)) el.setAttribute(k, v === true ? '' : v);
    else el[k] = v;
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
  return el;
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).replace(/-/g, '').slice(0, 12);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// ---------- talking to the server ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...opts,
    headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) },
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (res.status === 401 && path !== '/api/login') {
    showSignIn('You were signed out. Sign in again and your changes will still be here.');
    throw new Error('signed out');
  }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

// ---------- state ----------
let doc = null;             // the draft being edited
let liveStamp = null;       // updatedAt of what's on the site now
let draftStamp = null;      // updatedAt of the last saved draft
let tab = 'shelf';
let bookId = null;
const undoStack = [];
const uploads = new Map();  // photo id -> { file, pct, failed, error }
let saveTimer = null, saving = false, dirty = false, saveFailed = false;

const PALETTE = [
  ['Oxblood', '#6b1d22'], ['Brick', '#9e3b2c'], ['Saffron', '#c56f27'], ['Ochre', '#b59c35'], ['Forest', '#2d5a3d'],
  ['Sage', '#7d8f6a'], ['Indigo', '#232c66'], ['Lake', '#3d6b86'], ['Plum', '#5b3a63'], ['Rose', '#c4848f'],
  ['Linen', '#e4dac8'], ['Charcoal', '#2a2927'],
];
const FOILS = [['Gold', '#d8b25c'], ['Silver', '#c9ccd1'], ['Black', '#1a1a1a'], ['White', '#f4f1ea']];

// fill in anything missing, so older or hand-made content never breaks the editor
function normalize(d) {
  const def = DEFAULT_CONTENT.site;
  d.site ||= {};
  d.site.home = { ...def.home, ...(d.site.home || {}) };
  d.site.about = { ...def.about, ...(d.site.about || {}) };
  if (!Array.isArray(d.site.about.bio)) d.site.about.bio = [];
  if (!Array.isArray(d.site.socials)) d.site.socials = structuredClone(def.socials);
  if (!Array.isArray(d.albums)) d.albums = [];
  for (const a of d.albums) {
    a.id ||= newId();
    a.chapters = Array.isArray(a.chapters) ? a.chapters : [];
    for (const c of a.chapters) {
      c.id ||= newId();
      c.photos = (Array.isArray(c.photos) ? c.photos : []).map(p => ({ caption: '', name: '', w: 0, h: 0, ...p, id: p.id || newId() }));
    }
  }
  return d;
}

const album = id => doc.albums.find(a => a.id === id);
const photoCount = a => a.chapters.reduce((n, c) => n + c.photos.length, 0);

// ---------- undo ----------
function pushUndo() {
  undoStack.push(JSON.stringify(doc));
  if (undoStack.length > 80) undoStack.shift();
}
function undo() {
  if (!undoStack.length) return toast('Nothing to undo.');
  doc = normalize(JSON.parse(undoStack.pop()));
  if (!album(bookId)) bookId = doc.albums[0]?.id || null;
  scheduleSave();
  render();
  toast('Undone.');
}
addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, textarea, [contenteditable="true"]');
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && doc) { e.preventDefault(); undo(); }
});

// a change to the content: remember the old version for Undo, save, redraw
function change(fn, { redraw = true } = {}) {
  pushUndo();
  fn();
  scheduleSave();
  if (redraw) render();
}
// typing in a field: one Undo step per visit to the field, not per letter
function typing(el, onInput) {
  let snap = false;
  el.addEventListener('focus', () => { snap = false; });
  el.addEventListener('input', () => {
    if (!snap) { pushUndo(); snap = true; }
    onInput(el.value);
    scheduleSave();
  });
  return el;
}

// ---------- saving and publishing ----------
// A copy in this browser: Preview reads it, and a reload never loses the last few seconds of work.
const LOCAL_KEY = 'eem-draft';
function keepLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ at: Date.now(), doc })); } catch {}
}
function scheduleSave() {
  dirty = true;
  keepLocal();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 1200);
  updateStatus();
}
async function saveNow() {
  if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); return; }
  saving = true; dirty = false; updateStatus();
  try {
    const r = await api('/api/draft', { method: 'PUT', body: JSON.stringify(doc) });
    draftStamp = r.updatedAt; saveFailed = false;
  } catch (err) {
    if (err.message === 'signed out') { saving = false; return; }
    saveFailed = true; dirty = true;
    clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 4000);
  } finally {
    saving = false; updateStatus();
  }
}
async function flushSave() {
  clearTimeout(saveTimer);
  while (saving) await new Promise(r => setTimeout(r, 120));
  if (dirty) await saveNow();
  if (saveFailed) throw new Error("Your changes couldn't be saved. Check your internet connection and try again.");
}
const uploading = () => [...uploads.values()].filter(u => !u.failed).length;
const unpublished = () => dirty || saving || (draftStamp && draftStamp !== liveStamp);

async function publish() {
  if (uploading()) return toast('Wait for your photos to finish uploading, then publish.');
  const btn = document.querySelector('.publish-bar .primary');
  try {
    if (btn) { btn.disabled = true; btn.textContent = 'Publishing…'; }
    clearTimeout(saveTimer);
    while (saving) await new Promise(r => setTimeout(r, 120));
    const r = await api('/api/publish', { method: 'POST', body: JSON.stringify(doc) });
    dirty = false; saveFailed = false;
    liveStamp = draftStamp = r.updatedAt;
    toast('Published. Your site shows the changes within a minute.');
  } catch (err) {
    if (err.message !== 'signed out') toast(err.message);
  } finally {
    updateStatus();
  }
}

async function preview() {
  const page = tab === 'home' ? 'index.html' : tab === 'about' || tab === 'links' ? 'about.html' : 'bookshelf.html';
  const w = window.open('about:blank', '_blank');
  try { await flushSave(); } catch (err) { toast(err.message); }
  const url = `/${page}?preview${tab === 'shelf' && bookId ? '#' + bookId : ''}`;
  if (w) w.location = url; else location.href = url;
}

addEventListener('beforeunload', e => {
  if (uploading() || dirty || saving) { e.preventDefault(); e.returnValue = ''; }
});

// ---------- toast and dialogs ----------
const toastEl = document.getElementById('toast');
let toastTimer;
function toast(text, { undoable = false, stay = false } = {}) {
  toastEl.querySelector('.text').textContent = text;
  const b = toastEl.querySelector('button');
  b.hidden = !undoable;
  b.onclick = () => { toastEl.classList.remove('on'); undo(); };
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => toastEl.classList.remove('on'), undoable ? 7000 : 3800);
}

function dialog(build, { className = '' } = {}) {
  const d = h('dialog', { class: className });
  const close = () => { d.close(); d.remove(); };
  d.append(build(close));
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => { if (e.target === d) close(); });
  document.body.append(d);
  d.showModal();
  return d;
}
function confirmDialog({ title, text, ok = 'OK', danger = false }) {
  return new Promise(resolve => {
    let answered = false;
    const d = dialog(close => h('div', { class: 'inner' },
      h('h2', {}, title),
      text && h('p', {}, text),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => { answered = true; close(); resolve(false); } }, 'Cancel'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => { answered = true; close(); resolve(true); } }, ok)),
    ));
    d.addEventListener('close', () => { if (!answered) resolve(false); });
  });
}
function askLink(current = '') {
  return new Promise(resolve => {
    let done = false;
    const d = dialog(close => {
      const input = h('input', { class: 'input', type: 'url', placeholder: 'https://', value: current, autocomplete: 'off' });
      const submit = e => {
        e?.preventDefault();
        let v = input.value.trim();
        if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
        done = true; close(); resolve(v || null);
      };
      setTimeout(() => input.focus(), 30);
      return h('form', { class: 'inner', onsubmit: submit },
        h('h2', {}, 'Add a link'),
        h('p', {}, 'Paste the web address the words should go to.'),
        input,
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn', onclick: () => { done = true; close(); resolve(null); } }, 'Cancel'),
          h('button', { type: 'submit', class: 'btn primary' }, 'Add link')));
    });
    d.addEventListener('close', () => { if (!done) resolve(null); });
  });
}

// ---------- text with italics and links ----------
// What she sees: real italics and links. What gets saved: *italic* and [words](https://…).
function serialize(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.textContent.replace(/\s*\n\s*/g, ' ');
    else if (n.nodeType !== 1) continue;
    else if (n.tagName === 'BR') out += ' ';
    else if (n.tagName === 'A') { const t = n.textContent.trim(); if (t) out += `[${t}](${n.getAttribute('href')})`; }
    else if (n.tagName === 'EM' || n.tagName === 'I') { const t = n.textContent; if (t.trim()) out += `*${t}*`; else out += t; }
    else out += serialize(n);
  }
  return out.replace(/\*\*/g, '').replace(/\s{2,}/g, ' ');
}
function richField({ value, onChange, placeholder = '', short = false, label }) {
  const ed = h('div', {
    class: `rich${short ? ' short' : ''}`, contentEditable: 'true', role: 'textbox', 'aria-label': label,
    'aria-multiline': short ? 'false' : 'true', 'data-placeholder': placeholder, spellcheck: true,
  });
  richText(ed, value || '');
  let snap = false;
  const commit = () => { if (!snap) { pushUndo(); snap = true; } onChange(serialize(ed).trim()); scheduleSave(); };
  ed.addEventListener('focus', () => { snap = false; });
  ed.addEventListener('input', commit);
  ed.addEventListener('paste', e => {
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' '));
  });
  ed.addEventListener('keydown', e => {
    if (e.key === 'Enter') e.preventDefault();
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && (k === 'b' || k === 'u')) e.preventDefault();
    if ((e.metaKey || e.ctrlKey) && k === 'i') { e.preventDefault(); italic(); }
  });
  const italic = () => { ed.focus(); document.execCommand('italic'); commit(); };
  const link = async () => {
    const sel = getSelection();
    const range = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    const existing = range && sel.anchorNode.parentElement?.closest('a');
    const url = await askLink(existing?.getAttribute('href') || '');
    if (!url) return;
    ed.focus();
    if (range) { sel.removeAllRanges(); sel.addRange(range); }
    if (existing) existing.setAttribute('href', url);
    else if (!range || range.collapsed) {
      const a = h('a', { href: url }, url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''));
      (range || (() => { const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); return r; })()).insertNode(a);
    } else document.execCommand('createLink', false, url);
    commit();
  };
  const unlink = () => { ed.focus(); document.execCommand('unlink'); commit(); };
  return h('div', { class: 'rich-wrap' },
    h('div', { class: 'rich-tools' },
      h('button', { type: 'button', class: 'i', onmousedown: e => e.preventDefault(), onclick: italic, title: 'Make the selected words italic' }, 'Italic'),
      h('button', { type: 'button', onmousedown: e => e.preventDefault(), onclick: link, title: 'Turn the selected words into a link' }, 'Link'),
      h('button', { type: 'button', onmousedown: e => e.preventDefault(), onclick: unlink, title: 'Remove a link' }, 'Remove link')),
    ed);
}

// ---------- sign in ----------
function showSignIn(message = '') {
  app.replaceChildren();
  document.querySelector('.publish-bar')?.remove();
  const input = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', required: true, 'aria-label': 'Password', placeholder: 'Password' });
  const err = h('p', { class: 'error', role: 'alert' }, message);
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
  app.append(h('section', { class: 'signin' },
    h('h1', {}, 'Edit your', h('em', {}, 'site.')),
    h('form', {
      onsubmit: async e => {
        e.preventDefault();
        btn.disabled = true; btn.textContent = 'Signing in…'; err.textContent = '';
        try {
          await api('/api/login', { method: 'POST', body: JSON.stringify({ password: input.value }) });
          doc ? render(true) : start();
        } catch (e2) { err.textContent = e2.message; btn.disabled = false; btn.textContent = 'Sign in'; input.select(); }
      },
    }, h('p', {}, 'Sign in with the password Kevin gave you.'), input, btn, err)));
  setTimeout(() => input.focus(), 50);
}
function showNotReady() {
  app.replaceChildren(h('section', { class: 'signin' },
    h('h1', {}, 'Almost', h('em', {}, 'ready.')),
    h('p', {}, "The editor isn't switched on yet. Kevin needs to add its password in Vercel, then this page will ask you to sign in.")));
}

// ---------- the page frame ----------
const TABS = [['shelf', 'Bookshelf'], ['home', 'Home page'], ['about', 'About page'], ['links', 'Links'], ['versions', 'Earlier versions']];

function render(full = false) {
  if (full || !app.querySelector('.top')) {
    app.replaceChildren(
      h('header', { class: 'top' },
        h('div', { class: 'row' },
          h('a', { class: 'logo', href: '/', target: '_blank' }, 'ee', h('b', {}, 'mahn'), 'ee', h('small', {}, 'editor')),
          h('div', { class: 'links' },
            h('span', { class: 'save-state', 'aria-live': 'polite' }),
            h('a', { class: 'btn quiet', href: '/', target: '_blank' }, 'View your site'),
            h('button', { class: 'btn quiet', onclick: signOut }, 'Sign out'))),
        h('nav', { class: 'tabs', role: 'tablist' },
          TABS.map(([key, label]) => h('button', {
            role: 'tab', 'aria-selected': String(tab === key), onclick: () => { tab = key; render(); scrollTo({ top: 0 }); },
          }, label)))),
      h('main', { id: 'main' }));
    if (!document.querySelector('.publish-bar')) {
      document.body.append(h('div', { class: 'publish-bar' },
        h('p', { class: 'msg' }),
        h('button', { class: 'btn preview', onclick: preview }, 'Preview'),
        h('button', { class: 'btn primary', onclick: publish }, 'Publish')));
    }
  }
  app.querySelectorAll('.tabs button').forEach((b, i) => b.setAttribute('aria-selected', String(TABS[i][0] === tab)));
  const main = app.querySelector('#main');
  main.replaceChildren(...({ shelf: shelfView, home: homeView, about: aboutView, links: linksView, versions: versionsView }[tab])());
  updateStatus();
}

function updateStatus() {
  const s = app.querySelector('.save-state');
  if (s) {
    s.classList.toggle('bad', saveFailed);
    s.textContent = saveFailed ? "Couldn't save. Trying again…" : saving || dirty ? 'Saving…' : draftStamp ? 'All changes saved' : '';
  }
  const bar = document.querySelector('.publish-bar');
  if (!bar) return;
  const n = uploading();
  const msg = bar.querySelector('.msg'), pub = bar.querySelector('.primary');
  msg.replaceChildren();
  if (n) msg.append(`Uploading ${plural(n, 'photo')}… `, h('em', {}, 'Keep this page open.'));
  else if (unpublished()) msg.append("You have changes that aren't on your site yet.");
  else msg.append('Your site is up to date.');
  pub.disabled = Boolean(n) || !unpublished();
  if (!pub.disabled || pub.textContent === 'Publishing…') pub.textContent = 'Publish';
}

async function signOut() {
  try { await flushSave(); } catch {}
  await fetch('/api/logout', { method: 'POST' });
  doc = null;
  try { localStorage.removeItem(LOCAL_KEY); } catch {}
  showSignIn('You signed out.');
}

// ---------- Bookshelf ----------
function shelfView() {
  if (!album(bookId)) bookId = doc.albums[0]?.id || null;
  const spines = h('div', { class: 'spines', 'aria-label': 'Your books' },
    doc.albums.map(a => h('button', {
      class: 'spine', 'data-id': a.id, 'aria-current': String(a.id === bookId),
      style: { background: a.cloth, color: a.foil, height: `${200 + (a.title.length % 4) * 8}px` },
      onclick: () => { bookId = a.id; render(); },
      title: `Edit ${a.title}`,
    }, h('span', { class: 't' }, a.title || 'Untitled'), h('span', { class: 'm' }, 'eemahnee'))),
    h('button', { class: 'spine add', onclick: addBook }, h('span', { class: 't' }, '+ New book')));
  Sortable.create(spines, {
    animation: 180, filter: '.add', draggable: '.spine:not(.add)', delay: 180, delayOnTouchOnly: true,
    onEnd: () => {
      const order = [...spines.querySelectorAll('.spine[data-id]')].map(el => el.dataset.id);
      change(() => { doc.albums.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); });
    },
  });
  const a = album(bookId);
  return [
    h('h1', { class: 'section-title' }, 'Bookshelf'),
    h('p', { class: 'lede' }, 'Tap a book to edit it. Drag the books to change their order on the shelf.'),
    spines,
    h('p', { class: 'shelf-note' }, doc.albums.length ? `${plural(doc.albums.length, 'book')} on your shelf.` : 'Your shelf is empty. Add your first book.'),
    a ? bookView(a) : null,
  ];
}

function addBook() {
  const used = new Set(doc.albums.map(a => a.cloth));
  const [, cloth] = PALETTE.find(([, c]) => !used.has(c)) || PALETTE[0];
  const a = {
    id: newId(), title: 'New book', year: String(new Date().getFullYear()), cloth, foil: FOILS[0][1],
    chapters: [{ id: newId(), title: 'Chapter one', photos: [] }],
  };
  change(() => { doc.albums.push(a); bookId = a.id; });
  setTimeout(() => { const t = document.querySelector('.book .input.big'); t?.focus(); t?.select(); }, 60);
  toast('New book added. Give it a title, then add photos.');
}

function coverCanvas(a) {
  const c = drawCover(a, 300, Math.round(300 / 0.74)).map;
  c.setAttribute('aria-label', `Cover of ${a.title}`);
  return c;
}

function bookView(a) {
  const preview = h('div', { class: 'cover-preview' }, coverCanvas(a), h('p', {}, 'This is the cover. The shelf shows the spine.'));
  let coverTimer;
  const refreshLook = () => {
    clearTimeout(coverTimer);
    coverTimer = setTimeout(() => {
      preview.querySelector('canvas').replaceWith(coverCanvas(a));
      const sp = document.querySelector(`.spine[data-id="${a.id}"]`);
      if (sp) { sp.style.background = a.cloth; sp.style.color = a.foil; sp.querySelector('.t').textContent = a.title || 'Untitled'; }
    }, 90);
  };

  const title = typing(h('input', { class: 'input big', value: a.title, 'aria-label': 'Book title', maxLength: 60 }), v => { a.title = v; refreshLook(); });
  const year = typing(h('input', { class: 'input year', value: a.year, inputMode: 'numeric', maxLength: 12 }), v => { a.year = v; });

  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Cover colour' },
    PALETTE.map(([name, c]) => h('button', {
      class: 'swatch', style: { background: c }, title: name, 'aria-label': name, 'aria-pressed': String(a.cloth === c),
      onclick: () => change(() => { a.cloth = c; }),
    })),
    h('label', { class: 'swatch custom', title: 'Pick any colour', 'aria-pressed': String(!PALETTE.some(([, c]) => c === a.cloth)) },
      h('input', {
        type: 'color', value: a.cloth, 'aria-label': 'Pick any colour',
        onfocus: () => pushUndo(),
        oninput: e => { a.cloth = e.target.value; refreshLook(); scheduleSave(); },
        onchange: () => render(),
      })));
  const foils = h('div', { class: 'foils', role: 'group', 'aria-label': 'Lettering' },
    FOILS.map(([name, c]) => h('button', {
      class: 'foil', 'aria-pressed': String(a.foil === c), onclick: () => change(() => { a.foil = c; }),
    }, h('i', { style: { background: c } }), name)));

  let n = 0;
  const chapters = h('div', { class: 'chapters' }, a.chapters.map((c, ci) => chapterView(a, c, ci, () => ++n)));

  return h('section', { class: 'book', 'aria-label': `Editing ${a.title}` },
    preview,
    h('div', {},
      h('label', { class: 'field' }, h('span', {}, 'Title'), title),
      h('label', { class: 'field' }, h('span', {}, 'Year'), year),
      h('div', { class: 'field' }, h('span', {}, 'Cover colour'), swatches),
      h('div', { class: 'field' }, h('span', {}, 'Lettering'), h('small', {}, 'The colour of the title on the cover and spine.'), foils),
      h('div', { class: 'field' }, h('span', {}, 'Chapters and photos'),
        h('small', {}, 'Each chapter starts with its own page in the book. Drag photos to change their order, or to move them to another chapter. Tap a photo for its caption and more.')),
      chapters,
      h('button', { class: 'btn', style: { marginTop: '1.6rem' }, onclick: () => addChapter(a) }, '+ Add a chapter'),
      h('div', { class: 'book-foot' },
        h('button', { class: 'btn', onclick: () => downloadBook(a), disabled: !photoCount(a) }, 'Download this book’s photos'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn danger', onclick: () => deleteBook(a) }, 'Delete this book'))));
}

function addChapter(a) {
  const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  change(() => { a.chapters.push({ id: newId(), title: `Chapter ${words[a.chapters.length] || a.chapters.length + 1}`, photos: [] }); });
  setTimeout(() => { const inputs = document.querySelectorAll('.chapter-head .input'); const t = inputs[inputs.length - 1]; t?.focus(); t?.select(); }, 60);
}

async function deleteBook(a) {
  const n = photoCount(a);
  const ok = await confirmDialog({
    title: `Delete “${a.title}”?`,
    text: `The book${n ? ` and its ${plural(n, 'photo')}` : ''} come off your shelf. You can undo this straight after.`,
    ok: 'Delete book', danger: true,
  });
  if (!ok) return;
  change(() => { doc.albums = doc.albums.filter(x => x !== a); bookId = doc.albums[0]?.id || null; });
  toast(`“${a.title}” deleted.`, { undoable: true });
}

function chapterView(a, c, ci, nextNumber) {
  const fileInput = h('input', {
    type: 'file', accept: 'image/*,.heic,.heif', multiple: true, hidden: true,
    onchange: e => { addFiles(a, c, e.target.files); e.target.value = ''; },
  });
  const grid = h('div', { class: 'grid', 'data-chapter': c.id },
    c.photos.map(p => tile(a, c, p, nextNumber())),
    h('button', { class: 'add-photos', onclick: () => fileInput.click() }, h('b', {}, '+'), h('span', {}, 'Add photos')),
    fileInput);
  // dropping files from the computer onto a chapter
  grid.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); grid.classList.add('drop'); } });
  grid.addEventListener('dragleave', () => grid.classList.remove('drop'));
  grid.addEventListener('drop', e => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault(); grid.classList.remove('drop');
    addFiles(a, c, e.dataTransfer.files);
  });
  Sortable.create(grid, {
    group: `photos-${a.id}`, animation: 180, draggable: '.tile', filter: '.add-photos', delay: 180, delayOnTouchOnly: true,
    onEnd: () => {
      // rebuild every chapter's photo order from what's on screen
      const byId = new Map(a.chapters.flatMap(ch => ch.photos.map(p => [p.id, p])));
      change(() => {
        for (const ch of a.chapters) {
          const g = document.querySelector(`.grid[data-chapter="${ch.id}"]`);
          ch.photos = [...g.querySelectorAll('.tile')].map(t => byId.get(t.dataset.id)).filter(Boolean);
        }
      });
    },
  });
  const title = typing(h('input', { class: 'input', value: c.title, 'aria-label': `Chapter ${ci + 1} title`, maxLength: 80 }), v => { c.title = v; });
  return h('section', { class: 'chapter' },
    h('div', { class: 'chapter-head' },
      h('span', { class: 'num' }, String(ci + 1)),
      title,
      h('div', { class: 'tools' },
        h('button', { class: 'icon-btn', title: 'Move chapter up', 'aria-label': 'Move chapter up', disabled: ci === 0,
          onclick: () => change(() => { a.chapters.splice(ci - 1, 0, a.chapters.splice(ci, 1)[0]); }) }, '↑'),
        h('button', { class: 'icon-btn', title: 'Move chapter down', 'aria-label': 'Move chapter down', disabled: ci === a.chapters.length - 1,
          onclick: () => change(() => { a.chapters.splice(ci + 1, 0, a.chapters.splice(ci, 1)[0]); }) }, '↓'),
        h('button', { class: 'icon-btn', onclick: () => deleteChapter(a, c) }, 'Delete'))),
    grid,
    c.photos.length ? null : h('p', { class: 'empty-chapter' }, 'No photos in this chapter yet.'));
}

async function deleteChapter(a, c) {
  if (c.photos.length) {
    const ok = await confirmDialog({
      title: `Delete “${c.title}”?`,
      text: `Its ${plural(c.photos.length, 'photo')} come out of the book too. You can undo this straight after.`,
      ok: 'Delete chapter', danger: true,
    });
    if (!ok) return;
  }
  change(() => { a.chapters = a.chapters.filter(x => x !== c); });
  toast(`“${c.title}” deleted.`, { undoable: true });
}

function tile(a, c, p, number) {
  const u = uploads.get(p.id);
  const src = p.thumb || u?.preview;
  return h('button', {
    class: `tile${u?.failed ? ' failed' : ''}`, 'data-id': p.id, title: p.caption || p.name || `Photo ${number}`,
    onclick: () => (u?.failed ? retryUpload(a, c, p) : u ? null : openPhoto(a, c, p)),
  },
  src ? h('img', { src, alt: p.caption || `Photo ${number}`, loading: 'lazy', decoding: 'async' }) : null,
  h('span', { class: 'n' }, String(number)),
  p.caption && !u ? h('span', { class: 'cap' }, p.caption) : null,
  u ? h('span', { class: 'progress' },
    u.failed ? `${u.error} Tap to try again.` : `${Math.round(u.pct)}%`,
    u.failed ? null : h('i', { style: { width: `${u.pct}%` } })) : null);
}
function refreshTile(a, c, p) {
  const old = document.querySelector(`.tile[data-id="${p.id}"]`);
  if (!old) return;
  const num = old.querySelector('.n')?.textContent;
  old.replaceWith(tile(a, c, p, num));
}

function openPhoto(a, c, p) {
  const all = a.chapters.flatMap(ch => ch.photos);
  const idx = c.photos.indexOf(p);
  dialog(close => {
    const caption = typing(h('input', { class: 'input', value: p.caption, placeholder: 'For example: Miami, summer 2019', maxLength: 200 }), v => {
      p.caption = v;
      const cap = document.querySelector(`.tile[data-id="${p.id}"] .cap`);
      if (cap) cap.textContent = v;
    });
    const move = h('select', {
      class: 'input', 'aria-label': 'Chapter',
      onchange: e => {
        const to = a.chapters.find(ch => ch.id === e.target.value);
        change(() => { c.photos.splice(c.photos.indexOf(p), 1); to.photos.push(p); });
        close();
        toast(`Moved to “${to.title}”.`, { undoable: true });
      },
    }, a.chapters.map(ch => h('option', { value: ch.id, selected: ch === c }, ch.title)));
    const shift = d => { change(() => { const i = c.photos.indexOf(p); c.photos.splice(i, 1); c.photos.splice(i + d, 0, p); }); close(); openPhoto(a, c, p); };
    return h('div', { class: 'inner' },
      h('div', { class: 'big' }, h('img', { src: p.page || p.thumb, alt: p.caption || 'Photo' })),
      h('div', { class: 'meta' },
        h('h2', {}, `Photo ${all.indexOf(p) + 1} of ${all.length}`),
        p.name ? h('small', {}, p.name, p.w ? ` · ${p.w} × ${p.h}` : '') : null,
        h('label', { class: 'field' }, h('span', {}, 'Caption'), h('small', {}, 'Shown under the photo in the book. Leave it empty for none.'), caption),
        h('label', { class: 'field' }, h('span', {}, 'Chapter'), move),
        h('div', { class: 'field' }, h('span', {}, 'Position'),
          h('div', { style: { display: 'flex', gap: '.5rem', flexWrap: 'wrap' } },
            h('button', { class: 'btn small', disabled: idx === 0, onclick: () => shift(-1) }, '← Earlier'),
            h('button', { class: 'btn small', disabled: idx === c.photos.length - 1, onclick: () => shift(1) }, 'Later →'))),
        h('div', { class: 'actions', style: { justifyContent: 'flex-start' } },
          p.original ? h('a', { class: 'btn', href: downloadUrl(p.original), download: p.name || '' }, 'Download original') : null,
          h('button', {
            class: 'btn danger', onclick: () => {
              change(() => { c.photos.splice(c.photos.indexOf(p), 1); });
              close();
              toast('Photo removed from the book.', { undoable: true });
            },
          }, 'Remove from book')),
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: close }, 'Done'))));
  }, { className: 'photo' });
}
const downloadUrl = url => (/^https:/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}download=1` : url);

// ---------- adding photos ----------
const isPhoto = f => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name);
function addFiles(a, c, fileList) {
  const files = [...fileList].filter(isPhoto);
  if (!files.length) return toast("Those files aren't photos.");
  pushUndo();
  for (const file of files) {
    const p = { id: newId(), page: '', thumb: '', original: '', w: 0, h: 0, name: file.name.slice(0, 160), caption: '' };
    c.photos.push(p);
    uploads.set(p.id, { file, pct: 0, failed: false, preview: URL.createObjectURL(file) });
    queue.push([a, c, p]);
  }
  render();
  toast(`Adding ${plural(files.length, 'photo')}…`);
  pump();
}
const queue = [];
let running = 0;
function pump() {
  while (running < 2 && queue.length) {
    const job = queue.shift();
    running++;
    sendPhoto(...job).finally(() => { running--; pump(); });
  }
  updateStatus();
}
function retryUpload(a, c, p) {
  const u = uploads.get(p.id);
  if (!u) return;
  u.failed = false; u.error = '';
  refreshTile(a, c, p);
  queue.push([a, c, p]);
  pump();
}

async function shrink(bitmap, max, quality) {
  const s = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * s), hgt = Math.round(bitmap.height * s);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, hgt);
  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('Could not shrink the photo.'))), 'image/jpeg', quality));
}

async function sendPhoto(a, c, p) {
  const u = uploads.get(p.id);
  if (!u) return;
  const setPct = pct => {
    u.pct = Math.max(u.pct, Math.min(99, pct));
    const t = document.querySelector(`.tile[data-id="${p.id}"]`);
    if (t) { t.querySelector('.progress')?.firstChild && (t.querySelector('.progress').firstChild.textContent = `${Math.round(u.pct)}%`); const bar = t.querySelector('.progress i'); if (bar) bar.style.width = `${u.pct}%`; }
  };
  const opts = extra => ({ access: 'public', handleUploadUrl: '/api/upload', ...extra });
  const base = `photos/${p.id}`;
  try {
    if (!p.thumb || !p.page) {
      let bitmap;
      try { bitmap = await createImageBitmap(u.file, { imageOrientation: 'from-image' }); }
      catch { throw new Error("This photo couldn't be read here. Save it as a JPEG and add it again."); }
      p.w = bitmap.width; p.h = bitmap.height;
      const [thumbBlob, pageBlob] = [await shrink(bitmap, 480, 0.8), await shrink(bitmap, 1800, 0.86)];
      bitmap.close?.();
      setPct(3);
      if (!p.thumb) p.thumb = (await upload(`${base}/thumb.jpg`, thumbBlob, opts({ contentType: 'image/jpeg' }))).url;
      setPct(8);
      if (!p.page) p.page = (await upload(`${base}/page.jpg`, pageBlob, opts({ contentType: 'image/jpeg', onUploadProgress: e => setPct(8 + e.percentage * 0.17) }))).url;
    }
    setPct(25);
    if (!p.original) {
      const ext = ((u.file.name.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || 'jpg').toLowerCase();
      p.original = (await upload(`${base}/original.${ext}`, u.file, opts({
        contentType: u.file.type || undefined, multipart: u.file.size > 8 * 1024 * 1024,
        onUploadProgress: e => setPct(25 + e.percentage * 0.75),
      }))).url;
    }
    URL.revokeObjectURL(u.preview);
    uploads.delete(p.id);
    scheduleSave();
    refreshTile(a, c, p);
  } catch (err) {
    u.failed = true;
    u.error = /couldn't be read/.test(err.message) ? err.message : "Didn't upload.";
    if (err.message === 'signed out') u.error = 'Sign in again, then';
    refreshTile(a, c, p);
  }
  updateStatus();
}

// ---------- downloading a book's originals ----------
async function downloadBook(a) {
  const photos = a.chapters.flatMap(c => c.photos).filter(p => p.original);
  if (!photos.length) return;
  const names = new Set();
  const nameFor = (p, i) => {
    let base = `${String(i + 1).padStart(3, '0')} ${(p.name || 'photo').replace(/[\\/:*?"<>|]+/g, '-')}`;
    if (!/\.[a-z0-9]{2,5}$/i.test(base)) base += '.jpg';
    while (names.has(base)) base = base.replace(/(\.[^.]+)$/, '-1$1');
    names.add(base);
    return base;
  };
  if ('showDirectoryPicker' in window) {
    let dir;
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch { return; }
    try {
      for (const [i, p] of photos.entries()) {
        toast(`Downloading ${i + 1} of ${photos.length}…`, { stay: true });
        const blob = await (await fetch(p.original)).blob();
        const fh = await dir.getFileHandle(nameFor(p, i), { create: true });
        const w = await fh.createWritable(); await w.write(blob); await w.close();
      }
      toast(`Downloaded ${plural(photos.length, 'photo')}.`);
    } catch { toast('The download stopped. Try again.'); }
    return;
  }
  dialog(close => h('div', { class: 'inner' },
    h('h2', {}, `${a.title}: original photos`),
    h('p', {}, 'Tap each one to save it. On a computer with Chrome or Edge, this button saves them all into a folder in one go.'),
    h('ol', { style: { maxHeight: '50vh', overflow: 'auto', paddingLeft: '1.4em', display: 'grid', gap: '.3rem' } },
      photos.map((p, i) => h('li', {}, h('a', { href: downloadUrl(p.original), download: nameFor(p, i), target: '_blank' }, p.name || `Photo ${i + 1}`)))),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: close }, 'Done'))));
}

// ---------- Home page ----------
function homeView() {
  const home = doc.site.home;
  const l1 = h('span', {}, home.headline1), l2 = h('em', {}, home.headline2), tag = h('p', {}, home.tagline);
  const sample = h('div', { style: { margin: '0 0 2.4rem', padding: '1.6rem', background: 'var(--soft)', borderRadius: '14px' } },
    h('div', { style: { fontWeight: 900, fontSize: 'clamp(2.4rem, 7vw, 4.6rem)', letterSpacing: '-.06em', lineHeight: .84 } }, l1, h('br'), l2),
    h('div', { style: { marginTop: '1rem', letterSpacing: '.3em', textTransform: 'uppercase', fontStyle: 'italic', fontSize: '.8rem' } }, tag));
  const field = (label, hint, key, el) => h('label', { class: 'field' }, h('span', {}, label), hint && h('small', {}, hint),
    typing(h('input', { class: 'input', value: home[key], maxLength: key === 'tagline' ? 120 : 60 }), v => { home[key] = v; el.textContent = v; }));
  return [
    h('h1', { class: 'section-title' }, 'Home page'),
    h('p', { class: 'lede' }, 'The words on the page people see after the intro.'),
    h('div', { class: 'form' },
      sample,
      field('Headline, first line', null, 'headline1', l1),
      field('Headline, second line', 'Shown in italics.', 'headline2', l2),
      field('Small line underneath', 'Shown in spaced-out capitals.', 'tagline', tag)),
  ];
}

// ---------- About page ----------
function aboutView() {
  const about = doc.site.about;
  const paras = h('div', {});
  const drawParas = () => paras.replaceChildren(...about.bio.map((text, i) => h('div', { class: 'para' },
    richField({ value: text, label: `Paragraph ${i + 1}`, onChange: v => { about.bio[i] = v; } }),
    h('div', { class: 'tools' },
      h('button', { class: 'icon-btn', 'aria-label': 'Move paragraph up', title: 'Move up', disabled: i === 0,
        onclick: () => { change(() => { about.bio.splice(i - 1, 0, about.bio.splice(i, 1)[0]); }, { redraw: false }); drawParas(); } }, '↑'),
      h('button', { class: 'icon-btn', 'aria-label': 'Move paragraph down', title: 'Move down', disabled: i === about.bio.length - 1,
        onclick: () => { change(() => { about.bio.splice(i + 1, 0, about.bio.splice(i, 1)[0]); }, { redraw: false }); drawParas(); } }, '↓'),
      h('button', { class: 'icon-btn', 'aria-label': 'Remove paragraph', title: 'Remove',
        onclick: () => { change(() => { about.bio.splice(i, 1); }, { redraw: false }); drawParas(); toast('Paragraph removed.', { undoable: true }); } }, '✕')))));
  drawParas();
  const text = (label, hint, key) => h('label', { class: 'field' }, h('span', {}, label), hint && h('small', {}, hint),
    typing(h('input', { class: 'input', value: about[key], maxLength: 120 }), v => { about[key] = v; }));
  return [
    h('h1', { class: 'section-title' }, 'About page'),
    h('p', { class: 'lede' }, 'Your story. Select words and press Italic or Link to style them.'),
    h('div', { class: 'form' },
      text('Page title', null, 'title'),
      h('div', { class: 'field' }, h('span', {}, 'Big quote'), h('small', {}, 'The large line beside your story.'),
        richField({ value: about.pull, short: true, label: 'Big quote', onChange: v => { about.pull = v; } })),
      h('div', { class: 'field' }, h('span', {}, 'Your story'), h('small', {}, 'One box per paragraph.'), paras,
        h('button', { class: 'btn', onclick: () => { change(() => { about.bio.push(''); }, { redraw: false }); drawParas(); paras.querySelector('.para:last-child .rich')?.focus(); } }, '+ Add a paragraph')),
      text('Closing line', null, 'closing1'),
      text('Closing line, in italics', null, 'closing2')),
  ];
}

// ---------- Links ----------
function linksView() {
  const list = h('div', {});
  const draw = () => list.replaceChildren(...doc.site.socials.map((l, i) => h('div', { class: 'link-row' },
    typing(h('input', { class: 'input', value: l.label, placeholder: 'Name, e.g. Instagram', 'aria-label': 'Link name', maxLength: 40 }), v => { l.label = v; }),
    typing(h('input', {
      class: 'input', value: l.url, type: 'url', placeholder: 'https://', 'aria-label': 'Web address',
      onblur: e => { const v = e.target.value.trim(); if (v && !/^https?:\/\//i.test(v)) { e.target.value = l.url = 'https://' + v; scheduleSave(); } },
    }), v => { l.url = v.trim(); }),
    h('button', { class: 'icon-btn', 'aria-label': `Remove ${l.label || 'link'}`, onclick: () => { change(() => { doc.site.socials.splice(i, 1); }, { redraw: false }); draw(); toast('Link removed.', { undoable: true }); } }, '✕'))));
  draw();
  return [
    h('h1', { class: 'section-title' }, 'Links'),
    h('p', { class: 'lede' }, 'The links at the bottom of your pages, like Instagram and YouTube.'),
    h('div', { class: 'form' }, list,
      h('button', { class: 'btn', onclick: () => { change(() => { doc.site.socials.push({ label: '', url: '' }); }, { redraw: false }); draw(); list.querySelector('.link-row:last-child .input')?.focus(); } }, '+ Add a link')),
  ];
}

// ---------- Earlier versions ----------
function versionsView() {
  const box = h('div', {}, h('p', { class: 'lede' }, 'Loading…'));
  api('/api/history').then(({ versions }) => {
    if (!versions.length) { box.replaceChildren(h('p', { class: 'lede' }, "Nothing has been published yet. Each time you publish, a copy is kept here.")); return; }
    const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const rel = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    const ago = d => {
      const s = (new Date(d) - Date.now()) / 1000;
      for (const [u, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rel.format(Math.round(s / n), u);
      return 'just now';
    };
    box.replaceChildren(h('ul', { class: 'versions' }, versions.map((v, i) => h('li', {},
      h('div', {}, h('div', { class: 'when' }, fmt.format(new Date(v.publishedAt))), h('div', { class: 'ago' }, i === 0 ? `On your site now · ${ago(v.publishedAt)}` : ago(v.publishedAt))),
      i === 0 ? null : h('button', { class: 'btn small', onclick: () => restore(v) }, 'Restore')))));
  }).catch(err => { if (err.message !== 'signed out') box.replaceChildren(h('p', { class: 'lede' }, err.message)); });
  return [
    h('h1', { class: 'section-title' }, 'Earlier versions'),
    h('p', { class: 'lede' }, 'Every time you publish, a copy of your whole site is kept. Restore one to bring it back, then press Publish.'),
    box,
  ];
}
async function restore(v) {
  const ok = await confirmDialog({
    title: 'Restore this version?',
    text: 'Your books, photos and text go back to how they were then. Your site only changes when you press Publish, and you can undo this straight after.',
    ok: 'Restore',
  });
  if (!ok) return;
  try {
    await flushSave();
    pushUndo();
    const r = await api('/api/history', { method: 'POST', body: JSON.stringify({ pathname: v.pathname }) });
    doc = normalize(r.draft); draftStamp = r.draft.updatedAt; keepLocal();
    tab = 'shelf'; render();
    toast('Restored. Press Publish to put it on your site.', { undoable: true });
  } catch (err) { if (err.message !== 'signed out') toast(err.message); }
}

// ---------- start ----------
async function start() {
  app.replaceChildren(h('p', { class: 'loading' }, 'Opening the editor…'));
  const { draft, live } = await api('/api/content?draft=1');
  doc = normalize(structuredClone(draft || live || DEFAULT_CONTENT));
  draftStamp = draft?.updatedAt || null;
  liveStamp = live?.updatedAt || null;
  // work from the last few seconds before a reload may not have reached the server copy yet
  let local = null;
  try { local = JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch {}
  const serverAt = Date.parse(draft?.updatedAt || live?.updatedAt || 0) || 0;
  if (local?.doc && local.at > serverAt + 1000 && Date.now() - local.at < 7 * 864e5) {
    doc = normalize(local.doc);
    scheduleSave();
  } else keepLocal();
  bookId = doc.albums[0]?.id || null;
  render(true);
}

(async () => {
  try {
    const s = await api('/api/session');
    if (!s.configured) showNotReady();
    else if (!s.signedIn) showSignIn();
    else await start();
  } catch (err) {
    if (err.message !== 'signed out') app.replaceChildren(h('p', { class: 'loading' }, "The editor couldn't open. Check your internet connection and reload the page."));
  }
})();
