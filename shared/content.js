// Loading the site's content, and turning its light formatting into page text.
import { DEFAULT_CONTENT } from './defaults.js';

// Published content from the editor, or the built-in defaults if nothing is published
// (or the site is being run without its API, e.g. a plain local file server).
export async function loadContent({ draft = false } = {}) {
  // Preview from the editor: the copy the editor keeps in this browser is the most up to date
  if (draft) {
    try {
      const local = JSON.parse(localStorage.getItem('eem-draft'));
      if (local?.doc?.site && Array.isArray(local.doc.albums)) return local.doc;
    } catch {}
  }
  try {
    const res = await fetch(draft ? '/api/content?draft=1' : '/api/content', { cache: draft ? 'no-store' : 'default' });
    if (res.ok) {
      const data = await res.json();
      const doc = draft ? data.draft : data.content;
      if (doc && doc.site && Array.isArray(doc.albums)) return doc;
    }
  } catch {}
  return structuredClone(DEFAULT_CONTENT);
}

// *words* become italic, [words](https://…) become links. Everything else is plain text.
export function richText(el, text) {
  el.replaceChildren();
  const re = /\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) el.append(text.slice(last, m.index));
    if (m[1] != null) { const em = document.createElement('em'); em.textContent = m[1]; el.append(em); }
    else {
      let href = '';
      try { const u = new URL(m[3]); if (u.protocol === 'http:' || u.protocol === 'https:') href = u.href; } catch {}
      if (href) { const a = document.createElement('a'); a.href = href; a.textContent = m[2]; el.append(a); }
      else el.append(m[2]);
    }
    last = re.lastIndex;
  }
  if (last < text.length) el.append(text.slice(last));
}
