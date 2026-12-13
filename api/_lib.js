// Shared server code for the editor's API. Files starting with "_" are not routes.
import crypto from 'node:crypto';
import { put, list, del } from '@vercel/blob';

// ---------- responses ----------
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
export const fail = (status, message) => json({ error: message }, status);

// ---------- sign-in ----------
// One editor, one password (EDITOR_PASSWORD). A session is a signed, expiring cookie.
const COOKIE = 'eem_session';
const SESSION_DAYS = 30;

export function editorConfigured() {
  return Boolean(process.env.EDITOR_PASSWORD && process.env.SESSION_SECRET);
}

function sign(value) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET).update(value).digest('base64url');
}

export function passwordMatches(given) {
  const a = crypto.createHash('sha256').update(String(given ?? '')).digest();
  const b = crypto.createHash('sha256').update(process.env.EDITOR_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

export function sessionCookie() {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  const value = `${payload}.${sign(payload)}`;
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export function isSignedIn(request) {
  if (!editorConfigured()) return false;
  const raw = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [payload, mac] = raw.slice(COOKIE.length + 1).split('.');
  if (!payload || !mac) return false;
  const good = Buffer.from(sign(payload)), got = Buffer.from(mac);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); }
  catch { return false; }
}

// ---------- content documents in Blob ----------
// Every save is a new file, never an overwrite: a file that was just overwritten can be read back
// stale or missing for a little while, a brand-new one can't. The newest file in a folder wins.
//   content/drafts/<time>.json      what the editor is working on (the last 20 saves are kept)
//   content/published/<time>.json   what visitors see (the newest), and every earlier version
// Previews and local testing keep their own copy, so trying things out never touches the live site.
const ENV = process.env.VERCEL_ENV === 'production' ? '' : `${process.env.VERCEL_ENV || 'development'}/`;
export const DRAFTS = `${ENV}content/drafts/`, PUBLISHED = `${ENV}content/published/`;
const KEEP_DRAFTS = 20;

export async function listFolder(prefix) {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out.sort((a, b) => b.pathname.localeCompare(a.pathname));   // newest first
}

export async function readBlob(blob) {
  const res = await fetch(blob.url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not read ${blob.pathname}`);
  return res.json();
}

export async function readNewest(prefix) {
  const [newest] = await listFolder(prefix);
  return newest ? readBlob(newest) : null;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
export function writeNew(prefix, doc) {
  return put(`${prefix}${stamp()}.json`, JSON.stringify(doc), {
    access: 'public', contentType: 'application/json', addRandomSuffix: true, cacheControlMaxAge: 31536000,
  });
}

export async function saveDraft(doc) {
  const saved = await writeNew(DRAFTS, doc);
  const old = (await listFolder(DRAFTS)).slice(KEEP_DRAFTS);
  if (old.length) await del(old.map(b => b.url)).catch(() => {});
  return saved;
}

// ---------- checking what the editor sends ----------
// Everything is rebuilt field by field, so nothing unexpected (scripts, odd URLs) can get through.
const MAX_DOC = 2_000_000;
const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
// ids must be unique within one save; a repeat gets a fresh one
let seenIds = new Set();
const id = v => {
  const out = typeof v === 'string' && /^[a-z0-9-]{1,64}$/i.test(v) && !seenIds.has(v) ? v : crypto.randomUUID().slice(0, 8);
  seenIds.add(out);
  return out;
};
const hex = (v, fallback) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);
const num = v => (Number.isFinite(v) && v > 0 && v < 100000 ? Math.round(v) : 0);
// photos live in our Blob store, or are the site's own placeholder art
function photoUrl(v) {
  if (typeof v !== 'string') return '';
  if (/^assets\/[\w./-]+$/.test(v) && !v.includes('..')) return v;
  try {
    const u = new URL(v);
    if (u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com')) return u.href;
  } catch {}
  return '';
}
function linkUrl(v) {
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
}

export function cleanContent(input) {
  if (!input || typeof input !== 'object') throw new Error('Nothing to save');
  if (JSON.stringify(input).length > MAX_DOC) throw new Error('This is too much to save at once');
  seenIds = new Set();
  const s = input.site || {};
  const home = s.home || {}, about = s.about || {};
  const site = {
    home: { headline1: str(home.headline1, 60), headline2: str(home.headline2, 60), tagline: str(home.tagline, 120) },
    about: {
      title: str(about.title, 60),
      pull: str(about.pull, 300),
      bio: (Array.isArray(about.bio) ? about.bio : []).slice(0, 40).map(p => str(p, 3000)).filter(Boolean),
      closing1: str(about.closing1, 120), closing2: str(about.closing2, 120),
    },
    socials: (Array.isArray(s.socials) ? s.socials : []).slice(0, 12)
      .map(l => ({ label: str(l?.label, 40), url: linkUrl(l?.url) })).filter(l => l.label && l.url),
  };
  const albums = (Array.isArray(input.albums) ? input.albums : []).slice(0, 24).map(a => ({
    id: id(a?.id),
    title: str(a?.title, 60) || 'Untitled',
    year: str(a?.year, 12),
    cloth: hex(a?.cloth, '#6b1d22'),
    foil: hex(a?.foil, '#d8b25c'),
    chapters: (Array.isArray(a?.chapters) ? a.chapters : []).slice(0, 40).map(c => ({
      id: id(c?.id),
      title: str(c?.title, 80) || 'Untitled chapter',
      photos: (Array.isArray(c?.photos) ? c.photos : []).slice(0, 400).map(p => ({
        id: id(p?.id),
        page: photoUrl(p?.page), thumb: photoUrl(p?.thumb), original: photoUrl(p?.original),
        w: num(p?.w), h: num(p?.h),
        name: str(p?.name, 160), caption: str(p?.caption, 200),
      })).filter(p => p.page),
    })),
  }));
  return { version: 1, updatedAt: new Date().toISOString(), site, albums };
}

// ---------- reading a JSON body ----------
export async function body(request) {
  const text = await request.text();
  if (text.length > MAX_DOC + 10_000) throw new Error('This is too much to save at once');
  return text ? JSON.parse(text) : {};
}
