// First sign-in for job seekers: a three-step welcome (shown once) on how instant matching works, and a
// getting-started checklist with a profile-completeness meter on the Jobs page until the profile is match-ready
// or the job seeker dismisses it. What counts as complete comes from shared/onboarding.js.
import { $, escape } from '../shared/ui.js';
import { onboardingState, showChecklist } from '../../shared/onboarding.js';

const keyFor = account => `nexthour.onboarding.${account?.id || account?.username || account?.email || 'me'}`;
const read = account => { try { return JSON.parse(localStorage.getItem(keyFor(account))) || {}; } catch { return {}; } };
const write = (account, change) => { try { localStorage.setItem(keyFor(account), JSON.stringify({ ...read(account), ...change })); } catch { /* Shown again next visit. */ } };

const WELCOME = [
  { icon: '⚡', title: 'Employers find you first', text: 'On NextHour you do not wait for a reply. When an employer posts a job, we show them the job seekers whose shifts, distance and experience fit, best match first.' },
  { icon: '✅', title: 'A complete profile switches matching on', text: 'Employers only see job seekers whose profile is complete. Finish the basics once and you can appear as a match the moment a fitting job goes live, and apply to any job in one tap.' },
  { icon: '⏱️', title: 'It takes about three minutes', text: 'Add your area, when you can work, and the roles you want. Your name shows to employers as first name and last initial only. They never see your phone or address.' }
];

/** The welcome stepper: shown once, only while the profile is not yet match-ready. Skipping counts as seen. */
export function maybeShowWelcome(account) {
  if (!account || read(account).welcomed) return;
  if (onboardingState(account.jobProfile, account.profile).matchReady) return;
  write(account, { welcomed: true });
  let step = 0;
  const dialog = $('#welcome-dialog');
  const draw = () => {
    const item = WELCOME[step];
    const last = step === WELCOME.length - 1;
    dialog.innerHTML = `<div class="welcome-top"><div class="eyebrow muted">WELCOME TO NEXTHOUR · STEP ${step + 1} OF ${WELCOME.length}</div><button type="button" class="close" data-welcome="skip" aria-label="Skip the welcome">×</button></div>
      <div class="welcome-art" aria-hidden="true">${item.icon}</div><h2 id="welcome-title">${escape(item.title)}</h2><p class="form-intro">${escape(item.text)}</p>
      <div class="welcome-dots" aria-hidden="true">${WELCOME.map((_, index) => `<i class="${index === step ? 'on' : ''}"></i>`).join('')}</div>
      <div class="dialog-actions">${step ? '<button type="button" class="outline" data-welcome="back">Back</button>' : '<button type="button" class="outline" data-welcome="skip">Skip for now</button>'}${last ? '<button type="button" class="primary" data-welcome="start">Build my profile →</button>' : '<button type="button" class="primary" data-welcome="next">Next →</button>'}</div>`;
  };
  dialog.setAttribute('aria-labelledby', 'welcome-title');
  dialog.onclick = event => {
    const action = event.target.closest('[data-welcome]')?.dataset.welcome;
    if (!action) return;
    if (action === 'next') step += 1;
    else if (action === 'back') step -= 1;
    else { dialog.close(); if (action === 'start') location.hash = '#profile'; return; }
    draw();
  };
  draw();
  dialog.showModal();
}

/** The getting-started card for the Jobs page, or '' once dismissed or match-ready. */
export function checklistHtml(account, applications) {
  if (!account || read(account).dismissed) return '';
  const state = onboardingState(account.jobProfile, account.profile, applications);
  if (!showChecklist(state, false)) return '';
  const next = state.steps.findIndex(step => !step.done);
  return `<div class="card checklist gs-card"><div class="check-head"><div><h3>Get started: switch on instant matches</h3><p>Employers see you as a match as soon as your profile is complete.</p></div><button type="button" class="x gs-dismiss" data-onboarding="dismiss" aria-label="Dismiss getting started">×</button></div>
    <div class="gs-meter"><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${state.points}" aria-label="Profile completeness"><i style="width:${state.points}%"></i></div><b>${state.points}% complete</b></div>
    <ol class="check-steps">${state.steps.map((step, index) => `<li class="${step.done ? 'done' : index === next ? 'current' : ''}"><span class="check-mark" aria-hidden="true">${step.done ? '✓' : index + 1}</span><span class="check-text"><b>${escape(step.title)}</b><small>${escape(step.hint)}</small></span>${index === next ? `<a class="outline" href="${step.id === 'job' ? '#discover' : '#profile'}">${step.id === 'job' ? 'Browse jobs' : 'Continue'} →</a>` : ''}</li>`).join('')}</ol>
    <p class="gs-foot">${state.done} of ${state.total} steps done. <button type="button" class="text-button" data-onboarding="dismiss">Hide this</button></p></div>`;
}

/** Wires the Hide button. `changed` redraws the page. */
export function bindOnboarding(account, changed) {
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-onboarding="dismiss"]')) return;
    write(account, { dismissed: true });
    changed();
  });
}
