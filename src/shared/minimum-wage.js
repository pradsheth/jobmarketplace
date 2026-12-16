// Minimum wage by place: the lowest hourly pay a job seeker can ask for and an employer can post.
// This is the one place to update when a rate changes (usually once or twice a year).
//
// Each place has a list of { rate, from } steps. The rate in force on a date is the last step whose `from` is on or
// before that date, so next year's rate can be added ahead of time and switches on by itself.
//
// Sources, checked December 2026:
//  - California: $16.90 in 2026, $17.40 from 2027-01-01 (Department of Industrial Relations announcement).
//  - San Jose: $18.45 in 2026 (the city corrected its first $18.40 announcement), $19.00 from 2027-01-01 (city's 2027
//    bulletin, as reported by secondary sources; confirm against the City of San Jose Office of Equality Assurance).
//  - Other states: statewide rates from public summaries (Ballotpedia, state labor departments). Where a state has
//    regional rates (New York City, Seattle, Portland...), the statewide base is used. Where a rate was unclear the
//    lower figure is used, so the floor never blocks a legal wage. The 2027 changes for most other states are not
//    announced yet; add a step for each when they are.
// Only San Jose is modeled as a city. Other California cities with their own higher rate (Santa Clara, Sunnyvale,
// Mountain View, Palo Alto and others near San Jose) fall back to the state rate until they are added to CITIES.

export const FEDERAL_MINIMUM = 7.25;

const flat = rate => [{ rate, from: '2000-01-01' }];

/** Statewide minimum wage steps. */
export const STATES = {
  AL: { name: 'Alabama', steps: flat(7.25) },
  AK: { name: 'Alaska', steps: [{ rate: 13.00, from: '2025-07-01' }, { rate: 14.00, from: '2026-07-01' }, { rate: 15.00, from: '2027-07-01' }] },
  AZ: { name: 'Arizona', steps: flat(15.15) },
  AR: { name: 'Arkansas', steps: flat(11.00) },
  CA: { name: 'California', steps: [{ rate: 16.90, from: '2026-01-01' }, { rate: 17.40, from: '2027-01-01' }] },
  CO: { name: 'Colorado', steps: flat(15.16) },
  CT: { name: 'Connecticut', steps: flat(16.94) },
  DE: { name: 'Delaware', steps: flat(15.00) },
  DC: { name: 'Washington, DC', steps: flat(17.95) },
  FL: { name: 'Florida', steps: [{ rate: 14.00, from: '2025-09-30' }, { rate: 15.00, from: '2026-09-30' }, { rate: 16.00, from: '2027-09-30' }] },
  GA: { name: 'Georgia', steps: flat(7.25) },
  HI: { name: 'Hawaii', steps: flat(16.00) },
  ID: { name: 'Idaho', steps: flat(7.25) },
  IL: { name: 'Illinois', steps: flat(15.00) },
  IN: { name: 'Indiana', steps: flat(7.25) },
  IA: { name: 'Iowa', steps: flat(7.25) },
  KS: { name: 'Kansas', steps: flat(7.25) },
  KY: { name: 'Kentucky', steps: flat(7.25) },
  LA: { name: 'Louisiana', steps: flat(7.25) },
  ME: { name: 'Maine', steps: flat(15.10) },
  MD: { name: 'Maryland', steps: flat(15.00) },
  MA: { name: 'Massachusetts', steps: flat(15.00) },
  MI: { name: 'Michigan', steps: flat(13.73) },
  MN: { name: 'Minnesota', steps: flat(11.41) },
  MS: { name: 'Mississippi', steps: flat(7.25) },
  MO: { name: 'Missouri', steps: flat(15.00) },
  MT: { name: 'Montana', steps: flat(10.85) },
  NE: { name: 'Nebraska', steps: flat(15.00) },
  NV: { name: 'Nevada', steps: flat(12.00) },
  NH: { name: 'New Hampshire', steps: flat(7.25) },
  NJ: { name: 'New Jersey', steps: flat(15.92) },
  NM: { name: 'New Mexico', steps: flat(12.00) },
  NY: { name: 'New York', steps: flat(16.00) },
  NC: { name: 'North Carolina', steps: flat(7.25) },
  ND: { name: 'North Dakota', steps: flat(7.25) },
  OH: { name: 'Ohio', steps: flat(11.00) },
  OK: { name: 'Oklahoma', steps: flat(7.25) },
  OR: { name: 'Oregon', steps: flat(15.05) },
  PA: { name: 'Pennsylvania', steps: flat(7.25) },
  RI: { name: 'Rhode Island', steps: flat(17.00) },
  SC: { name: 'South Carolina', steps: flat(7.25) },
  SD: { name: 'South Dakota', steps: flat(11.85) },
  TN: { name: 'Tennessee', steps: flat(7.25) },
  TX: { name: 'Texas', steps: flat(7.25) },
  UT: { name: 'Utah', steps: flat(7.25) },
  VT: { name: 'Vermont', steps: flat(14.42) },
  VA: { name: 'Virginia', steps: flat(12.77) },
  WA: { name: 'Washington', steps: flat(17.13) },
  WV: { name: 'West Virginia', steps: flat(8.75) },
  WI: { name: 'Wisconsin', steps: flat(7.25) },
  WY: { name: 'Wyoming', steps: flat(7.25) }
};

