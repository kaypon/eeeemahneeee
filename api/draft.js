import { json, fail, body, isSignedIn, cleanContent, saveDraft } from './_lib.js';

// saves the editor's work in progress; nothing changes on the site until Publish
export async function PUT(request) {
  if (!isSignedIn(request)) return fail(401, 'Sign in again to keep editing.');
  let doc;
  try { doc = cleanContent(await body(request)); }
  catch (err) { return fail(400, err.message || 'That could not be saved.'); }
  await saveDraft(doc);
  return json({ ok: true, updatedAt: doc.updatedAt });
}
