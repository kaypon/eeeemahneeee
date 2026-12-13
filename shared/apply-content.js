// Fills the page's editable text (marked with data-edit) from the published content.
import { loadContent, richText } from './content.js';

const done = () => document.documentElement.classList.remove('content-pending');
try {
  const { site } = await loadContent({ draft: new URLSearchParams(location.search).has('preview') });
  const value = key => key.split('.').reduce((o, k) => o?.[k], site);
  document.querySelectorAll('[data-edit]').forEach(el => {
    const v = value(el.dataset.edit);
    if (typeof v === 'string' && v) richText(el, v);
  });
  const bio = document.querySelector('[data-edit-list="about.bio"]');
  if (bio && site.about?.bio?.length) {
    bio.replaceChildren(...site.about.bio.map(text => { const p = document.createElement('p'); richText(p, text); return p; }));
  }
  document.querySelectorAll('[data-edit-list="socials"]').forEach(nav => {
    if (!site.socials?.length) return;
    nav.replaceChildren(...site.socials.map(({ label, url }) => {
      const a = document.createElement('a'); a.href = url; a.textContent = label; return a;
    }));
  });
} finally { done(); }
