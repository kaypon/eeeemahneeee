import { json, isSignedIn, editorConfigured } from './_lib.js';

export function GET(request) {
  return json({ configured: editorConfigured(), signedIn: isSignedIn(request) });
}
