// Demo data for local testing: two employers (10 listings each), five workers and a spread of
// applications that touches every pipeline stage. Everything here is made up. Emails use the
// reserved .test domain, so nothing can reach a real person.
import { SHIFT_PRESETS, questionFor } from '../../src/shared/hiring.js';

export const TEST_PASSWORD = 'NextHour-Test-2026';
export const TEST_DOMAIN = '@example.test';

const DAY = 86400000;
const iso = (now, offsetMs) => new Date(now.getTime() + offsetMs).toISOString();
/** An interview slot ("YYYY-MM-DDTHH:MM") a number of days from now at a given hour. */
const slot = (now, days, hour) => iso(now, days * DAY).slice(0, 10) + `T${String(hour).padStart(2, '0')}:00`;

const AUSTIN = { lat: 30.2672, lon: -97.7431 };
const PLACES = {
  downtown: { text: 'Downtown Austin, TX', lat: 30.2672, lon: -97.7431 },
  congress: { text: 'Congress Ave, Austin, TX', lat: 30.2711, lon: -97.7437 },
  lamar: { text: 'South Lamar, Austin, TX', lat: 30.2467, lon: -97.7685 },
  east: { text: 'East Austin, TX', lat: 30.2630, lon: -97.7150 },
  north: { text: 'North Austin, TX', lat: 30.3900, lon: -97.7000 },
  roundrock: { text: 'Round Rock, TX', lat: 30.5083, lon: -97.6789 },
  pflugerville: { text: 'Pflugerville, TX', lat: 30.4394, lon: -97.6200 },
  cedarpark: { text: 'Cedar Park, TX', lat: 30.5052, lon: -97.8203 },
  georgetown: { text: 'Georgetown, TX', lat: 30.6333, lon: -97.6772 },
  kyle: { text: 'Kyle, TX', lat: 29.9890, lon: -97.8772 },
  sanmarcos: { text: 'San Marcos, TX', lat: 29.8833, lon: -97.9414 },
  campus: { text: 'Austin, TX 78705', lat: 30.2950, lon: -97.7400 }
};
export { AUSTIN };

const hiring = ({ shifts, experience = 'either', highSchool = false, college = true, radius = 10, travelers = true, questions = [] }) => ({
  shifts: [...new Set(shifts.flatMap(id => SHIFT_PRESETS[id]))], experience, highSchool, college, radius, travelers,
  questions: questions.map(([key, must]) => questionFor(key, must))
});

const listing = (key, title, place, pay, openings, status, settings, extra = {}) => ({ key, title, place: PLACES[place], pay, openings, status, hiring: hiring(settings), ...extra });

