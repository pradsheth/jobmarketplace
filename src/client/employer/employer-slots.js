// Interview times: a read-only summary on the listing, and a sheet where the owner picks days, then times, then adds them.
// Slots are local "YYYY-MM-DDTHH:MM" strings (see slotText in employer-kit.js).
import { MAX_SLOTS } from '../../shared/hiring.js';
import { escape, nowSlot, slotText } from './employer-kit.js';

const HOURS = Array.from({ length: 13 }, (_, i) => i + 8); // 8 AM to 8 PM
const DAYS_AHEAD = 14;
const pad = n => String(n).padStart(2, '0');
const dayKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const hourText = hour => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
const dayText = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };
const timeText = slot => hourText(Number(slot.slice(11, 13))).replace(/^(\d+) /, (match, h) => `${h}:${slot.slice(14, 16)} `);

/** The next two weeks as day keys, starting today. */
export const upcomingDays = () => Array.from({ length: DAYS_AHEAD }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return dayKey(d); });

/** Times in the future only: past times are never shown or counted. */
export const futureSlots = slots => (slots || []).filter(slot => slot >= nowSlot());

/** Every picked day crossed with every picked time, minus anything already added or already past, sorted. */
export function combine(days, hours, existing) {
  const have = new Set(existing || []);
  return days.flatMap(day => hours.map(hour => `${day}T${pad(hour)}:00`)).filter(slot => slot >= nowSlot() && !have.has(slot)).sort();
}

const groupByDay = slots => slots.reduce((groups, slot) => { (groups[slot.slice(0, 10)] ||= []).push(slot); return groups; }, {});

/** Read-only summary shown on the listing. */
export function slotsSummary(slots, booked) {
  const upcoming = futureSlots(slots);
  const taken = upcoming.filter(slot => booked.has(slot)).length;
  const pencil = '<button class="icon-edit" data-act="slotsOpen" aria-label="Edit interview times" title="Edit interview times">✎</button>';
  if (!upcoming.length) {
    return `<div class="card slots-card"><div class="slots-head"><div><h3>Interview times</h3><p>No upcoming times. Add a few so job seekers can book without back-and-forth.</p></div><button class="small-primary" data-act="slotsOpen">Add times</button></div></div>`;
  }
  const shown = upcoming.slice(0, 4);
  return `<div class="card slots-card"><div class="slots-head"><div><h3>Interview times</h3><p>${upcoming.length === taken ? `All ${taken} time${taken === 1 ? ' is' : 's are'} booked. Add more so others can book too.` : `${upcoming.length - taken} open${taken ? `, ${taken} booked` : ''}. Job seekers pick one, or you set it up for them.`}</p></div>${pencil}</div>
    <div class="chip-row">${shown.map(slot => `<span class="chip static${booked.has(slot) ? ' booked' : ''}">${escape(slotText(slot))}${booked.has(slot) ? ' · Booked' : ''}</span>`).join('')}${upcoming.length > shown.length ? `<span class="chip static">+${upcoming.length - shown.length} more</span>` : ''}</div></div>`;
}

/** The sheet: 1 pick days, 2 pick times, add. Below it, the times already offered. `draft` is { days, hours }. */
export function slotsSheet(slots, booked, draft) {
  const upcoming = futureSlots(slots);
  const groups = groupByDay(upcoming);
  const add = combine(draft.days, draft.hours, upcoming);
  const room = MAX_SLOTS - upcoming.length;
  const today = dayKey(new Date());
  const dayChip = key => `<button type="button" class="chip${draft.days.includes(key) ? ' on' : ''}" data-act="pickDay" data-value="${key}" aria-pressed="${draft.days.includes(key)}">${key === today ? 'Today' : escape(dayText(key))}</button>`;
  const hourChip = hour => `<button type="button" class="chip${draft.hours.includes(hour) ? ' on' : ''}" data-act="pickTime" data-value="${hour}" aria-pressed="${draft.hours.includes(hour)}">${hourText(hour)}</button>`;
  const status = !draft.days.length ? 'Pick at least one day to start.' : !draft.hours.length ? 'Now pick the times you can talk.' : !add.length ? 'Those times are already added or have passed.' : add.length > room ? `You can offer up to ${MAX_SLOTS} times. Remove a few first.` : '';
  return `<div class="sheet-head"><div><h2>Interview times</h2><p>Pick the days, then the times you can talk. Each time you pick is offered on every day you pick.</p></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div>
    <h3 class="step"><b>1</b> Which days?</h3><div class="chip-row day-chips">${upcomingDays().map(dayChip).join('')}</div>
    <h3 class="step"><b>2</b> What times?</h3><div class="chip-row">${HOURS.map(hourChip).join('')}</div>
    <div class="slot-add"><button class="small-primary" data-act="addSlots" ${add.length && add.length <= room ? '' : 'aria-disabled="true"'}>${add.length ? `Add ${add.length} time${add.length === 1 ? '' : 's'}` : 'Add times'}</button><small>${escape(status) || `${draft.days.length} day${draft.days.length === 1 ? '' : 's'} × ${draft.hours.length} time${draft.hours.length === 1 ? '' : 's'}`}</small></div>
    <h3 class="step">Your times${upcoming.length ? ` (${upcoming.length})` : ''}</h3>
    ${upcoming.length ? Object.entries(groups).map(([day, items]) => `<div class="slot-day"><b>${escape(dayText(day))}</b><div class="chip-row">${items.map(slot => booked.has(slot) ? `<span class="chip static booked">${escape(timeText(slot))} · Booked</span>` : `<span class="chip static">${escape(timeText(slot))}<button class="x" data-act="removeSlot" data-slot="${escape(slot)}" aria-label="Remove ${escape(slotText(slot))}">×</button></span>`).join('')}</div></div>`).join('') : '<p class="reminder">No upcoming times. Pick a day and a time above.</p>'}
    <div class="sheet-actions"><button class="outline" data-act="closeSheet">Done</button></div>`;
}
