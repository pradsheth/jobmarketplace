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

// Shows the page named in the URL hash (or the first one), marks its nav link, and sets the breadcrumb.
// pages: { id: 'Breadcrumb label' }
export function showPage(pages) {
  const ids = Object.keys(pages);
  const page = ids.includes(location.hash.slice(1)) ? location.hash.slice(1) : ids[0];
  document.querySelectorAll('.page').forEach(element => { element.hidden = element.id !== page; });
  document.querySelectorAll('.nav-link').forEach(element => element.classList.toggle('active', element.dataset.page === page));
  $('#breadcrumb').textContent = pages[page];
  return page;
}
