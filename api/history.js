import { json, fail, body, isSignedIn, listFolder, readBlob, saveDraft, PUBLISHED } from './_lib.js';

// the list of published versions, newest first
export async function GET(request) {
  if (!isSignedIn(request)) return fail(401, 'Sign in again to keep editing.');
  const items = await listFolder(PUBLISHED);
  return json({ versions: items.slice(0, 60).map(b => ({ pathname: b.pathname, publishedAt: b.uploadedAt })) });
}

// copies an earlier version into the draft; it goes live when she publishes
export async function POST(request) {
  if (!isSignedIn(request)) return fail(401, 'Sign in again to keep editing.');
  const { pathname } = await body(request).catch(() => ({}));
  const blob = typeof pathname === 'string' && (await listFolder(PUBLISHED)).find(b => b.pathname === pathname);
  if (!blob) return fail(404, 'That version could not be found.');
  const doc = { ...(await readBlob(blob)), updatedAt: new Date().toISOString() };
  delete doc.publishedAt;
  await saveDraft(doc);
  return json({ ok: true, draft: doc });
}
