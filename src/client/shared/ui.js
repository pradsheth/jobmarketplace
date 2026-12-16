// Small helpers shared by the worker and employer app pages.
export const $ = selector => document.querySelector(selector);
export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
export const initial = name => escape(String(name || '?').slice(0, 1).toUpperCase());

let toastTimer;
export function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4000);
}

// Shows the page named in the URL hash (or the first one), marks its nav link, and sets the page name shown in the header.
// pages: { id: 'Page name' }. `page` and `navPage` can be given when the hash holds more than a page
// name (like "listing/abc"): `page` is the section to show, `navPage` the sidebar link to highlight.
export function showPage(pages, page = location.hash.slice(1), navPage = page) {
  const ids = Object.keys(pages);
  if (!ids.includes(page)) { page = ids[0]; navPage = page; }
  document.querySelectorAll('.page').forEach(element => { element.hidden = element.id !== page; });
  document.querySelectorAll('.nav-link').forEach(element => element.classList.toggle('active', element.dataset.page === navPage));
  const crumb = $('#breadcrumb');
  if (crumb) crumb.textContent = pages[page];
  return page;
}
