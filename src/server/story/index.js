// The employer's story, shown to job seekers on listings and on the employer's own page.
//
//   GET  /api/story                       The signed-in employer's story, with photos (employers only).
//   PUT  /api/story                       Save it (employers only).
//   POST /api/story/draft  { notes, website? }  A first draft from a few lines and/or the employer's website (employers only).
//   GET  /api/employers/stories?ids=a,b   Public stories for those employers (by the employerKey on each listing), without photos (signed-in).
//   GET  /api/employers/:id/story         One employer's public story and business basics (signed-in).
//   GET  /api/employers/:id/photos/:n     A story photo as an image (signed-in).
//
// Job seekers never get the contact name, phone or email, only the business name, place, industry, website and the story.
import { HttpError } from '../auth/index.js';
import { fetchPage } from '../careers-import.js';
import { draftStory, emptyStory, hasStory, validateStory } from '../../shared/story.js';
import { writeWithAi } from './ai.js';
import { employerKey } from './key.js';

const BODY_LIMIT = 700_000; // three photos of up to 180 KB each, as text, plus the words

const decode = text => text.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
/** The words on a business's own website that say who they are: description, headings and the first paragraphs. */
export function siteText(html) {
  const meta = [...html.matchAll(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*>/gi)]
    .map(tag => (tag[0].match(/content=["']([^"']*)["']/i) || [])[1]).filter(Boolean).map(decode);
  const clean = html.replace(/<(script|style|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ');
  const pick = tag => [...clean.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))].map(match => decode(match[1])).filter(item => item.length > 20);
  return [...new Set([...meta, ...pick('h1'), ...pick('h2'), ...pick('p').slice(0, 6)])].join(' ').slice(0, 1500);
}

export const publicStory = user => {
  const story = { ...emptyStory(), ...(user.story || {}) };
  const { photos, ...rest } = story;
  return { ...rest, photoCount: photos.length };
};
const publicEmployer = user => ({ id: employerKey(user.id), businessName: user.profile.businessName, location: user.profile.location, industry: user.profile.industry || '', website: user.profile.website || '' });

export function createStory({ auth, log = () => {}, env = process.env, fetchImpl = fetch, getPage = fetchPage }) {
  async function signedIn(req) {
    const user = await auth.currentUser(req);
    if (!user) throw new HttpError(401, 'Sign in first.');
    return user;
  }
  async function employer(req) {
    const user = await signedIn(req);
    if (user.role !== 'employer') throw new HttpError(403, 'Only hiring accounts have a story to write.');
    return user;
  }
  async function employerById(key) {
    const user = (await auth.store.listUsers(item => item.role === 'employer' && employerKey(item.id) === key))[0];
    if (!user) throw new HttpError(404, 'Employer not found.');
    return user;
  }

  const routes = {
    'GET /api/story': async (req, res) => {
      const user = await employer(req);
      auth.json(res, 200, { story: { ...emptyStory(), ...(user.story || {}) } });
    },

    'PUT /api/story': async (req, res) => {
      const user = await employer(req);
      const body = await auth.readJson(req, { limit: BODY_LIMIT });
      const { story, error } = validateStory(body.story);
      if (error) throw new HttpError(400, error);
      await auth.store.updateStory(user.id, story);
      auth.json(res, 200, { story });
    },

    'POST /api/story/draft': async (req, res) => {
      const user = await employer(req);
      const body = await auth.readJson(req);
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 2000) : '';
      const website = typeof body.website === 'string' ? body.website.trim() : '';
      let site = '';
      let siteNote = '';
      if (website) {
        try { site = siteText((await getPage(website)).html); if (!site) siteNote = 'We opened your website but found no description to use.'; }
        catch (error) { siteNote = `We could not read your website (${error.message.replace(/\.$/, '')}). The draft uses what you wrote.`; }
      }
      if (!notes && !site) throw new HttpError(400, siteNote || 'Tell us a little about your place first, in a line or two.');
      const business = { ...user.profile };
      const base = draftStory(notes, business, site);
      let ai = false;
      let draft = base;
      try {
        const written = await writeWithAi({ notes, site, business }, { env, fetchImpl });
        if (written) { draft = { ...base, ...written, found: base.found }; ai = true; }
      } catch (error) { log(`story: AI writer failed, used the plain draft: ${error.message}`); }
      const { found, ...story } = draft;
      auth.json(res, 200, { story: { ...emptyStory(), ...story, photos: [] }, found, ai, siteNote });
    },

    'GET /api/employers/stories': async (req, res, url) => {
      await signedIn(req);
      const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 100);
      const stories = {};
      for (const user of await auth.store.listUsers(item => item.role === 'employer' && ids.includes(employerKey(item.id)))) if (hasStory(user.story)) stories[employerKey(user.id)] = publicStory(user);
      auth.json(res, 200, { stories });
    }
  };

  async function handle(req, res, url) {
    const route = routes[`${req.method} ${url.pathname}`];
    const one = req.method === 'GET' && url.pathname.match(/^\/api\/employers\/([\w-]+)\/(story|photos\/(\d))$/);
    if (!route && !one) return false;
    try {
      if (route) await route(req, res, url);
      else {
        await signedIn(req);
        const user = await employerById(one[1]);
        if (one[2] === 'story') auth.json(res, 200, { employer: publicEmployer(user), story: publicStory(user) });
        else {
          const photo = user.story?.photos?.[Number(one[3])];
          if (!photo) throw new HttpError(404, 'No such photo.');
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff' });
          res.end(Buffer.from(photo.split(',')[1], 'base64'));
        }
      }
    } catch (error) {
      if (error instanceof HttpError) auth.json(res, error.status, { error: error.message });
      else { log(`Story error: ${error.stack || error.message}`); auth.json(res, 500, { error: 'Something went wrong. Try again.' }); }
    }
    return true;
  }

  return { handle };
}
