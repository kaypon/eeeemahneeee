import { json, fail, body, editorConfigured, passwordMatches, sessionCookie } from './_lib.js';

// a few wrong guesses in a row from one address earns a short wait
const misses = new Map();
const WINDOW = 10 * 60 * 1000, LIMIT = 8;

export async function POST(request) {
  if (!editorConfigured()) return fail(503, "The editor isn't set up yet. Kevin needs to add its password in Vercel.");
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const m = misses.get(ip);
  if (m && m.count >= LIMIT && Date.now() - m.first < WINDOW) return fail(429, 'Too many tries. Wait ten minutes and try again.');
  let password;
  try { ({ password } = await body(request)); } catch { return fail(400, 'Something went wrong. Try again.'); }
  if (!passwordMatches(password)) {
    const cur = m && Date.now() - m.first < WINDOW ? m : { count: 0, first: Date.now() };
    cur.count++; misses.set(ip, cur);
    await new Promise(r => setTimeout(r, 600));
    return fail(401, "That password isn't right. Check it and try again.");
  }
  misses.delete(ip);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie() });
}
