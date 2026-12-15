// "I'm free this week" on the job seeker Jobs page: one tap tells employers you can start now. They see an
// "Open this week" tag in Matching candidates. It lasts a week and switches off by itself. Logic: shared/open-week.js.
// Only job seekers with a complete profile can switch it on, because employers only see complete profiles.
import { $, escape, toast, today } from '../shared/ui.js';
import { canApply } from '../../shared/job-profile.js';
import { openStatus, withOpen } from '../../shared/open-week.js';

/** The banner, or '' for signed-out visitors. */
export function openWeekHtml(account) {
  if (!account) return '';
  const { open, day } = openStatus(account.jobProfile, today());
  const ready = canApply(account);
  const text = open ? `Employers see an <b>Open this week</b> tag next to your name. It switches off by itself after ${escape(day)}.`
    : ready ? 'Tap to tell employers you can start now. It lasts one week, then switches off by itself.'
      : 'Employers only see job seekers with a complete profile. Finish yours, then tell them you can start now.';
  const action = open ? '<button type="button" class="outline" data-wait="open" aria-pressed="true">Turn off</button>'
    : ready ? '<button type="button" class="small-primary" data-wait="open" aria-pressed="false">I’m free this week</button>'
      : '<a class="small-primary button-link" href="#profile">Finish my profile →</a>';
  return `<section class="open-week${open ? ' on' : ''}" aria-label="Availability this week"><span class="ow-icon" aria-hidden="true">🟢</span><div class="ow-text"><h2>I’m free this week</h2><p>${text}</p></div>${action}</section>`;
}

/** Wires the switch. `getAccount()` is the current account; `changed(jobProfile)` is told about the saved job profile. */
export function bindOpenWeek(getAccount, changed) {
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-wait="open"]');
    if (!button) return;
    const account = getAccount();
    const turnOn = !openStatus(account.jobProfile, today()).open;
    button.disabled = true;
    try {
      const response = await fetch('/api/auth/job-profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobProfile: withOpen(account.jobProfile, turnOn, today()) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not save that. Try again.');
      changed(data.user.jobProfile);
      toast(turnOn ? 'Done. Employers now see you as open this week.' : 'Done. You are no longer shown as open this week.');
    } catch (error) {
      button.disabled = false;
      toast(error.message);
    }
  });
}