/** Cities with their own minimum wage above the state's. Keyed by state, then city name. */
export const CITIES = {
  CA: {
    'San Jose': { steps: [{ rate: 18.45, from: '2026-01-01' }, { rate: 19.00, from: '2027-01-01' }] }
  }
};

// First three digits of a ZIP code, by state. [first, last, state]
const ZIP_RANGES = [
  [5, 5, 'NY'], [10, 27, 'MA'], [28, 29, 'RI'], [30, 38, 'NH'], [39, 49, 'ME'], [50, 59, 'VT'], [60, 69, 'CT'], [70, 89, 'NJ'],
  [100, 149, 'NY'], [150, 196, 'PA'], [197, 199, 'DE'], [200, 200, 'DC'], [201, 201, 'VA'], [202, 205, 'DC'], [206, 219, 'MD'],
  [220, 246, 'VA'], [247, 268, 'WV'], [270, 289, 'NC'], [290, 299, 'SC'], [300, 319, 'GA'], [320, 349, 'FL'], [350, 369, 'AL'],
  [370, 385, 'TN'], [386, 397, 'MS'], [398, 399, 'GA'], [400, 427, 'KY'], [430, 459, 'OH'], [460, 479, 'IN'], [480, 499, 'MI'],
  [500, 528, 'IA'], [530, 549, 'WI'], [550, 567, 'MN'], [570, 577, 'SD'], [580, 588, 'ND'], [590, 599, 'MT'], [600, 629, 'IL'],
  [630, 658, 'MO'], [660, 679, 'KS'], [680, 693, 'NE'], [700, 714, 'LA'], [716, 729, 'AR'], [730, 749, 'OK'], [750, 799, 'TX'],
  [800, 816, 'CO'], [820, 831, 'WY'], [832, 838, 'ID'], [840, 847, 'UT'], [850, 865, 'AZ'], [870, 884, 'NM'], [885, 885, 'TX'],
  [889, 898, 'NV'], [900, 961, 'CA'], [967, 968, 'HI'], [970, 979, 'OR'], [980, 994, 'WA'], [995, 999, 'AK']
];

const isSanJoseZip = zip => (zip >= 95101 && zip <= 95196) || zip === 95002;

const stepsAt = (steps, date) => {
  const day = date.toISOString().slice(0, 10);
  let current = null;
  for (const step of steps) if (step.from <= day) current = step;
  return current || steps[0];
};

/** Works out where a typed location is: { state, city } with `state` a code like "CA" and `city` set only for places
 *  that have their own rate. Returns null when no state can be told. Reads ZIP codes, "City, ST" and state names. */
