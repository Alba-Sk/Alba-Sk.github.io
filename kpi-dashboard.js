(() => {
'use strict';
const SPEC = { 'settings.csv': ['key', 'value'], 'pillars.csv': ['pillar', 'description', 'on_track', 'watch', 'off_track'], 'series.csv': ['period', 'item', 'value'] };
const STATUSES = ['On track', 'Watch', 'Off track'], FIELD = { 'On track': 'on', 'Watch': 'watch', 'Off track': 'off' };
const ICON = { 'On track': '✓', 'Watch': '–', 'Off track': '!' };
const $ = id => document.getElementById(id), errors = [];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const put = (el, kids) => { for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k))); return el; };
const attrs = (el, a) => { for (const [k, v] of Object.entries(a || {})) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v); return el; };
const h = (tag, a, ...kids) => put(attrs(document.createElement(tag), a), kids);
const s = (tag, a, ...kids) => put(attrs(document.createElementNS('http://www.w3.org/2000/svg', tag), a), kids);
const fill = (id, ...kids) => { const el = $(id); el.replaceChildren(); return put(el, kids); };
const icon = x => h('span', { class: 'kd-ic', 'data-s': x, 'aria-hidden': 'true' }, ICON[x]);
const chip = x => h('span', { class: 'kd-st' }, icon(x), x);

function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}
async function load(file) {
  let res;
  try { res = await fetch('data/' + file, { cache: 'no-cache' }); } catch (e) { errors.push(`data/${file} could not be read.`); return null; }
  if (!res.ok) { errors.push(`data/${file} is missing.`); return null; }
  const rows = parseCsv(await res.text());
  if (!rows.length) { errors.push(`data/${file} is empty.`); return null; }
  const head = rows[0].map(x => x.toLowerCase()), gone = SPEC[file].filter(c => !head.includes(c));
  if (gone.length) { errors.push(`data/${file} does not have the expected columns.`); return null; }
  return rows.slice(1).map(r => Object.fromEntries(head.map((k, j) => [k, r[j] || ''])));
}
const need = (v, what) => { if (v === undefined || v === '' || !isFinite(v)) throw Error(`The value “${what}” is missing or is not a number.`); return Number(v); };

