/* BrandScout AI: research engine.
   Live research: Google Gemini with Google Search grounding (the user's own free key, kept in their browser).
   Cross-check: Wikidata (no key needed) for employees, CEO, founders and LinkedIn IDs. */
const REGIONS = {
  'North America': ['United States', 'Canada', 'Mexico'],
  'Europe': ['United Kingdom', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Sweden', 'Denmark', 'Norway', 'Ireland', 'Switzerland', 'Poland', 'Portugal', 'Belgium', 'Austria', 'Finland'],
  'Asia': ['Japan', 'South Korea', 'China', 'India', 'Indonesia', 'Singapore', 'Thailand', 'Vietnam', 'Philippines', 'Malaysia', 'Pakistan', 'Taiwan', 'Hong Kong'],
  'Middle East': ['United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman', 'Türkiye', 'Egypt', 'Jordan', 'Lebanon'],
  'Australia and New Zealand': ['Australia', 'New Zealand'],
  'Africa': ['Nigeria', 'South Africa', 'Kenya', 'Ghana', 'Morocco', 'Egypt', 'Ethiopia', 'Rwanda'],
  'South America': ['Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru', 'Uruguay'],
  'Global (Worldwide)': []
};
const INDUSTRIES = ['Fashion', 'Beauty', 'Skincare', 'Food and beverages', 'Technology', 'Gaming', 'Lifestyle', 'Travel', 'Fitness', 'Automotive'];
const YOUTH = ['Fashion', 'Beauty', 'Skincare', 'Food and beverages', 'Gaming', 'Lifestyle', 'Fitness', 'Technology'];
const SIGNAL_LABEL = { growth: 'Rapid growth', expansion: 'New markets', launch: 'Product launch', marketing: 'Marketing push', genz: 'Gen Z and millennials', sponsorship: 'Sponsorships and partnerships', funding: 'Funding' };

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];
const PLACEHOLDER = /^(test|sample|example|placeholder|lorem)( |$)|\b(test|sample|example|placeholder|fictional) (brand|company|data)\b/i;

