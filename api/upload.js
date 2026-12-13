import { handleUpload } from '@vercel/blob/client';
import { json, fail, body, isSignedIn } from './_lib.js';

// hands the browser a short-lived permission to upload one photo straight to Blob
export async function POST(request) {
  let payload;
  try { payload = await body(request); } catch { return fail(400, 'Upload could not start.'); }
  if (!isSignedIn(request)) return fail(401, 'Sign in again to keep editing.');
  try {
    const result = await handleUpload({
      request, body: payload,
      onBeforeGenerateToken: async pathname => {
        if (!/^photos\/[a-z0-9-]+\/(original|page|thumb)\.[a-z0-9]{2,5}$/i.test(pathname)) throw new Error('Not a photo path');
        return {
          allowedContentTypes: ['image/*'],
          maximumSizeInBytes: 500 * 1024 * 1024,
          addRandomSuffix: true,
          cacheControlMaxAge: 60 * 60 * 24 * 365,
        };
      },
    });
    return json(result);
  } catch (err) {
    return fail(400, err.message || 'Upload could not start.');
  }
}