let S = {}, V = {}, pillars = [], months = [];
const st = { period: 'current', pillar: '', status: '', sel: null };
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const days = v => nf1.format(v) + ' days', pct = v => nf1.format(v * 100) + '%';
function money(v) {
  let a = v * V.scale; if (Math.abs(a) < 500) a = 0;
  const b = Math.abs(a), d = b >= 9.995e8 ? 2 : b >= 9.995e7 || a === 0 ? 0 : 1;
  if (a === 0) return new Intl.NumberFormat('en-US', { style: 'currency', currency: S.currency, maximumFractionDigits: 0 }).format(0);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: S.currency, notation: 'compact', minimumFractionDigits: d, maximumFractionDigits: d }).format(a);
}
const monthName = p => new Date(p + '-15T12:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
const total = p => p.on + p.watch + p.off;
const sum = f => pillars.reduce((a, p) => a + f(p), 0);
const match = p => (!st.pillar || p.name === st.pillar) && (!st.status || p[FIELD[st.status]] > 0);

function drawHead() {
  const d = new Date(S.export_date + 'T12:00:00Z');
  fill('kd-meta', S.company_label, '. Data updated: ', isNaN(d) ? S.export_date : d.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' }));
  fill('kd-datanote', S.data_note);
  fill('kd-caution', S.margin_note && 'About net margin: ' + S.margin_note.charAt(0).toLowerCase() + S.margin_note.slice(1));
}

function drawFilters() {
  const p = $('kd-f-pillar'), q = $('kd-f-status');
  put(p, [h('option', { value: '' }, 'All pillars'), pillars.map(x => h('option', { value: x.name }, x.name))]);
  put(q, [h('option', { value: '' }, 'All statuses'), STATUSES.map(x => h('option', { value: x }, x))]);
  p.addEventListener('change', () => { st.pillar = p.value; if (p.value) st.sel = p.value; draw(); });
  q.addEventListener('change', () => { st.status = q.value; draw(); });
  $('kd-reset').addEventListener('click', () => { p.value = q.value = st.pillar = st.status = ''; draw(); });
}
const counts = p => h('ul', { class: 'kd-cnt' }, STATUSES.map(x => h('li', {}, icon(x), x, h('b', {}, p[FIELD[x]]))));
function drawTiles() {
  const hits = pillars.filter(match), worst = [...pillars].sort((a, b) => a.on / total(a) - b.on / total(b)).filter(p => p.off > 0).slice(0, 2).map(p => p.name.toLowerCase());
  fill('kd-pil-sum', `${sum(p => p.on)} of ${sum(total)} scored KPIs are on track in ${S.current_period}.` + (worst.length ? ` ${worst.join(' and ').replace(/^./, c => c.toUpperCase())} need${worst.length > 1 ? '' : 's'} attention first.` : ''));
  fill('kd-tiles', hits.length ? hits.map(p => h('article', { class: 'kd-tile' }, h('h3', {}, p.name), h('p', { class: 'kd-desc' }, p.description),
    h('strong', { class: 'kd-val' }, `${p.on} of ${total(p)}`), h('p', { class: 'kd-soft' }, 'on track'), counts(p))) : h('p', { class: 'kd-empty' }, 'No pillar matches these filters.'));
}

let ringW = 0;
function drawRing(focus) {
  const box = $('kd-ring'), n = sum(total), W = Math.max(260, Math.round(box.clientWidth || 320)), names = W >= 540;
  const R = names ? Math.min(W / 2 - 146, 235) : Math.min(W / 2 - 20, 210), H = 2 * R + (names ? 110 : 44), cx = W / 2, cy = H / 2;
  const unit = 2 * Math.PI / (n + pillars.length), r1 = R * .56, w = Math.max(3, Math.min(26, unit * r1 * .74));
  const P = (a, r) => [cx + r * Math.sin(a), cy - r * Math.cos(a)].map(x => +x.toFixed(2));
  const live = pillars.filter(match), tab = live.some(p => p.name === st.sel) ? st.sel : (live[0] || {}).name;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Scored KPIs by pillar and status' });
  const m1 = s('text', { class: 'kd-c1', x: cx, y: cy + 4, 'text-anchor': 'middle', 'font-size': names ? Math.max(28, r1 * .42) : Math.max(24, r1 * .35) });
  const m2 = s('text', { class: 'kd-c2', x: cx, y: cy + 28, 'text-anchor': 'middle', 'font-size': 15 });
  const rest = () => { m1.textContent = `${sum(p => p.on)} of ${n}`; m2.textContent = 'on track'; };
  const peek = p => { m1.textContent = `${p.on} of ${total(p)}`; m2.textContent = p.name; };
  let pos = 0;
  pillars.forEach((p, gi) => {
    const from = pos, on = match(p), sel = p.name === st.sel, k = total(p);
    const g = s('g', { class: 'kd-bar' + (on ? '' : ' kd-dim'), role: 'button', tabindex: on && p.name === tab ? 0 : -1, 'aria-pressed': String(sel), 'aria-hidden': on ? null : 'true', 'data-p': p.name,
      'aria-label': `${p.name}: ${p.on} on track, ${p.watch} watch, ${p.off} off track` });
    const a0 = from * unit, a1 = (from + k) * unit, big = a1 - a0 > Math.PI ? 1 : 0, A = [P(a0, r1 - 4), P(a0, R + 20), P(a1, R + 20), P(a1, r1 - 4)];
    g.append(s('path', { d: `M${A[0]}L${A[1]}A${R + 20} ${R + 20} 0 ${big} 1 ${A[2]}L${A[3]}A${r1 - 4} ${r1 - 4} 0 ${big} 0 ${A[0]}Z`, class: 'kd-hit' }));
    for (const x of STATUSES) for (let i = 0; i < p[FIELD[x]]; i++) {
      const a = (pos++ + .5) * unit, [x1, y1] = P(a, r1 + w / 2), [x2, y2] = P(a, R - w / 2), [tx, ty] = P(a, R + 11);
      g.append(s('line', { class: 'kd-b' + (st.status && x !== st.status ? ' kd-dim' : ''), 'data-s': x, x1, y1, x2, y2, 'stroke-width': +w.toFixed(1) }), s('text', { x: tx, y: ty + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, 'aria-hidden': 'true' }, ICON[x]));
    }
    g.addEventListener('click', () => pick(p.name));
    g.addEventListener('pointerenter', () => peek(p)); g.addEventListener('pointerleave', rest);
    g.addEventListener('focus', () => peek(p)); g.addEventListener('blur', rest);
    g.addEventListener('keydown', e => {
      const i = live.indexOf(p), c = live.length, to = { ArrowRight: (i + 1) % c, ArrowDown: (i + 1) % c, ArrowLeft: (i - 1 + c) % c, ArrowUp: (i - 1 + c) % c, Home: 0, End: c - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); pick(live[to].name, true); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p.name, true); }
    });
    const a = (from + k / 2) * unit, [lx, ly] = P(a, names ? R + 30 : r1 - 14), sx = Math.sin(a);
    svg.append(g, s('text', { x: lx, y: ly + 5, 'font-size': names ? 16 : 15, 'font-weight': 600, 'aria-hidden': 'true', 'text-anchor': !names || Math.abs(sx) < .25 ? 'middle' : sx > 0 ? 'start' : 'end' }, names ? p.name : gi + 1));
    pos++;
  });
  rest(); svg.append(m1, m2);
  fill('kd-ring', svg);
  fill('kd-key', h('div', { class: 'kd-key' }, STATUSES.map(chip)), names ? null : h('ol', { class: 'kd-pkey' }, pillars.map((p, i) => h('li', {}, h('b', {}, i + 1), p.name))));
  if (focus) { const g = [...svg.querySelectorAll('.kd-bar')].find(x => x.dataset.p === st.sel); if (g) g.focus(); }
  ringW = box.clientWidth;
}
function pick(name, focus) { st.sel = name; drawRing(focus); drawDetail(); }
function drawDetail() {
  const p = pillars.find(x => x.name === st.sel);
  if (!p || !match(p)) { fill('kd-detail', h('p', { class: 'kd-soft' }, 'No pillar matches these filters.')); return; }
  fill('kd-detail', h('p', { class: 'kd-soft' }, 'Pillar'), h('h3', {}, p.name), h('p', { class: 'kd-desc' }, p.description), counts(p));
}