export function placeOf(location) {
  const text = typeof location === 'string' ? location.trim() : '';
  if (!text) return null;
  const zipMatch = text.match(/\b(\d{5})(?:-\d{4})?\b/);
  const zip = zipMatch ? Number(zipMatch[1]) : null;
  const sanJose = /\bsan\s+jos(?:e|é)(?![a-z])/i.test(text) || (zip != null && isSanJoseZip(zip));

  let state = null;
  if (zip != null) {
    const prefix = Math.floor(zip / 100);
    state = ZIP_RANGES.find(([from, to]) => prefix >= from && prefix <= to)?.[2] || null;
  }
  if (!state) {
    const code = [...text.matchAll(/(?:^|[\s,])([A-Z]{2})(?=$|[\s,.]|\d)/g)].map(m => m[1]).reverse().find(c => STATES[c]);
    if (code) state = code;
  }
  if (!state) {
    if (/district of columbia|washington,?\s+d\.?c\b/i.test(text)) state = 'DC';
    else {
      const named = Object.entries(STATES).filter(([, s]) => s.name !== 'Washington, DC').sort((a, b) => b[1].name.length - a[1].name.length)
        .find(([, s]) => new RegExp(`\\b${s.name}\\b`, 'i').test(text));
      if (named) state = named[0];
    }
  }
  if (!state && sanJose) state = 'CA';
  if (!state) return null;
  const city = state === 'CA' && sanJose ? 'San Jose' : null;
  return { state, city };
}

/** The minimum hourly wage for a typed location on a date:
 *  { rate, place, known } where `place` reads like "San Jose" or "California". Unknown places use the federal rate
 *  and `known` is false, so screens can skip the message instead of quoting a wrong place. */
export function minimumWage(location, date = new Date()) {
  const place = placeOf(location);
  if (!place) return { rate: FEDERAL_MINIMUM, place: 'the U.S.', known: false };
  const city = place.city && CITIES[place.state]?.[place.city];
  const state = STATES[place.state];
  const stateRate = stepsAt(state.steps, date).rate;
  if (city) {
    const cityRate = stepsAt(city.steps, date).rate;
    if (cityRate > stateRate) return { rate: cityRate, place: place.city, known: true };
  }
  return { rate: Math.max(stateRate, FEDERAL_MINIMUM), place: state.name, known: true };
}

/** 18.45 -> "$18.45", 19 -> "$19". */
export const formatRate = rate => `$${Number.isInteger(rate) ? rate : rate.toFixed(2)}`;

/** The sentence shown beside a pay field, or '' when the place is not known. */
export function floorMessage(location, date = new Date()) {
  const wage = minimumWage(location, date);
  return wage.known ? `Minimum wage in ${wage.place} is ${formatRate(wage.rate)}/hr` : '';
}

/** The hourly dollar amounts in free text like "$16-19/hour": [16, 19]. Yearly, weekly and monthly pay is ignored. */
export function hourlyAmounts(text) {
  if (typeof text !== 'string') return [];
  const found = [];
  for (const match of text.matchAll(/\$\s?(\d{1,3}(?:\.\d{1,2})?)(?!\d|,\d)(?:\s*(?:-|–|to)\s*\$?\s?(\d{1,3}(?:\.\d{1,2})?))?([^$]{0,16})/gi)) {
    if (/\b(?:year|yr|annual|annually|week|wk|month|mo|day|salary)\b|\/\s*(?:y|w|m|d)\b|^\s*k/i.test(match[3])) continue;
    for (const value of [match[1], match[2]]) if (value && Number(value) <= 99.99) found.push(Number(value));
  }
  return found;
}

/** Checks the pay on a listing against the minimum wage for its location. Returns an error sentence or null. */
export function payBelowFloor(pay, location, date = new Date()) {
  const wage = minimumWage(location, date);
  if (!wage.known) return null;
  const lowest = Math.min(...hourlyAmounts(pay), Infinity);
  return lowest < wage.rate ? `Pay must be at least the minimum wage in ${wage.place}, ${formatRate(wage.rate)}/hr.` : null;
}

/** Lifts the low end of a pay range like "$16-19/hour" to the minimum wage: "$18.45-19/hour". Text that already
 *  meets the floor, or that has no hourly range, comes back as it was. */
export function liftToFloor(pay, location, date = new Date()) {
  const wage = minimumWage(location, date);
  if (!wage.known || typeof pay !== 'string') return pay;
  return pay.replace(/\$(\d{1,3}(?:\.\d{1,2})?)(?:\s*(-|–|to)\s*\$?(\d{1,3}(?:\.\d{1,2})?))?/i, (whole, low, dash, high) => {
    if (Number(low) >= wage.rate) return whole;
    const top = high == null ? null : Number(high) > wage.rate ? high : Math.ceil(wage.rate) + 2;
    return high == null ? formatRate(wage.rate) : `${formatRate(wage.rate)}${dash}${top}`;
  });
}
