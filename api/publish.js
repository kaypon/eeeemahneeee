import { json, fail, body, isSignedIn, cleanContent, saveDraft, writeNew, PUBLISHED } from './_lib.js';

// puts what the editor has on screen on the site; every published version is kept for restoring
export async function POST(request) {
  if (!isSignedIn(request)) return fail(401, 'Sign in again to keep editing.');
  let doc;
  try { doc = cleanContent(await body(request)); }
  catch (err) { return fail(400, err.message || 'That could not be published.'); }
  const published = { ...doc, publishedAt: doc.updatedAt };
  await writeNew(PUBLISHED, published);
  await saveDraft(doc);
  return json({ ok: true, publishedAt: published.publishedAt, updatedAt: doc.updatedAt });
}