function drawPeriod() {
  const box = $('kd-period'); box.replaceChildren(); box.hidden = false;
  for (const p of ['prior', 'current']) {
    const b = h('button', { type: 'button', 'aria-pressed': String(st.period === p) }, S[p + '_period']);
    b.addEventListener('click', () => { st.period = p; [...box.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawHero(); });
    box.append(b);
  }
}
let counted = false;
function drawHero() {
  const now = st.period === 'current', v = now ? V.dso : V.dso0, d = v - V.dsoT, n = document.createTextNode(nf1.format(v));
  const vals = [[S.current_period, V.dso, 'kd-cur'], [S.prior_period, V.dso0, 'kd-pri'], ['Target', V.dsoT, 'kd-tar']], top = Math.max(...vals.map(x => x[1])) || 1;
  fill('kd-hero', h('div', {}, h('h2', { id: 'kd-hero-t' }, 'DSO, ' + S[st.period + '_period']),
    h('p', { class: 'kd-num', 'data-s': now ? S.dso_status : null }, h('span', { 'aria-hidden': 'true' }, n, h('small', {}, 'days')), h('span', { class: 'kd-sr' }, days(v))),
    h('p', { class: 'kd-gap' }, now && STATUSES.includes(S.dso_status) ? chip(S.dso_status) : null, d ? `${days(Math.abs(d))} ${d > 0 ? 'above' : 'below'} ${now ? 'target' : `the ${S.current_period} target`}` : 'At target'),
    S.hero_message && h('p', { class: 'kd-msg' }, S.hero_message), S.hero_note && h('p', { class: 'kd-what' }, S.hero_note)),
    h('div', {}, h('div', { class: 'kd-scale' }, vals.map(([t, x, c]) => h('div', { class: 'kd-srow' }, h('span', {}, t), h('b', {}, days(x)), h('div', { class: 'kd-track', 'aria-hidden': 'true' }, h('i', { class: c, 'data-s': c === 'kd-cur' ? S.dso_status : null, style: `left:0;width:${x / top * 100}%` }))))),
      S.dso_note && h('p', { class: 'kd-what' }, S.dso_note)));
  if (!counted && !calm && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(l => {
      if (!l[0].isIntersecting) return; io.disconnect(); counted = true; const t0 = performance.now();
      const step = t => { const k = Math.min(1, Math.max(0, t - t0) / 800); n.data = nf1.format(v * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
    }); io.observe($('kd-hero'));
  }
}
function drawSim() {
  const span = Math.ceil(V.dso - V.dsoT);
  if (span <= 0) { $('kd-sim').hidden = true; return; }
  const input = h('input', { type: 'range', id: 'kd-dso', min: 0, max: span, step: 1 }); input.value = Math.round(span / 2);
  const out = h('output', { for: 'kd-dso' }), cash = h('strong', {}), say = h('p', { class: 'kd-soft' });
  const calc = () => {
    const sel = Math.max(V.dsoT, V.dso - input.value), rel = (V.dso - sel) * V.perDay;
    out.textContent = days(sel); cash.textContent = money(rel); input.setAttribute('aria-valuetext', `${days(sel)}, cash released ${money(rel)}`);
    say.textContent = `${days(V.dso - sel)} less, at ${money(V.perDay)} of revenue a day`;
  };
  input.addEventListener('input', calc);
  fill('kd-sim', h('h2', { id: 'kd-sim-t' }, 'Cash simulator: collect faster'), h('p', { class: 'kd-lead' }, `Move the slider to lower DSO from the ${S.current_period} value to the target.`),
    h('div', { class: 'kd-simgrid' }, h('div', {}, h('label', { for: 'kd-dso' }, 'Selected DSO', out), input,
      h('div', { class: 'kd-ends' }, h('span', {}, S.current_period, ': ', days(V.dso)), h('span', {}, 'Target: ', days(V.dsoT)))),
      h('div', { class: 'kd-out' }, h('p', {}, 'Cash released'), cash, say, h('p', { class: 'kd-same' }, h('b', {}, 'Net profit does not change.'), ' The cash is released once, when the balance falls.'))));
  calc();
}

function live() {
  const N = 100, all = V.writeoff, brk = (V.m0 - V.mT) / (V.m0 - V.m1), hasBrk = brk > 0 && brk < 1, maxLost = hasBrk ? Math.floor(brk * N + 1e-9) : N, safe = N - maxLost;
  const prev = months.filter(r => r.item === S.prior_period).pop(), year = months.filter(r => r.item === S.current_period);
  fill('kd-x-tag', `${S.company_label}, ${S.current_period}. ${S.data_note}`);
  fill('kd-x-lead', `During ${S.current_period}, the amount customers owe grew by ${money(all)}. These sales already count in profit, but the cash has not arrived. Decide what happens to it and watch both react.`);
  fill('kd-x-each', `Each of the ${N} bars is ${money(all / N)}. Tap a bar to lose everything up to it.`);
  fill('kd-x-pil', pillars.map(p => h('li', { class: 'kd-x-p' }, h('span', {}, p.name), h('b', {}, `${p.on} of ${total(p)} on track`))));
  const ring = $('kd-x-ring'), R = 88, ticks = [];
  const add = (p, e) => { p.append(e); return e; };
  for (let i = 0; i < N; i++) {
    const g = add(ring, s('g', { transform: `translate(170 170) rotate(${(i + .5) * 360 / N}) translate(0 ${-R}) scale(1 -1)` }));
    add(g, s('rect', { x: -2.8, y: -6, width: 5.6, height: 78, fill: 'transparent', 'data-i': i }));
    ticks.push(add(g, s('rect', { x: -1.8, y: 0, width: 3.6, height: 62, rx: 1.8, class: 'kd-x-t', 'data-i': i })));
  }
  if (hasBrk) add(ring, s('g', { transform: `translate(170 170) rotate(${brk * 360})`, class: 'kd-x-mark' }, s('rect', { x: -1.2, y: -R - 72, width: 2.4, height: 70 })));
  const c1 = add(ring, s('text', { x: 170, y: 144, class: 'kd-x-mid', 'text-anchor': 'middle' })), c2 = add(ring, s('text', { x: 170, y: 183, class: 'kd-x-big', 'text-anchor': 'middle' })), c3 = add(ring, s('text', { x: 170, y: 207, class: 'kd-x-mid', 'text-anchor': 'middle' }));
  let lost = 0, got = 0, shown = { l: 0, c: 0 }, raf = 0, run = 0, playing = false;
  const margin = l => V.m0 - (V.m0 - V.m1) * l, profit = l => V.p0 - (V.p0 - V.p1) * l;
  const button = on => { playing = on; $('kd-x-play').textContent = on ? 'Stop' : 'Replay the year'; };
  function numbers(l, c) {
    const m = margin(l), ok = m >= V.mT;
    $('kd-x-nm').textContent = c2.textContent = pct(m); c1.textContent = 'Net margin'; c3.textContent = ok ? 'target met' : 'below target'; c2.classList.toggle('kd-x-low', !ok);
    $('kd-x-nm-s').textContent = ok ? `✓ target ${pct(V.mT)} met` : `✕ below the ${pct(V.mT)} target`; $('kd-x-nm-box').classList.toggle('kd-x-bad', !ok);
    $('kd-x-np').textContent = money(profit(l)); $('kd-x-np-s').textContent = l > 0 ? money(profit(l) - V.p0) + ' against reported' : 'as reported';
    $('kd-x-got').textContent = money(all * c); $('kd-x-wait').textContent = money(all * Math.max(0, 1 - l - c));
  }
  function paint() {
    ticks.forEach((t, i) => { const x = i < lost ? 'lost' : i >= N - got ? 'got' : 'wait'; t.style.fill = `var(--${x})`; t.style.opacity = 1; t.style.transform = `scaleY(${x === 'got' ? 1 : x === 'wait' ? .66 : .3})`; });
    const lab = v => `${v}% / ${money(all * v / N)}`;
    for (const [id, v] of [['kd-x-l', lost], ['kd-x-c', got]]) { $(id).value = v; $(id + '-o').textContent = lab(v); $(id).setAttribute('aria-valuetext', lab(v)); }
  }
  function glide() {
    cancelAnimationFrame(raf); const a = { ...shown }, b = { l: lost / N, c: got / N }, t0 = performance.now();
    const f = t => { const k = calm ? 1 : Math.min(1, Math.max(0, t - t0) / 320), e = 1 - (1 - k) ** 3; shown = { l: a.l + (b.l - a.l) * e, c: a.c + (b.c - a.c) * e }; numbers(shown.l, shown.c); if (k < 1) raf = requestAnimationFrame(f); };
    f(t0);
  }
  function say() {
    const m = margin(lost / N); let x;
    if (!lost && !got) x = `This is the reported result: a strong margin, with ${money(all)} of it not yet in the bank.` + (hasBrk ? ` The breaking point is at about ${Math.round(brk * N)}% never paid.` : '');
    else if (m < V.mT) x = `Below the target. Net margin is ${pct(m)} because ${money(all * lost / N)} never arrives.`;
    else if (hasBrk && got >= safe) x = `Safe zone. With ${money(all * got / N)} collected, net margin stays at or above ${pct(V.mT)} even if all the rest is lost.`;
    else if (hasBrk && lost === maxLost) x = `This is the breaking point. Net margin is down to its ${pct(V.mT)} target. Lose one more bar and it falls below.`;
    else if (hasBrk && lost) x = `Net margin still meets the target. There is room to lose another ${money(all * (brk - lost / N))} before it breaks.`;
    else if (lost) x = `Net margin is ${pct(m)}.`;
    else x = `${money(all * got / N)} more in the bank, and the same profit.` + (hasBrk ? ` Collect ${money(all * safe / N)} and the margin target is safe.` : '');
    $('kd-x-say').textContent = x;
  }
  function set(l, c, by) { lost = Math.min(N, Math.max(0, l)); got = Math.min(N, Math.max(0, c)); if (lost + got > N) { if (by === 'c') lost = N - got; else got = N - lost; } paint(); glide(); }
  const stop = () => { run++; button(false); }, user = (l, c, by) => { stop(); set(l, c, by); say(); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function play() {
    stop(); const id = run; set(0, 0); cancelAnimationFrame(raf); shown = { l: 0, c: 0 }; numbers(0, 0); button(true);
    if (year.length && prev && !calm) {
      $('kd-x-say').textContent = 'The year replays. Each month, customers owe more than the month before.';
      for (const r of year) {
        const inc = r.v - prev.v, n = Math.round(inc / all * N);
        ticks.forEach((t, i) => { t.style.opacity = i < n ? 1 : .18; t.style.transform = `scaleY(${i < n ? .66 : .12})`; });
        c1.textContent = 'Added by ' + monthName(r.period); c2.textContent = money(inc); c3.textContent = 'not in the bank';
        await wait(420); if (id !== run) return;
      }
      await wait(900); if (id !== run) return;
    }
    if (hasBrk && !calm) {
      $('kd-x-say').textContent = 'What if part of it is never paid?';
      for (let l = 1; l <= maxLost; l++) { set(l, 0); await wait(48); if (id !== run) return; }
      $('kd-x-say').textContent = `The breaking point. After about ${money(all * brk)} of losses, net margin is down to its ${pct(V.mT)} target.`;
      await wait(2600); if (id !== run) return;
    }
    stop(); set(0, 0); $('kd-x-say').textContent = 'Back to the reported result. Now you decide: move a slider or tap a bar.';
  }
  $('kd-x-l').addEventListener('input', e => user(+e.target.value, got, 'l'));
  $('kd-x-c').addEventListener('input', e => user(lost, +e.target.value, 'c'));
  ring.addEventListener('click', e => { const i = e.target.dataset && e.target.dataset.i; if (i !== undefined) user(+i + 1, got, 'l'); });
  $('kd-x-b0').addEventListener('click', () => user(0, 0)); $('kd-x-b1').addEventListener('click', () => user(maxLost, 0));
  $('kd-x-b2').addEventListener('click', () => user(maxLost, safe)); $('kd-x-b3').addEventListener('click', () => user(N, 0));
  $('kd-x-b1').hidden = $('kd-x-b2').hidden = !hasBrk;
  $('kd-x-play').addEventListener('click', () => { if (playing) user(0, 0); else play(); });
  paint(); numbers(0, 0); say(); if (!calm) play();
}

function draw() {
  if (!pillars.some(p => p.name === st.sel && match(p))) st.sel = (pillars.find(match) || {}).name || null;
  drawTiles(); drawRing(); drawDetail();
}
async function start() {
  const [set, pil, ser] = await Promise.all(Object.keys(SPEC).map(load));
  if (set && pil && ser) {
    S = Object.fromEntries(set.map(r => [r.key, r.value]));
    for (const [k, n] of Object.entries({ scale: 'scale', dso: 'dso_current', dso0: 'dso_prior', dsoT: 'dso_target', perDay: 'revenue_per_day', writeoff: 'scenario_writeoff', m0: 'scenario_reported_margin', m1: 'scenario_margin', mT: 'margin_target', p0: 'scenario_reported_profit', p1: 'scenario_profit' })) V[k] = need(S[n], n);
    pillars = pil.map(r => ({ name: r.pillar, description: r.description, on: need(r.on_track, 'on_track'), watch: need(r.watch, 'watch'), off: need(r.off_track, 'off_track') }));
    months = ser.map(r => ({ ...r, v: need(r.value, r.period) })).sort((a, b) => a.period < b.period ? -1 : 1);
    st.sel = [...pillars].sort((a, b) => b.off / total(b) - a.off / total(a))[0].name;
    $('kd-app').hidden = false;
    drawHead(); drawFilters(); drawPeriod(); drawHero(); drawSim(); draw(); live();
    new ResizeObserver(() => { if (Math.abs($('kd-ring').clientWidth - ringW) > 1) drawRing(); }).observe($('kd-ring'));
  }
}
start().catch(e => { $('kd-app').hidden = true; errors.push(e.message); }).then(() => {
  $('kd-loading').hidden = true;
  if (errors.length) fill('kd-errors', h('div', { class: 'kd-alert' }, h('b', {}, location.protocol === 'file:' ? 'Open this page on the published site. The data files cannot be read with a double-click.' : 'The figures cannot be shown right now.'), h('ul', {}, [...new Set(errors)].map(e => h('li', {}, e)))));
});
})();