const R = (() => {
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const settings = () => {
    let s = null; try { s = JSON.parse(localStorage.getItem('bs:ai')) || null; } catch (e) {}
    if (s && !MODELS.includes(s.model)) { s.model = DEFAULT_MODEL; try { localStorage.setItem('bs:ai', JSON.stringify(s)); } catch (e) {} } /* moves old gemini-2.5 settings to the new model */
    return s;
  };
  const saveSettings = s => { try { s ? localStorage.setItem('bs:ai', JSON.stringify(s)) : localStorage.removeItem('bs:ai'); } catch (e) {} };
  async function getJSON(url, opts = {}, ms = 90000) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(url, { ...opts, signal: c.signal });
      if (!r.ok) {
        let m = r.status + ' ' + r.statusText; try { let b = await r.json(); if (Array.isArray(b)) b = b[0] || {}; m = (b.error && b.error.message) || m; } catch (_) {}
        if (r.status === 429) m = 'Your free Gemini quota is used up for now (' + m + '). Wait a minute, or try again tomorrow.';
        if ((r.status === 400 || r.status === 401 || r.status === 403) && /API key|API_KEY|permission|unauthenticated/i.test(m)) m = 'The Gemini key was not accepted. Check it in AI settings. (' + m + ')';
        else if (r.status === 404) m = 'Google could not find this AI model or service (' + m + '). Choose the other model in AI settings.';
        throw new Error(m);
      }
      return await r.json();
    } catch (e) { if (e.name === 'AbortError') throw new Error('The request took too long. Please try again.'); throw e; }
    finally { clearTimeout(t); }
  }
  const domain = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; } };

  /* One grounded Gemini call through Google's Interactions API.
     Returns the parsed JSON plus the real sources Google Search returned. */
  async function ask(prompt) {
    const s = settings(); if (!s || !s.key) throw new Error('Add your free Gemini key in AI settings first.');
    const key = String(s.key).trim();
    if (!/^[A-Za-z0-9_\-.]{20,}$/.test(key)) throw new Error('The saved Gemini key does not look right. Paste it again in AI settings.');
    const model = MODELS.includes(s.model) ? s.model : DEFAULT_MODEL;
    const call = body => getJSON('https://generativelanguage.googleapis.com/v1beta/interactions', {
      /* no Api-Revision header: Google's server does not allow it from browsers (CORS) */
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body), referrerPolicy: 'no-referrer', credentials: 'omit'
    });
    const base = { model, input: prompt, tools: [{ type: 'google_search' }] };
    let d;
    try { d = await call({ ...base, store: false, generation_config: { temperature: 0.2 } }); }
    catch (e) {
      /* if Google rejects an optional setting, retry with only the required fields */
      if (/store|generation_config|temperature|unknown name|invalid json payload/i.test(e.message)) d = await call(base); else throw e;
    }
    if (d.status && !/complete|done/i.test(d.status)) throw new Error('The AI did not finish (' + d.status + '). Please try again.');
    const steps = d.steps || d.outputs || [];
    const outs = steps.filter(x => x.type === 'model_output' || x.type === 'text');
    const blocks = outs.flatMap(x => Array.isArray(x.content) ? x.content : x.text ? [x] : []).filter(c => c.type === 'text' || c.text);
    const text = blocks.map(c => c.text || '').join('');
    const seen = new Set(), sources = [];
    const addSrc = (uri, title) => { if (!uri || !/^https?:\/\//.test(uri) || seen.has(uri)) return; seen.add(uri); sources.push({ title: title || domain(uri), uri }); };
    blocks.forEach(c => (c.annotations || []).forEach(a => addSrc(a.url || a.uri, a.title)));
    steps.filter(x => x.type === 'google_search_result').forEach(x => (x.result || []).forEach(r => addSrc(r.url || r.uri, r.title)));
    const queries = steps.filter(x => x.type === 'google_search_call').flatMap(x => (x.arguments && x.arguments.queries) || []);
    if (!text.trim()) throw new Error('The AI sent back an empty answer. Please try again.');
    if (!queries.length && !sources.length) throw new Error('The AI answered without searching Google, so the result was not used. Please try again.');
    let json = null;
    const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
    const raw = fence ? fence[1] : text.slice(Math.min(...['[', '{'].map(ch => { const i = text.indexOf(ch); return i < 0 ? 1e9 : i; })));
    try { json = JSON.parse(raw.trim()); } catch (e) {
      const end = Math.max(raw.lastIndexOf(']'), raw.lastIndexOf('}'));
      try { json = JSON.parse(raw.slice(0, end + 1)); } catch (_) { throw new Error('The AI answer could not be read. Please run the search again.'); }
    }
    return { json, sources, queries };
  }
  /* A fact counts as checked when its link's website is one of the sites Google Search actually returned */
  function check(fact, sources) {
    if (!fact || !fact.url) return fact;
    const same = (d, t) => t && (d === t || d.endsWith('.' + t) || t.endsWith('.' + d));
    const d = domain(fact.url), ok = sources.some(s => same(d, domain(s.uri)) || same(d, (s.title || '').toLowerCase().replace(/^www\./, '')));
    return { ...fact, checked: ok };
  }
  const clean = v => (v == null || v === '' || /^(null|unknown|n\/a|not (found|available))$/i.test(String(v).trim())) ? null : v;

  async function discover({ region, countries, industries, count, exclude }) {
    const where = region === 'Global (Worldwide)' ? 'from anywhere in the world' : 'that operate in or come from ' + (countries.length ? countries.join(', ') : region + ' (' + REGIONS[region].join(', ') + ')');
    const prompt = `Today is ${today()}. You research brands for a company that sells marketing and sponsorship packages at international concerts.
Use Google Search to find ${count} real, currently operating consumer brands ${where}, in these industries: ${industries.join(', ')}.
Pick brands with recent evidence (from the last 18 months) of at least one of: rapid growth, expansion into new markets, new product launches, more marketing activity, targeting Gen Z and millennials, or spending on sponsorships, influencer marketing or partnerships. Prefer fast growing mid sized brands over giant multinationals.${exclude.length ? '\nDo not include: ' + exclude.join(', ') + '.' : ''}
Strict rules: use only facts you found in the search results; every signal needs the URL of the page where you found it and that page's publication date; write null for anything you could not find; never guess names, numbers or links.
Reply with only a JSON array inside \`\`\`json fences, no other text:
[{"name":"","country":"","industry":"one of: ${INDUSTRIES.join(', ')}","website":"https://...","summary":"one sentence on what the brand sells and to whom","signals":[{"type":"growth|expansion|launch|marketing|genz|sponsorship|funding","text":"one short factual sentence","date":"YYYY-MM-DD or YYYY-MM","url":"https://..."}]}]`;
    const { json, sources, queries } = await ask(prompt);
    /* drop anything that looks like sample or placeholder data rather than a real brand */
    const list = (Array.isArray(json) ? json : (json && json.brands) || []).filter(b => b && b.name && !PLACEHOLDER.test(String(b.name).trim())
      && !/(^|\.)(example\.(com|org|net)|test\.com|domain\.com)$/i.test(domain(b.website || '')));
    if (!list.length) throw new Error('The AI did not return any real brands this time. Please try again, or pick more industries.');
    const at = new Date().toISOString();
    return list.map(b => ({
      id: 'b' + Math.random().toString(36).slice(2, 9), name: String(b.name).slice(0, 80), country: clean(b.country), industry: INDUSTRIES.find(i => i.toLowerCase() === String(b.industry || '').toLowerCase()) || clean(b.industry),
      region, website: clean(b.website) && /^https?:\/\//.test(b.website) ? b.website : null, summary: clean(b.summary),
      signals: (b.signals || []).filter(s => s && s.text).slice(0, 8).map(s => check({ type: SIGNAL_LABEL[s.type] ? s.type : 'growth', text: String(s.text).slice(0, 300), date: clean(s.date), url: clean(s.url) && /^https?:\/\//.test(s.url) ? s.url : null }, sources)),
      sources: sources.slice(0, 30), queries, researched: at, profile: null, wikidata: null
    }));
  }

  async function profile(b) {
    const prompt = `Today is ${today()}. Use Google Search to research the brand "${b.name}"${b.website ? ' (' + b.website + ')' : ''}${b.country ? ', ' + b.country : ''}.
Find: the number of employees (with source and date), the CEO, the founders, the person who leads marketing (CMO, VP, head or director of marketing or brand), LinkedIn URLs for the company and for those people, the brand's target audience, recent partnerships or sponsorships (especially music, concerts, festivals, sports, creators and influencers) and recent international expansion.
Strict rules: use only facts found in the search results, each with the URL of the page you found it on and its date; include a LinkedIn URL only if you saw that exact URL in the results; write null when not found; never guess a person's name.
Reply with only JSON inside \`\`\`json fences, no other text:
{"employees":{"value":"number or range","date":"","url":""},"ceo":{"name":"","title":"","url":"","linkedin":null},"founders":[{"name":"","url":"","linkedin":null}],"marketingHead":{"name":"","title":"","url":"","linkedin":null},"companyLinkedin":null,"audience":{"text":"","genz":true,"url":""},"partnerships":[{"text":"","date":"","url":"","music":false}],"expansion":[{"text":"","date":"","url":""}]}`;
    const { json, sources } = await ask(prompt);
    const j = json || {};
    const person = p => p && clean(p.name) ? check({ name: String(p.name).slice(0, 80), title: clean(p.title), url: clean(p.url), linkedin: clean(p.linkedin) && /linkedin\.com\/in\//.test(p.linkedin) ? p.linkedin : null }, sources) : null;
    const facts = a => (Array.isArray(a) ? a : []).filter(x => x && x.text).slice(0, 6).map(x => check({ text: String(x.text).slice(0, 300), date: clean(x.date), url: clean(x.url), music: !!x.music }, sources));
    return {
      employees: j.employees && clean(j.employees.value) ? check({ value: String(j.employees.value), date: clean(j.employees.date), url: clean(j.employees.url) }, sources) : null,
      ceo: person(j.ceo), founders: (j.founders || []).map(person).filter(Boolean).slice(0, 4), marketingHead: person(j.marketingHead),
      companyLinkedin: clean(j.companyLinkedin) && /linkedin\.com\/company\//.test(j.companyLinkedin) ? j.companyLinkedin : null,
      audience: j.audience && clean(j.audience.text) ? check({ text: String(j.audience.text).slice(0, 300), genz: !!j.audience.genz, url: clean(j.audience.url) }, sources) : null,
      partnerships: facts(j.partnerships), expansion: facts(j.expansion), sources: sources.slice(0, 30), researched: new Date().toISOString()
    };
  }

  /* Wikidata cross-check, no key needed */
  async function wikidata(name, website) {
    const s = await getJSON('https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&language=en&type=item&limit=7&search=' + encodeURIComponent(name), {}, 15000);
    const ids = (s.search || []).map(x => x.id); if (!ids.length) return null;
    const e = await getJSON('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims|labels|descriptions&languages=en&ids=' + ids.join('|'), {}, 15000);
    const val = (c, p) => ((c[p] || [])[0] || {}).mainsnak && c[p][0].mainsnak.datavalue ? c[p][0].mainsnak.datavalue.value : null;
    const wd = domain(website || '');
    let best = null, bv = 0;
    for (const id of ids) {
      const ent = e.entities[id]; if (!ent || !ent.claims) continue; const c = ent.claims;
      const site = val(c, 'P856'); const desc = ((ent.descriptions || {}).en || {}).value || '';
      let v = 0; if (site && wd && domain(site) === wd) v += 10; if (/company|brand|business|manufacturer|retailer|startup|developer|publisher|restaurant chain|label/i.test(desc)) v += 3;
      if (c.P1128 || c.P169 || c.P112) v += 2; if (((ent.labels || {}).en || {}).value && ent.labels.en.value.toLowerCase() === name.toLowerCase()) v += 2;
      if (v > bv) { bv = v; best = ent; }
    }
    if (!best || bv < 5) return null;
    const c = best.claims;
    const emp = (c.P1128 || []).map(x => ({ n: x.mainsnak.datavalue && +x.mainsnak.datavalue.value.amount, d: x.qualifiers && x.qualifiers.P585 ? x.qualifiers.P585[0].datavalue.value.time.slice(1, 11) : '' })).filter(x => x.n).sort((a, b) => (b.d || '').localeCompare(a.d || ''))[0] || null;
    const pids = [...(c.P169 || []), ...(c.P112 || [])].map(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id).filter(Boolean).slice(0, 8);
    let people = {};
    if (pids.length) { const pe = await getJSON('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims|labels&languages=en&ids=' + pids.join('|'), {}, 15000);
      Object.values(pe.entities || {}).forEach(p => { people[p.id] = { name: ((p.labels || {}).en || {}).value || p.id, linkedin: val(p.claims || {}, 'P6634') ? 'https://www.linkedin.com/in/' + val(p.claims, 'P6634') : null, url: 'https://www.wikidata.org/wiki/' + p.id }; }); }
    const ppl = p => (c[p] || []).map(x => x.mainsnak.datavalue && people[x.mainsnak.datavalue.value.id]).filter(Boolean);
    const li = val(c, 'P4264');
    return { id: best.id, url: 'https://www.wikidata.org/wiki/' + best.id, website: val(c, 'P856'), employees: emp, ceo: ppl('P169'), founders: ppl('P112'),
      companyLinkedin: li ? 'https://www.linkedin.com/company/' + li : null, retrieved: today() };
  }
  return { discover, profile, wikidata, settings, saveSettings, ask, domain, today };
})();
