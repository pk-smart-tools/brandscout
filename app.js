/* BrandScout AI: dashboard, scoring, saving and export */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safe = u => (u && /^https?:\/\//i.test(u)) ? u : null;
const NA = '<span class="na">Not found in sources</span>';
const SIZES = ['1 to 50', '51 to 200', '201 to 1,000', '1,001 to 5,000', '5,001 to 20,000', 'Over 20,000', 'Unknown'];
const MUSIC = /concert|music|festival|tour|artist|singer|band|gig|live nation|coachella|rapper|k-?pop|dj\b|album/i;

const App = (() => {
  let brands = [];
  try { brands = JSON.parse(localStorage.getItem('bs:brands')) || []; } catch (e) {}
  const store = () => { try { localStorage.setItem('bs:brands', JSON.stringify(brands)); } catch (e) { status('Browser storage is full. Remove some brands.', 'err'); } };
  const status = (t, cls) => { const s = $('#status'); s.innerHTML = t; s.className = 'status ' + (cls || ''); };
  const find = id => brands.find(b => b.id === id);

  /* ---------- facts ---------- */
  function employees(b) {
    const p = b.profile && b.profile.employees, w = b.wikidata && b.wikidata.employees;
    if (p) { const n = parseEmp(p.value); if (n) return { n, text: p.value, date: p.date, url: p.url, checked: p.checked, from: 'web' }; }
    if (w) return { n: w.n, text: w.n.toLocaleString('en'), date: w.d, url: b.wikidata.url, checked: true, from: 'Wikidata' };
    return null;
  }
  function parseEmp(v) {
    const nums = String(v).replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d),(\d{3})/g, '$1$2').match(/\d+(\.\d+)?\s*(k|thousand)?/gi);
    if (!nums) return 0;
    const vals = nums.map(x => parseFloat(x) * (/k|thousand/i.test(x) ? 1000 : 1)).filter(n => n > 0 && n < 5e6);
    if (!vals.length) return 0;
    return Math.round(vals.length > 1 ? (vals[0] + vals[1]) / 2 : vals[0]);
  }
  function sizeBand(b) {
    const e = employees(b); if (!e) return 'Unknown'; const n = e.n;
    return n <= 50 ? SIZES[0] : n <= 200 ? SIZES[1] : n <= 1000 ? SIZES[2] : n <= 5000 ? SIZES[3] : n <= 20000 ? SIZES[4] : SIZES[5];
  }
  /* all dated, linked evidence for a brand */
  function evidence(b) {
    const out = (b.signals || []).filter(s => s.url).map(s => ({ ...s, kind: s.type }));
    const p = b.profile;
    if (p) {
      (p.partnerships || []).filter(x => x.url).forEach(x => out.push({ ...x, kind: 'sponsorship' }));
      (p.expansion || []).filter(x => x.url).forEach(x => out.push({ ...x, kind: 'expansion' }));
      if (p.audience && p.audience.genz && p.audience.url) out.push({ ...p.audience, kind: 'genz' });
    }
    return out;
  }
  const monthsAgo = d => { if (!d) return null; const t = Date.parse(d.length === 7 ? d + '-01' : d.length === 4 ? d + '-06-30' : d); return isNaN(t) ? null : (Date.now() - t) / 2.63e9; };

  /* ---------- score out of 10, every point explained ---------- */
  function score(b) {
    const ev = evidence(b), has = k => ev.filter(x => x.kind === k), parts = [];
    const ind = b.industry || '';
    const youth = /Gaming|Beauty|Fashion|Skincare|Fitness|Lifestyle|Food/i.test(ind) ? 1.5 : /Technology/i.test(ind) ? 1 : /Travel|Automotive/i.test(ind) ? 0.75 : 0.5;
    parts.push({ label: 'Industry appeal to concert audiences', pts: youth, max: 1.5, why: ind ? ind + (youth >= 1.5 ? ' is a core youth category at concerts.' : ' has moderate overlap with concert audiences.') : 'Industry unknown.' });
    const gz = has('genz');
    parts.push({ label: 'Targets Gen Z and millennials', pts: gz.length ? 1.5 : 0, max: 1.5, why: gz.length ? gz[0].text : 'No sourced evidence found yet.' });
    const sp = has('sponsorship'), music = sp.filter(x => x.music || MUSIC.test(x.text));
    parts.push({ label: 'Sponsorships, influencers and partnerships', pts: (sp.length ? 1.5 : 0) + (music.length ? 1 : 0), max: 2.5, why: music.length ? 'Has music or live event partnerships: ' + music[0].text : sp.length ? sp[0].text : 'No sourced partnership activity found yet.' });
    const gr = [...has('growth'), ...has('expansion'), ...has('funding')];
    parts.push({ label: 'Growth and expansion', pts: gr.length >= 2 ? 1.5 : gr.length ? 1 : 0, max: 1.5, why: gr.length ? gr.length + ' sourced growth item' + (gr.length > 1 ? 's' : '') + '. ' + gr[0].text : 'No sourced growth news found.' });
    const lm = [...has('launch'), ...has('marketing')];
    parts.push({ label: 'Launches and rising marketing activity', pts: lm.length ? 1 : 0, max: 1, why: lm.length ? lm[0].text : 'No sourced launches or campaigns found.' });
    const ages = ev.map(x => monthsAgo(x.date)).filter(x => x != null && x >= -1);
    const newest = ages.length ? Math.min(...ages) : null;
    parts.push({ label: 'How recent the news is', pts: newest == null ? 0 : newest <= 6 ? 1 : newest <= 12 ? 0.5 : 0, max: 1, why: newest == null ? 'No dated evidence.' : 'Newest sourced item is about ' + Math.max(0, Math.round(newest)) + ' month' + (Math.round(newest) === 1 ? '' : 's') + ' old.' });
    const e = employees(b);
    const sz = !e ? 0 : e.n < 50 ? 0.4 : e.n <= 5000 ? 1 : e.n <= 20000 ? 0.6 : 0.3;
    parts.push({ label: 'Company size', pts: sz, max: 1, why: !e ? 'Employee count not found, so no points given.' : e.n.toLocaleString('en') + ' employees. ' + (e.n < 50 ? 'Small budget for sponsorships.' : e.n <= 5000 ? 'Growing mid sized brand, usually open to new partnerships.' : e.n <= 20000 ? 'Large brand, may already have agency partners.' : 'Very large brand, harder to reach, often locked into agencies.') });
    const total = Math.round(parts.reduce((a, p) => a + p.pts, 0) * 10) / 10;
    const low = s => s.charAt(0).toLowerCase() + s.slice(1);
    const strong = parts.filter(p => p.pts >= p.max * 0.99 && p.max >= 1).map(p => low(p.label));
    const weak = parts.filter(p => p.pts === 0).map(p => low(p.label));
    const summary = (total >= 7.5 ? 'Strong fit. ' : total >= 5 ? 'Good fit. ' : total >= 3 ? 'Possible fit. ' : 'Weak fit so far. ') +
      (strong.length ? 'Strengths: ' + strong.join(', ') + '. ' : '') + (weak.length ? 'Missing or unproven: ' + weak.join(', ') + '.' : '');
    return { total, parts, summary };
  }

  /* ---------- search form ---------- */
  function buildForm() {
    $('#f-region').innerHTML = Object.keys(REGIONS).map(r => `<option>${esc(r)}</option>`).join('');
    $('#f-ind').innerHTML = INDUSTRIES.map(i => `<label class="chip"><input type="checkbox" value="${esc(i)}" checked>${esc(i)}</label>`).join('');
    const countries = () => {
      const r = $('#f-region').value, list = REGIONS[r] || [];
      $('#c-box').hidden = !list.length;
      $('#f-countries').innerHTML = list.map(c => `<label class="chip"><input type="checkbox" value="${esc(c)}">${esc(c)}</label>`).join('');
    };
    $('#f-region').onchange = countries; countries();
    $('#search').onsubmit = e => { e.preventDefault(); run(); };
  }
  const picked = sel => [...document.querySelectorAll(sel + ' input:checked')].map(i => i.value);

  let busy = false;
  async function run() {
    if (busy) return;
    if (!R.settings() || !R.settings().key) { status('Add your free Gemini key first.', 'err'); openAI(); return; }
    const region = $('#f-region').value, countries = picked('#f-countries'), industries = picked('#f-ind'), count = +$('#f-count').value;
    if (!industries.length) { status('Pick at least one industry.', 'err'); return; }
    busy = true; $('#go').disabled = true;
    const where = countries.length ? countries.join(', ') : region;
    try {
      status(`<span class="spin"></span> Searching Google for growing brands in ${esc(where)}. This takes about 30 to 60 seconds.`);
      const exclude = brands.map(b => b.name).slice(-60);
      const found = await R.discover({ region, countries, industries, count, exclude });
      const fresh = found.filter(f => !brands.some(b => b.name.toLowerCase() === f.name.toLowerCase()));
      if (!fresh.length) { status('No new brands found this time. Try other industries or countries.', 'err'); return; }
      brands.push(...fresh); store(); renderFilters(); render();
      for (let i = 0; i < fresh.length; i++) {
        status(`<span class="spin"></span> Found ${fresh.length} brands. Researching company size and decision makers: ${i + 1} of ${fresh.length} (${esc(fresh[i].name)}).`);
        const ok = await deepen(fresh[i], true);
        if (ok === 'quota') { status(`Research stopped at ${esc(fresh[i].name)} because the free Gemini limit was reached. Open any brand later and click "Research people" to finish it.`, 'err'); return; }
        await new Promise(r => setTimeout(r, 1200));
      }
      status(`Done. ${fresh.length} new brand${fresh.length > 1 ? 's' : ''} added to your dashboard.`, 'ok');
    } catch (e) { status(esc(e.message), 'err'); }
    finally { busy = false; $('#go').disabled = false; }
  }

  async function deepen(b, quiet) {
    let quota = false;
    const tasks = [
      R.profile(b).then(p => { b.profile = p; }).catch(e => { if (/quota|429/i.test(e.message)) quota = true; b.profileError = e.message; }),
      R.wikidata(b.name, b.website).catch(() => null)
        .then(w => w || new Promise(r => setTimeout(r, 2500)).then(() => R.wikidata(b.name, b.website)).catch(() => null))
        .then(w => { b.wikidata = w; })
    ];
    await Promise.all(tasks);
    if (b.profile) delete b.profileError;
    store(); render(); if (dlgId === b.id) openBrand(b.id);
    if (!quiet && b.profileError) alert(b.profileError);
    return quota ? 'quota' : true;
  }

  /* ---------- dashboard ---------- */
  function renderFilters() {
    const keep = id => $(id).value;
    const fill = (id, label, vals) => { const v = keep(id); $(id).innerHTML = `<option value="">${label}</option>` + vals.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join(''); };
    const uniq = f => [...new Set(brands.map(f).filter(Boolean))].sort();
    fill('#x-region', 'All regions', uniq(b => b.region));
    fill('#x-country', 'All countries', uniq(b => b.country));
    fill('#x-ind', 'All industries', uniq(b => b.industry));
    fill('#x-size', 'Any size', SIZES.filter(s => brands.some(b => sizeBand(b) === s)));
  }
  function filtered() {
    const q = $('#q').value.trim().toLowerCase(), r = $('#x-region').value, c = $('#x-country').value, i = $('#x-ind').value, s = $('#x-size').value, min = +$('#x-score').value, sv = $('#x-saved').checked;
    return brands.filter(b => (!q || (b.name + ' ' + (b.summary || '')).toLowerCase().includes(q)) && (!r || b.region === r) && (!c || b.country === c) && (!i || b.industry === i) && (!s || sizeBand(b) === s) && score(b).total >= min && (!sv || b.saved))
      .sort((a, b) => (b.saved - a.saved) || score(b).total - score(a).total);
  }
  const cls = t => t >= 7 ? 's-hi' : t >= 4.5 ? 's-mid' : 's-lo';
  const logo = b => { const d = b.website && R.domain(b.website); return d ? `<img class="logo" alt="" loading="lazy" src="https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(d)}">` : '<span class="logo"></span>'; };
  function render() {
    const list = filtered();
    $('#stats').innerHTML = brands.length ? `<div class="stat"><b>${brands.length}</b>brands</div><div class="stat"><b>${brands.filter(b => b.saved).length}</b>saved</div><div class="stat"><b>${brands.filter(b => score(b).total >= 7).length}</b>score 7 or more</div><div class="stat"><b>${list.length}</b>shown</div>` : '';
    if (!brands.length) {
      $('#list').innerHTML = `<div class="empty"><h3>No brands yet</h3><p>${R.settings() && R.settings().key ? 'Pick a region and industries above, then click Find brands.' : 'Step 1: click <b>AI settings</b> and add your free Gemini key. Step 2: pick a region and click Find brands.'}</p></div>`;
      return;
    }
    if (!list.length) { $('#list').innerHTML = '<div class="empty"><h3>No brands match these filters</h3></div>'; return; }
    $('#list').innerHTML = list.map(b => {
      const sc = score(b), e = employees(b), kinds = [...new Set(evidence(b).map(x => x.kind))];
      const lead = (b.profile && b.profile.ceo) || (b.profile && b.profile.founders && b.profile.founders[0]) || (b.wikidata && (b.wikidata.ceo[0] || b.wikidata.founders[0]));
      return `<article class="b">
        <div class="b-top">${logo(b)}<div><h3>${esc(b.name)}</h3><div class="meta">${esc(b.industry || 'Industry unknown')} · ${esc(b.country || 'Country unknown')}</div></div>
          <div class="score ${cls(sc.total)}" title="Partnership suitability out of 10">${sc.total}<small>/10</small></div></div>
        <p>${esc(b.summary || '')}</p>
        <div class="tags">${kinds.map(k => `<span class="tag${k === 'sponsorship' || k === 'genz' ? ' hot' : ''}">${esc(SIGNAL_LABEL[k] || k)}</span>`).join('')}</div>
        <p class="src">${e ? esc(e.n.toLocaleString('en')) + ' employees' : 'Size unknown'} · ${lead ? 'Leader: ' + esc(lead.name) : b.profile ? 'Leader not found in sources' : b.profileError ? 'People research not finished' : '<span class="spin"></span> researching people'}</p>
        <div class="foot-row"><button class="btn sm primary" data-open="${b.id}">View details</button><button class="btn sm${b.saved ? ' saved' : ''}" data-save="${b.id}">${b.saved ? 'Saved' : 'Save'}</button>${safe(b.website) ? `<a class="btn sm ghost" href="${esc(b.website)}" target="_blank" rel="noopener">Website</a>` : ''}</div>
      </article>`;
    }).join('');
  }

  /* ---------- brand detail ---------- */
  let dlgId = null;
  function src(f, label) {
    if (!f) return '';
    const u = safe(f.url);
    const v = f.checked === true ? '<span class="v-ok" title="This website appeared in Google search results">Verified in search</span>' : u ? '<span class="v-warn" title="The AI gave this link but Google did not return it. Open it to check.">Check this link</span>' : '';
    return `<div class="src">${label || 'Source'}: ${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(R.domain(u) || 'link')}</a>` : 'no link given'}${f.date ? ', dated ' + esc(f.date) : ', date not given'}${v ? ' · ' + v : ''}</div>`;
  }
  const liSearch = (b, role) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(b.name + ' ' + role)}`;
  function person(b, p, role, wdList) {
    let h = '';
    if (p) {
      h += `<b>${esc(p.name)}</b>${p.title ? ', ' + esc(p.title) : ''}${src(p)}`;
      h += p.linkedin && safe(p.linkedin) ? `<div><a href="${esc(p.linkedin)}" target="_blank" rel="noopener">LinkedIn profile</a></div>` : `<div class="src">LinkedIn profile not found in sources. <a href="${liSearch(b, p.name)}" target="_blank" rel="noopener">Search LinkedIn</a></div>`;
    } else h += `${NA}<div class="src"><a href="${liSearch(b, role)}" target="_blank" rel="noopener">Search LinkedIn for the ${esc(role.toLowerCase())}</a></div>`;
    (wdList || []).forEach(w => { if (!p || w.name.toLowerCase() !== p.name.toLowerCase()) h += `<div class="src">Wikidata lists: <b>${esc(w.name)}</b> (<a href="${esc(w.url)}" target="_blank" rel="noopener">Wikidata</a>)${w.linkedin ? ` · <a href="${esc(w.linkedin)}" target="_blank" rel="noopener">LinkedIn</a>` : ''}</div>`; else if (w.linkedin && !p.linkedin) h += `<div class="src">LinkedIn from Wikidata: <a href="${esc(w.linkedin)}" target="_blank" rel="noopener">profile</a></div>`; });
    return h;
  }
  function items(list) {
    if (!list.length) return `<p>${NA}</p>`;
    return '<ul class="sig">' + list.map(x => `<li>${x.kind || x.type ? `<b>${esc(SIGNAL_LABEL[x.kind || x.type] || '')}.</b> ` : ''}${esc(x.text)}${src(x)}</li>`).join('') + '</ul>';
  }
  function openBrand(id) {
    const b = find(id); if (!b) return; dlgId = id;
    const p = b.profile || {}, w = b.wikidata, sc = score(b), e = employees(b);
    const growth = (b.signals || []).filter(s => s.type !== 'sponsorship').concat((p.expansion || []).map(x => ({ ...x, kind: 'expansion' })));
    const partners = (b.signals || []).filter(s => s.type === 'sponsorship').concat((p.partnerships || []).map(x => ({ ...x, kind: 'sponsorship' })));
    const compLi = p.companyLinkedin || (w && w.companyLinkedin);
    const allSrc = [...(b.sources || []), ...(p.sources || [])].filter((s, i, a) => a.findIndex(t => t.uri === s.uri) === i);
    $('#brand-body').innerHTML = `
      <div class="bd-head">${logo(b)}<div><h2>${esc(b.name)}</h2><div class="src">${esc(b.industry || 'Industry unknown')} · ${esc(b.country || 'Country unknown')} · ${esc(b.region)}</div></div>
        <div class="score ${cls(sc.total)}" style="margin-left:auto">${sc.total}<small>/10</small></div>
        <button class="btn sm x" data-close aria-label="Close">Close</button></div>
      ${b.summary ? `<p>${esc(b.summary)}</p>` : ''}
      <div class="actions" style="margin-top:0"><button class="btn sm${b.saved ? ' saved' : ''}" data-save="${b.id}">${b.saved ? 'Saved' : 'Save brand'}</button>
        <button class="btn sm" data-deep="${b.id}">${b.profile ? 'Research again' : 'Research people'}</button>
        <button class="btn sm ghost" data-del="${b.id}">Remove</button></div>
      ${b.profileError && !b.profile ? `<p class="status err">People research did not finish: ${esc(b.profileError)}</p>` : ''}
      <h3>Company</h3>
      <div class="grid2">
        <div class="fact"><h4>Website</h4>${safe(b.website) ? `<a href="${esc(b.website)}" target="_blank" rel="noopener">${esc(R.domain(b.website))}</a>` : NA}</div>
        <div class="fact"><h4>Country and industry</h4>${esc(b.country || 'Country not found')} · ${esc(b.industry || 'Industry not found')}</div>
        <div class="fact"><h4>Company size</h4>${e ? `<b>${esc(e.text)}</b> employees (${esc(sizeBand(b))})` : NA}${e && e.from === 'web' ? src(p.employees) : ''}${w && w.employees ? `<div class="src">Wikidata: ${w.employees.n.toLocaleString('en')} employees${w.employees.d ? ' as of ' + esc(w.employees.d) : ''} (<a href="${esc(w.url)}" target="_blank" rel="noopener">Wikidata</a>)</div>` : ''}</div>
        <div class="fact"><h4>Company LinkedIn</h4>${compLi && safe(compLi) ? `<a href="${esc(compLi)}" target="_blank" rel="noopener">LinkedIn page</a>` : `${NA} <a class="src" href="https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(b.name)}" target="_blank" rel="noopener">Search LinkedIn</a>`}</div>
      </div>
      <h3>Decision makers</h3>
      ${!b.profile ? `<p class="src">${b.profileError ? 'Not researched yet. Click "Research people".' : '<span class="spin"></span> Researching people now.'}</p>` : ''}
      <div class="grid2">
        <div class="fact"><h4>CEO</h4>${b.profile ? person(b, p.ceo, 'CEO', w && w.ceo) : (w && w.ceo.length ? person(b, null, 'CEO', w.ceo) : '')}</div>
        <div class="fact"><h4>Founders</h4>${b.profile ? (p.founders.length ? p.founders.map(f => person(b, f, 'founder')).join('<hr style="border:0;border-top:1px solid var(--line)">') : person(b, null, 'founder', w && w.founders)) : ''}</div>
        <div class="fact"><h4>Marketing head</h4>${b.profile ? person(b, p.marketingHead, 'Head of marketing') : ''}</div>
        <div class="fact"><h4>Target audience</h4>${p.audience ? esc(p.audience.text) + src(p.audience) : b.profile ? NA : ''}</div>
      </div>
      <h3>Recent growth activities</h3>${items(growth)}
      <h3>Sponsorships, influencers and partnerships</h3>${items(partners)}
      <h3>Partnership suitability: ${sc.total} out of 10</h3>
      <div class="why"><p style="margin-top:0">${esc(sc.summary)}</p><table>${sc.parts.map(x => `<tr><td><b>${esc(x.label)}</b><br><span class="src">${esc(x.why)}</span></td><td>${x.pts} / ${x.max}</td></tr>`).join('')}</table></div>
      <h3>Sources</h3>
      <p class="src">Researched on ${esc(new Date(b.researched).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}${p.researched ? ', people on ' + esc(new Date(p.researched).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) : ''}. Pages returned by Google Search:</p>
      ${allSrc.length ? `<ol class="srcs">${allSrc.map(s => `<li><a href="${esc(s.uri)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ol>` : `<p>${NA}</p>`}
      ${w ? `<p class="src">Also checked on <a href="${esc(w.url)}" target="_blank" rel="noopener">Wikidata</a> on ${esc(w.retrieved)}.</p>` : '<p class="src">Not listed on Wikidata, or not matched to the same website.</p>'}
      ${(b.queries || []).length ? `<p class="src">Google searches used: ${b.queries.map(q => `<a href="https://www.google.com/search?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">${esc(q)}</a>`).join(', ')}</p>` : ''}`;
    const d = $('#dlg-brand'); if (!d.open) d.showModal();
  }

  /* ---------- export ---------- */
  function rows(list) {
    const fmt = x => `${x.date || 'no date'}: ${x.text}${x.url ? ' (' + x.url + ')' : ''}`;
    return list.map(b => {
      const p = b.profile || {}, w = b.wikidata, e = employees(b), sc = score(b);
      const ceo = p.ceo || (w && w.ceo[0]), mh = p.marketingHead;
      const nf = b.profile ? 'Not found in sources' : 'Not researched yet';
      return {
        'Brand': b.name, 'Score (out of 10)': sc.total, 'Score explanation': sc.summary + ' ' + sc.parts.map(x => x.label + ' ' + x.pts + '/' + x.max).join('; '),
        'Region': b.region, 'Country': b.country || 'Not found in sources', 'Industry': b.industry || 'Not found in sources', 'Website': b.website || 'Not found in sources',
        'Employees': e ? e.text : nf, 'Size band': sizeBand(b), 'Employees source': e ? (e.url || '') : '', 'Employees date': e ? (e.date || 'date not given') : '',
        'CEO': ceo ? ceo.name : nf, 'CEO source': ceo ? (ceo.url || '') : '', 'CEO LinkedIn': ceo && ceo.linkedin ? ceo.linkedin : 'Not found in sources',
        'Founders': (p.founders && p.founders.length ? p.founders : (w ? w.founders : [])).map(f => f.name).join(', ') || nf,
        'Marketing head': mh ? mh.name + (mh.title ? ', ' + mh.title : '') : nf, 'Marketing head source': mh ? (mh.url || '') : '', 'Marketing head LinkedIn': mh && mh.linkedin ? mh.linkedin : 'Not found in sources',
        'Company LinkedIn': p.companyLinkedin || (w && w.companyLinkedin) || 'Not found in sources',
        'Target audience': p.audience ? p.audience.text : nf,
        'Recent growth activities': (b.signals || []).filter(s => s.type !== 'sponsorship').concat(p.expansion || []).map(fmt).join('\n') || 'Not found in sources',
        'Sponsorships and partnerships': (b.signals || []).filter(s => s.type === 'sponsorship').concat(p.partnerships || []).map(fmt).join('\n') || 'Not found in sources',
        'Saved': b.saved ? 'Yes' : 'No', 'Researched on': (b.researched || '').slice(0, 10)
      };
    });
  }
  function sourceRows(list) {
    const out = [];
    list.forEach(b => {
      const p = b.profile || {};
      const add = (type, f, text) => f && out.push({ Brand: b.name, Type: type, Fact: text || f.text || f.name || f.value, Date: f.date || 'date not given', Link: f.url || 'no link given', Check: f.checked ? 'Verified in Google results' : f.url ? 'Check this link' : '' });
      (b.signals || []).forEach(s => add(SIGNAL_LABEL[s.type] || s.type, s));
      (p.partnerships || []).forEach(s => add('Partnership', s)); (p.expansion || []).forEach(s => add('Expansion', s));
      add('Employees', p.employees, p.employees && p.employees.value + ' employees'); add('CEO', p.ceo); add('Marketing head', p.marketingHead); (p.founders || []).forEach(f => add('Founder', f)); add('Audience', p.audience);
      if (b.wikidata) out.push({ Brand: b.name, Type: 'Wikidata record', Fact: 'Company record', Date: b.wikidata.retrieved, Link: b.wikidata.url, Check: 'Open database' });
      [...(b.sources || []), ...(p.sources || [])].forEach(s => out.push({ Brand: b.name, Type: 'Google search result', Fact: s.title, Date: (b.researched || '').slice(0, 10), Link: s.uri, Check: '' }));
    });
    return out;
  }
  function exportXlsx() {
    const list = filtered();
    if (!list.length) { alert('There are no brands to export. Change the filters or run a search first.'); return; }
    const name = 'BrandScout_' + R.today();
    if (window.XLSX) {
      const wb = XLSX.utils.book_new();
      const a = XLSX.utils.json_to_sheet(rows(list)); a['!cols'] = Object.keys(rows(list)[0]).map(k => ({ wch: /growth|Sponsor|explanation/i.test(k) ? 60 : /LinkedIn|source|Website/i.test(k) ? 34 : 18 }));
      XLSX.utils.book_append_sheet(wb, a, 'Brands');
      const s = XLSX.utils.json_to_sheet(sourceRows(list)); s['!cols'] = [{ wch: 22 }, { wch: 22 }, { wch: 60 }, { wch: 14 }, { wch: 50 }, { wch: 24 }];
      XLSX.utils.book_append_sheet(wb, s, 'Sources');
      XLSX.writeFile(wb, name + '.xlsx');
    } else {
      const r = rows(list), keys = Object.keys(r[0]);
      const csv = [keys, ...r.map(x => keys.map(k => x[k]))].map(l => l.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([String.fromCharCode(65279) + csv], { type: 'text/csv' })); a.download = name + '.csv'; a.click();
    }
  }

  /* ---------- AI settings ---------- */
  function openAI() {
    const s = R.settings() || {}; $('#ai-key').value = s.key || ''; $('#ai-model').value = MODELS.includes(s.model) ? s.model : DEFAULT_MODEL; $('#ai-msg').textContent = s.key ? 'A key is saved.' : ''; $('#dlg-ai').showModal();
  }
  function wireAI() {
    $('#open-ai').onclick = openAI;
    const msg = (t, c) => { $('#ai-msg').textContent = t; $('#ai-msg').className = 'status ' + (c || ''); };
    /* removes spaces, quotes or a "key=" label that can come along when a key is pasted */
    const readKey = () => { const k = $('#ai-key').value.replace(/^\s*(GEMINI_API_KEY|key)\s*[=:]\s*/i, '').replace(/^["'\s]+|["'\s]+$/g, ''); $('#ai-key').value = k; return k; };
    const keyOk = k => { if (!k) { msg('Paste a key first.', 'err'); return false; } if (!/^[A-Za-z0-9_\-.]{20,}$/.test(k)) { msg('This does not look like a Gemini key. Copy it again from Google AI Studio.', 'err'); return false; } return true; };
    $('#ai-save').onclick = () => { const k = readKey(); if (!keyOk(k)) return; R.saveSettings({ key: k, model: $('#ai-model').value }); msg('Saved.', 'ok'); render(); setTimeout(() => $('#dlg-ai').close(), 600); };
    $('#ai-remove').onclick = () => { R.saveSettings(null); $('#ai-key').value = ''; msg('Key removed from this browser.', 'ok'); render(); };
    $('#ai-test').onclick = async () => {
      const k = readKey(); if (!keyOk(k)) return;
      const old = R.settings(); R.saveSettings({ key: k, model: $('#ai-model').value }); msg('Testing...');
      try { const r = await R.ask('Use Google Search to find the official website of the brand Gymshark. Reply only with JSON in ```json fences: {"website":""}'); msg('The key works. Google Search returned ' + r.sources.length + ' sources. Click Save.', 'ok'); }
      catch (e) { msg(e.message, 'err'); }
      finally { old ? R.saveSettings(old) : R.saveSettings(null); }
    };
  }

  /* ---------- events ---------- */
  function wire() {
    ['#q', '#x-region', '#x-country', '#x-ind', '#x-size', '#x-score', '#x-saved'].forEach(s => $(s).addEventListener('input', render));
    document.addEventListener('click', ev => {
      const t = ev.target.closest('[data-open],[data-save],[data-deep],[data-del],[data-close]'); if (!t) return;
      if (t.dataset.open) openBrand(t.dataset.open);
      if (t.dataset.save) { const b = find(t.dataset.save); b.saved = !b.saved; store(); render(); if (dlgId === b.id && $('#dlg-brand').open) openBrand(b.id); }
      if (t.dataset.deep) { const b = find(t.dataset.deep); if (!R.settings()) { openAI(); return; } b.profile = null; delete b.profileError; openBrand(b.id); deepen(b, false); }
      if (t.dataset.del) { const b = find(t.dataset.del); if (confirm('Remove ' + b.name + ' from the dashboard?')) { brands = brands.filter(x => x !== b); store(); $('#dlg-brand').close(); renderFilters(); render(); } }
      if (t.hasAttribute('data-close')) $('#dlg-brand').close();
    });
    $('#dlg-brand').addEventListener('close', () => { dlgId = null; });
    $('#dlg-brand').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
    $('#export').onclick = exportXlsx;
    $('#clear').onclick = () => { const n = brands.filter(b => !b.saved).length; if (!n) { alert('There are no unsaved brands.'); return; } if (confirm('Remove ' + n + ' unsaved brand' + (n > 1 ? 's' : '') + '? Saved brands stay.')) { brands = brands.filter(b => b.saved); store(); renderFilters(); render(); } };
    let deferred = null;
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#install').hidden = false; });
    $('#install').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#install').hidden = true; };
    window.addEventListener('appinstalled', () => { $('#install').hidden = true; });
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  /* brands left half researched by a closed tab */
  brands.forEach(b => { if (!b.profile && !b.profileError) b.profileError = 'The page was closed before this finished.'; });

  buildForm(); wireAI(); wire(); renderFilters(); render();
  return { score, brands: () => brands, set: l => { brands = l; store(); renderFilters(); render(); }, openBrand, exportRows: () => rows(filtered()) };
})();
