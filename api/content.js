import { json, fail, isSignedIn, readNewest, DRAFTS, PUBLISHED } from './_lib.js';

// Visitors: the published content, cached at the edge for a few seconds.
// The editor (?draft=1, signed in): the draft and the published version, never cached.
export async function GET(request) {
  const url = new URL(request.url);
  if (url.searchParams.has('draft')) {
    if (!isSignedIn(request)) return fail(401, 'Sign in again to keep editing.');
    const [draft, live] = await Promise.all([readNewest(DRAFTS), readNewest(PUBLISHED)]);
    return json({ draft, live });
  }
  const live = await readNewest(PUBLISHED);
  return json({ content: live }, 200, { 'cache-control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=30' });
}