export function buildDemo(now = new Date()) {
  const open = n => [slot(now, 2 + n, 10), slot(now, 3 + n, 14), slot(now, 5 + n, 16)];

  const employers = [
    {
      key: 'diner', username: 'test-diner', email: `diner${TEST_DOMAIN}`,
      profile: { businessName: 'Brightside Diner Group (test)', contactName: 'Dana Diner', phone: '(555) 010-0201', location: 'Downtown Austin, TX', industry: 'Restaurants and cafes', website: 'https://example.test/brightside' },
      listings: [
        listing('a1', 'Crew member', 'downtown', '$16-19/hour', 3, 'live', { shifts: ['weekday-evenings', 'weekends'], highSchool: true, questions: [['evenings', true], ['food-card', false], ['rush', false], ['lift', true]] }, { slots: open(0) }),
        listing('a2', 'Barista', 'congress', '$17-20/hour plus tips', 2, 'live', { shifts: ['weekday-mornings', 'weekends'], highSchool: true, questions: [['rush', false], ['food-card', false]] }, { slots: open(1) }),
        listing('a3', 'Cashier', 'lamar', '$16-18/hour', 1, 'live', { shifts: ['weekday-afternoons', 'weekends'], experience: 'fresh', highSchool: true, questions: [['cash', true], ['stand', false]] }, { slots: open(2) }),
        listing('a4', 'Delivery driver', 'east', '$18-24/hour plus tips', 2, 'live', { shifts: ['weekday-evenings', 'weekends'], radius: 15, questions: [['drivers-license', true], ['transport', true]] }),
        listing('a5', 'Weekend line cook', 'downtown', '$21-24/hour', 1, 'live', { shifts: ['weekends'], experience: 'experienced', questions: [['food-card', true], ['lift', true], ['rush', false]] }, { slots: open(3) }),
        listing('a6', 'Closing host', 'roundrock', '$16-18/hour', 2, 'live', { shifts: ['weekday-evenings'], radius: 25, travelers: true, questions: [['evenings', true]] }),
        listing('a7', 'Dishwasher', 'downtown', '$15-17/hour', 2, 'paused', { shifts: ['weekday-evenings', 'weekends'], experience: 'fresh', highSchool: true, questions: [['stand', true]] }),
        listing('a8', 'Catering server', 'congress', '$18-22/hour', 4, 'paused', { shifts: ['weekends'], questions: [['weekends', true], ['lift', false]] }),
        listing('a9', 'Morning barista (filled)', 'congress', '$17-19/hour', 1, 'closed', { shifts: ['weekday-mornings'], highSchool: true, questions: [['rush', false]] }),
        listing('a10', 'Holiday crew (ended)', 'lamar', '$16-18/hour', 5, 'closed', { shifts: ['open'], experience: 'fresh', highSchool: true, questions: [['evenings', false]] })
      ]
    },
    {
      key: 'metro', username: 'test-metro', email: `metro${TEST_DOMAIN}`,
      profile: { businessName: 'Metro Fulfillment & Retail (test)', contactName: 'Marcus Metro', phone: '(555) 010-0202', location: 'Pflugerville, TX', industry: 'Warehouse and retail', website: 'https://example.test/metro' },
      listings: [
        listing('b1', 'Warehouse picker', 'pflugerville', '$20-24/hour', 5, 'live', { shifts: ['weekday-afternoons', 'overnights'], experience: 'experienced', radius: 25, questions: [['lift', true], ['forklift', false], ['start-soon', true]] }, { slots: open(0) }),
        listing('b2', 'Overnight stocker', 'cedarpark', '$18-21/hour', 3, 'live', { shifts: ['overnights'], experience: 'fresh', questions: [['lift', true], ['stand', false]] }),
        listing('b3', 'Evening stock clerk (ages 16+)', 'roundrock', '$15-17/hour', 2, 'live', { shifts: ['weekday-evenings'], experience: 'fresh', highSchool: true, radius: 15, questions: [['evenings', true], ['lift', false]] }, { slots: open(1) }),
        listing('b4', 'Cashier', 'georgetown', '$16-18/hour', 2, 'live', { shifts: ['weekday-afternoons', 'weekends'], highSchool: true, radius: 25, questions: [['cash', true], ['weekends', false]] }),
        listing('b5', 'Delivery driver', 'north', '$19-25/hour', 3, 'live', { shifts: ['weekday-afternoons', 'weekday-evenings'], experience: 'experienced', radius: 15, questions: [['drivers-license', true], ['transport', true]] }, { slots: open(2) }),
        listing('b6', 'Cafe barista', 'campus', '$17-19/hour', 1, 'live', { shifts: ['weekday-mornings'], highSchool: true, questions: [['rush', false], ['food-card', false]] }),
        listing('b7', 'Forklift operator', 'pflugerville', '$23-28/hour', 2, 'paused', { shifts: ['weekday-mornings', 'weekday-afternoons'], experience: 'experienced', highSchool: false, college: false, questions: [['forklift', true], ['lift', true]] }),
        listing('b8', 'Seasonal gift wrap', 'kyle', '$15-16/hour', 4, 'live', { shifts: ['weekends', 'weekday-evenings'], experience: 'fresh', highSchool: true, radius: 25, questions: [['stand', false]] }),
        listing('b9', 'Returns desk (draft)', 'roundrock', '$16-18/hour', 1, 'draft', { shifts: ['weekday-afternoons'], questions: [['cash', false]] }),
        listing('b10', 'Night picker (filled)', 'pflugerville', '$22-25/hour', 1, 'closed', { shifts: ['overnights'], experience: 'experienced', highSchool: false, questions: [['lift', true]] })
      ]
    }
  ];

  const grid = (days, blocks) => days.flatMap(day => blocks.map(block => `${day}.${block}`));
  const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], WEEKEND = ['Sat', 'Sun'];
  const startSoon = iso(now, 1 * DAY).slice(0, 10);
  const startLater = iso(now, 14 * DAY).slice(0, 10);

  const workers = [
    {
      key: 'grad', username: 'test-grad', email: `grad${TEST_DOMAIN}`, place: PLACES.campus, label: 'College grad',
      profile: { fullName: 'Maya Chen', phone: '(555) 010-0301', location: 'Austin, TX 78705', availability: 'Evenings and weekends', experience: 'Two summers as a cafe barista; recent college graduate.' },
      jobProfile: { availability: [...grid(WEEKDAYS, ['evening']), ...grid(WEEKEND, ['morning', 'afternoon'])], hoursPerWeek: '15-29', near: 10, farOn: false, maxMiles: 40, anyDistance: false, farIf: [], age: '18-plus', education: 'college', workAuth: 'yes', roles: ['food', 'cashier'], level: 'under-1', startDate: startSoon, payFloor: '17', certs: ['food-handler'], transport: 'transit', reference: 'Pat Lee, cafe manager, 555-0111' }
    },
    {
      key: 'hs', username: 'test-highschool', email: `highschool${TEST_DOMAIN}`, place: { text: 'North Austin, TX', lat: 30.3322, lon: -97.7400 }, label: 'High school student (16-17)',
      profile: { fullName: 'Jordan Rivera', phone: '(555) 010-0302', location: 'North Austin, TX', availability: 'After school and weekends', experience: 'No paid jobs yet. Babysitting and school clubs.' },
      jobProfile: { availability: [...grid(['Mon', 'Tue', 'Wed', 'Thu'], ['evening']), ...grid(WEEKEND, ['morning', 'afternoon'])], hoursPerWeek: 'under-15', near: 8, farOn: false, maxMiles: 40, anyDistance: false, farIf: [], age: '16-17', education: 'high-school', workAuth: 'yes', roles: ['food', 'cashier', 'stocking'], level: 'first-job', startDate: startSoon, payFloor: '15', certs: [], transport: 'transit', reference: '' }
    },
    {
      key: 'pro', username: 'test-experienced', email: `experienced${TEST_DOMAIN}`, place: PLACES.north, label: 'Experienced worker',
      profile: { fullName: 'Sam Okafor', phone: '(555) 010-0303', location: 'North Austin, TX', availability: 'Open, any shift', experience: 'Five years in warehouses, forklift certified, clean driving record.' },
      jobProfile: { availability: [...grid(WEEKDAYS, ['morning', 'afternoon', 'evening']), ...grid(WEEKEND, ['morning', 'afternoon']), ...grid(['Sun', 'Mon', 'Tue'], ['overnight'])], hoursPerWeek: '30-plus', near: 15, farOn: false, maxMiles: 40, anyDistance: false, farIf: [], age: '18-plus', education: 'other', workAuth: 'yes', roles: ['warehouse', 'delivery', 'stocking'], level: '3-plus', startDate: startSoon, payFloor: '21-plus', certs: ['forklift', 'drivers-license', 'cpr'], transport: 'car', reference: 'Terri Wu, shift lead, 555-0112' }
    },
    {
      key: 'fresher', username: 'test-fresher', email: `fresher${TEST_DOMAIN}`, place: PLACES.east, label: 'Fresher, profile half done',
      profile: { fullName: 'Priya Nair', phone: '', location: 'East Austin, TX', availability: '', experience: '' },
      jobProfile: { availability: grid(['Sat', 'Sun'], ['morning', 'afternoon']), hoursPerWeek: '', near: 6, farOn: false, maxMiles: 40, anyDistance: false, farIf: [], age: '18-plus', education: 'other', workAuth: '', roles: ['cashier'], level: 'first-job', startDate: '', payFloor: '', certs: [], transport: '', reference: '' }
    },
    {
      key: 'traveler', username: 'test-traveler', email: `traveler${TEST_DOMAIN}`, place: PLACES.sanmarcos, label: 'Open to going farther',
      profile: { fullName: 'Luis Ortiz', phone: '(555) 010-0305', location: 'San Marcos, TX', availability: 'Weekdays, will travel for 30+ hours', experience: 'Three years in retail stocking and delivery.' },
      jobProfile: { availability: [...grid(WEEKDAYS, ['morning', 'afternoon', 'evening']), ...grid(['Sat'], ['morning', 'afternoon'])], hoursPerWeek: '30-plus', near: 10, farOn: true, maxMiles: 50, anyDistance: false, farIf: ['higher-pay', 'more-hours', 'carpool'], age: '18-plus', education: 'other', workAuth: 'yes', roles: ['stocking', 'warehouse', 'delivery'], level: '1-3', startDate: startLater, payFloor: '19', certs: ['drivers-license'], transport: 'car', reference: 'Rosa Diaz, store manager, 555-0113' }
    }
  ];

  const h = hours => iso(now, -hours * 3600000);
  const msg = (from, hoursAgo, text, decision) => ({ from, at: h(hoursAgo), text, ...(decision ? { decision } : {}) });

  // worker, listing, stage, plus answers, messages, interview, createdHoursAgo and which side has an unread message.
  const applications = [
    { worker: 'grad', listing: 'a2', stage: 'applied', answers: { rush: true }, ago: 30 },
    { worker: 'grad', listing: 'a6', stage: 'interview', ago: 80, interview: { slot: slot(now, 3, 15), by: 'employer' }, unread: 'worker',
      messages: [msg('employer', 70, 'Hi Maya, thanks for your interest. We would like to meet you.'), msg('employer', 6, 'We booked you for an interview. Reply here if the time does not work.')] },
    { worker: 'grad', listing: 'a9', stage: 'hired', ago: 300, messages: [msg('employer', 200, 'Good news Maya, you are hired for the morning barista role. Welcome to the team!', 'hired')] },
    { worker: 'grad', listing: 'b6', stage: 'interested', ago: 12 },
    { worker: 'grad', listing: 'a3', stage: 'applied', answers: { cash: true, stand: true }, ago: 52 },
    { worker: 'hs', listing: 'a1', stage: 'applied', answers: { lift: true, rush: true }, ago: 20 },
    { worker: 'hs', listing: 'a3', stage: 'applied', answers: { cash: true, stand: true }, ago: 40, unread: 'employer',
      messages: [msg('employer', 30, 'Hi Jordan, can you work the Saturday shift this week?'), msg('worker', 3, 'Yes, I can do Saturday morning. I am 16, so I need to be done by 5 pm.')] },
    { worker: 'hs', listing: 'a4', stage: 'interested', ago: 9 },
    { worker: 'hs', listing: 'a5', stage: 'interested', ago: 15 },
    { worker: 'hs', listing: 'b8', stage: 'invited', ago: 60, unread: 'worker', messages: [msg('employer', 8, 'Hi Jordan, we would love you to apply for gift wrap. It is easy to learn and weekends work.')] },
    { worker: 'hs', listing: 'b4', stage: 'declined', ago: 90, messages: [msg('employer', 50, 'Thanks for applying, Jordan. We filled this role, but please try again next season.', 'declined')] },
    { worker: 'pro', listing: 'b1', stage: 'applied', answers: { lift: true }, ago: 16 },
    { worker: 'pro', listing: 'b5', stage: 'interview', ago: 70, interview: { slot: slot(now, 4, 14), by: 'worker' },
      messages: [msg('employer', 60, 'Hi Sam, pick any open time for a short interview.'), msg('worker', 20, 'Booked the Thursday slot, thanks.')] },
    { worker: 'pro', listing: 'b10', stage: 'hired', ago: 400, messages: [msg('employer', 300, 'Congratulations Sam, you are hired as night picker!', 'hired')] },
    { worker: 'pro', listing: 'a5', stage: 'applied', answers: { lift: true, rush: true }, ago: 28 },
    { worker: 'pro', listing: 'a4', stage: 'interested', ago: 5 },
    { worker: 'fresher', listing: 'a3', stage: 'applied', answers: { cash: true, stand: true }, ago: 22 },
    { worker: 'fresher', listing: 'a1', stage: 'interested', ago: 10 },
    { worker: 'fresher', listing: 'b2', stage: 'interested', ago: 7 },
    { worker: 'fresher', listing: 'b1', stage: 'interested', ago: 3 },
    { worker: 'traveler', listing: 'b1', stage: 'applied', answers: { lift: true }, ago: 14 },
    { worker: 'traveler', listing: 'b5', stage: 'invited', ago: 25, unread: 'worker', messages: [msg('employer', 5, 'Hi Luis, your delivery experience looks like a good fit. Please apply.')] },
    { worker: 'traveler', listing: 'b8', stage: 'applied', answers: { stand: true }, ago: 11 },
    { worker: 'traveler', listing: 'a6', stage: 'interested', ago: 4 }
  ];

  return { employers, workers, applications };
}
