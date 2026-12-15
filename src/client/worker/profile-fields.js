// Building blocks for the profile page editors: ready-made choice chips, plus the "Not listed? Add your own"
// row that lets a job seeker finish any question with an answer of their own. Pure HTML builders, no state:
// profile-page.js owns the draft and handles the clicks (data-field, data-own-add, data-own-remove, data-own-suggest).
import { MAX_CUSTOM_ITEMS, MAX_CUSTOM_LENGTH } from '../../shared/job-profile.js';
import { plainLabel } from '../../shared/profile-summary.js';
import { escape } from '../shared/ui.js';

/** Ready-made choices as toggle chips. `multi` allows several; otherwise tapping the chosen one clears it. */
export const chips = (options, selected, field, multi) => `<div class="pp-opts" role="${multi ? 'group' : 'radiogroup'}">${options.map(([id, label]) => {
  const on = multi ? selected.includes(id) : selected === id;
  return `<button type="button" class="pp-opt${on ? ' on' : ''}" data-field="${field}" data-value="${escape(id)}" data-key="${field}:${escape(id)}" aria-pressed="${on}">${escape(plainLabel(label))}</button>`;
}).join('')}</div>`;

/**
 * The job seeker's own answers for one list: tap-to-add suggestions, the answers already added (tap to remove), and a
 * text box with Add. `pending` is whatever they have typed but not added yet, kept when the card redraws.
 */
export function ownAnswers({ field, list, suggestions = [], placeholder, label = 'Not listed? Add your own', pending = '' }) {
  const lowered = list.map(item => item.toLowerCase());
  const open = suggestions.filter(item => !lowered.includes(item.toLowerCase()));
  const full = list.length >= MAX_CUSTOM_ITEMS;
  const added = list.length ? `<div class="pp-opts pp-own-list" role="group" aria-label="Added by you">${list.map(item => `<button type="button" class="pp-opt on own" data-own-remove="${field}" data-value="${escape(item)}" data-key="own-remove:${field}:${escape(item.toLowerCase())}" aria-label="Remove ${escape(item)}">${escape(item)} <span aria-hidden="true">✕</span></button>`).join('')}</div>` : '';
  const quick = open.length ? `<div class="pp-opts pp-suggest" role="group" aria-label="Quick picks">${open.map(item => `<button type="button" class="pp-opt dashed" data-own-suggest="${field}" data-value="${escape(item)}" data-key="own-suggest:${field}:${escape(item.toLowerCase())}">＋ ${escape(item)}</button>`).join('')}</div>` : '';
  const adder = full
    ? `<p class="pp-hint plain">You have added ${MAX_CUSTOM_ITEMS}, which is plenty. Tap one to remove it and add another.</p>`
    : `<div class="pp-own"><input class="pp-input" type="text" maxlength="${MAX_CUSTOM_LENGTH}" data-own-input="${field}" placeholder="${escape(placeholder)}" value="${escape(pending)}" aria-label="${escape(label)}" autocomplete="off" enterkeyhint="done"><button type="button" class="pp-opt small add" data-own-add="${field}" data-key="own-add:${field}">＋ Add</button></div>`;
  return `<div class="pp-ownbox"><span class="pp-own-label">${escape(label)}</span>${added}${quick}${adder}</div>`;
}

/** A "none of these / skip for now" style chip that answers the whole question in one tap. */
export const noneChip = (field, on, label) => `<div class="pp-opts pp-more"><button type="button" class="pp-opt${on ? ' on' : ''}" data-none="${field}" data-key="none:${field}" aria-pressed="${on}">${escape(label)}</button></div>`;
