// Small helpers shared by the employer app's modules: the API, the slide-over sheet and date text.
import { $, escape, toast } from '../shared/ui.js';

/** Calls the server and returns the JSON, or throws an Error with the server's message. */
export async function api(method, path, body) {
  const response = await fetch(path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  if (response.status === 401) { location.href = '/login'; return new Promise(() => {}); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

/** Runs an action and shows the error as a message instead of throwing. Returns undefined on failure. */
export async function attempt(action) {
  try { return await action(); } catch (error) { toast(error.message); return undefined; }
}

// One shared dialog for candidate details, hiring decisions, pausing and closing.
export const sheet = {
  open(html) {
    const dialog = $('#sheet');
    dialog.innerHTML = `<div class="sheet-body">${html}</div>`;
    if (!dialog.open) dialog.showModal();
  },
  close() { const dialog = $('#sheet'); if (dialog.open) dialog.close(); },
  get isOpen() { return $('#sheet').open; }
};

/** "Tue, Dec 16, 5:30 PM" from a "2026-12-16T17:30" local time. */
export function slotText(slot) {
  const [day, time] = String(slot).split('T');
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export const nowSlot = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export const seg = (action, name, options, value) => `<div class="seg" role="group">${options.map(([id, label]) => `<button type="button" class="${String(value) === String(id) ? 'on' : ''}" data-act="${action}" data-name="${name}" data-value="${escape(id)}" aria-pressed="${String(value) === String(id)}">${escape(label)}</button>`).join('')}</div>`;
export const toggle = (action, name, on, label) => `<button type="button" class="tog${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${escape(label)}" data-act="${action}" data-name="${name}"></button>`;
export const setRow = (title, hint, control) => `<div class="set-row"><div><b>${escape(title)}</b>${hint ? `<small>${escape(hint)}</small>` : ''}</div>${control}</div>`;
export { escape, toast };
