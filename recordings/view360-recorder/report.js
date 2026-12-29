const { analyse, compare, markdown, stageName, CAN, sec, isKnownLabel, PLAIN } = globalThis.V3R;
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== '')); return e; };
const code = t => h('code', { textContent: t });
const table = (heads, rows) => h('div', { className: 'wide' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', { textContent: x, scope: 'col' })))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c)))))));
const section = (title, intro, body) => h('section', {}, h('h2', { textContent: title }), intro ? h('p', { className: 'dim', textContent: intro, style: 'margin-bottom:10px' }) : null, body);
const can = c => h('span', { className: `can ${/agent/.test(c) ? 'no' : 'go'}`, textContent: CAN[c] || c });
const save = (name, text, type) => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const main = document.getElementById('main');

function keptText(rec) {
  const out = new Set(), add = s => { if (typeof s === 'string') for (const p of s.split(/‹[^›]*›/)) { const t = p.replace(/\s+/g, ' ').trim(); if (/\p{L}{2}/u.test(t) && !PLAIN.test(t) && !isKnownLabel(t)) out.add(t); } };
  for (const e of rec.events) {
    if (e.type === 'screen') { [e.title, e.dialog, ...e.headings, ...e.messages, ...e.lines, ...e.buttons.map(b => b.text), ...e.tabs.map(t => t.text), ...e.pairs.flatMap(p => [p.label, p.value]), ...e.tables.flatMap(t => [...t.columns, ...t.rows.flat()]), ...e.fields.flatMap(f => [f.label, ...(f.options || [])])].forEach(add); if (e.dom) e.dom.replace(/<[^>]*>/g, '\n').split('\n').forEach(add); }
    if (e.type === 'request') for (const [, v] of [...(e.sent || []), ...(e.got || [])]) add(v);
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}
function hide(v, text) {
  if (typeof v === 'string') return v.split(text).join('‹hidden›');
  if (Array.isArray(v)) return v.map(x => hide(x, text));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hide(x, text)]));
  return v;
}

function draw(rec) {
  const s = rec.summary, file = `view360_${rec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${rec.startedAt.slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}`;
  document.title = rec.name;
  const n = k => s.steps.filter(x => x.can === k).length;
  const spots = at => at.map(p => h('p', {}, code(p.where), p.value ? ` ${p.value}` : '', p.seen === 'scroll' ? ' (needs scrolling)' : p.seen === 'covered' ? ' (covered)' : ''));
  const readable = s.fields.filter(f => f.status === 'can be added'), checks = s.checks.filter(c => c.at.length), anchors = s.anchors.filter(a => a.screens), kept = keptText(rec);
  main.replaceChildren(...[
    h('header', {}, h('h1', { textContent: `${rec.name}: what VetPad can automate` }),
      h('p', { className: 'dim', textContent: `${new Date(rec.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, ${sec(rec.tookMs)}. ${s.steps.length} steps: VetPad could fill ${n('fill')}, click ${n('open') + n('after')} and read ${n('read')}. ${n('done')} already automated. ${n('agent')} stay with the agent.` }),
      s.warnings.map(w => h('p', { className: 'notice', textContent: w })),
      h('div', { className: 'tools' }, h('button', { className: 'main', textContent: 'Download recording', onclick: () => save(`${file}.json`, JSON.stringify(rec, null, 1), 'application/json') }), h('button', { textContent: 'Download summary', onclick: () => save(`${file}.md`, markdown(rec), 'text/markdown') }))),
    s.swaps?.length && section('Swaps', '', table(['Swap', 'Result', 'Took', 'Waiting for View 360', 'In other windows', 'Not passed'], s.swaps.map(w => [String(w.n), w.outcome, sec(w.tookMs), sec(w.waitingMs), sec(w.awayMs), w.failed.join(', ')]))),
    section('Steps', '', table(['', 'Stage', 'What you did', 'Automation', 'Find it, then wait'], s.steps.map(x => [String(x.n), stageName(x.stage), [h('p', { textContent: `${x.do[0].toUpperCase()}${x.do.slice(1)} ${x.key ? `${x.key} on ` : ''}"${x.on}"` }), x.value ? h('p', { className: 'dim', textContent: x.value }) : null], [can(x.can), h('p', { className: 'dim', textContent: x.why })], [code(x.find), x.wait ? h('p', { className: 'dim', textContent: x.wait }) : null]]))),
    readable.length && section('VetPad items it could start reading', 'VetPad does not read these yet, and they were on View 360 in this recording.', table(['Item', 'Where it was'], readable.map(f => [f.label, spots(f.at)]))),
    checks.length && section('Pass or fail checks it could read', '', table(['Check', 'Stage', 'Where it was'], checks.map(c => [[h('p', { textContent: c.label }), c.id ? null : h('p', { className: 'dim', textContent: 'No chip in VetPad' }), c.note ? h('p', { className: 'dim', textContent: c.note }) : null], stageName(c.stage), spots(c.at)]))),
    anchors.length && section('What VetPad relies on today', 'If one of these is missing, that part of VetPad stopped working on this version of View 360.', table(['VetPad looks for', 'Result'], anchors.map(a => [code(a.what), a.found ? `Found on ${a.found} of ${a.screens} screens` : h('span', { className: 'bad', textContent: 'Missing' })]))),
    section('Stages', '', table(['Stage', 'Time', 'VetPad\'s part'], s.stages.map(x => [x.name, x.seen ? sec(x.ms) : h('span', { className: 'dim', textContent: 'Not seen' }), x.vetpad]))),
    section('Text that was kept', 'Look through this before you share the recording. Click any customer detail to hide it everywhere in the recording.', h('div', { className: 'kept' }, kept.map(t => h('button', { textContent: t, onclick: async () => { const next = { ...hide(rec, t), id: rec.id, format: rec.format }; next.summary = analyse(next); await chrome.storage.local.set({ [`rec|${rec.id}`]: next }); const y = scrollY; draw(next); scrollTo(0, y); } }))))
  ].filter(Boolean));
}
function drawCompare(recs) {
  const names = [...new Set(recs.map(r => r.name))], pick = h('select', {}, names.map(n => h('option', { textContent: n }))), body = h('div');
  pick.setAttribute('aria-label', 'Journey');
  const go = () => {
    const these = recs.filter(r => r.name === pick.value), rows = compare(these), ok = rows.filter(r => r.reliable);
    body.replaceChildren(h('p', { className: 'dim', style: 'margin-bottom:10px', textContent: these.length < 3 ? `${these.length} recordings of this journey. Record at least 3 to see which steps are always the same.` : `${these.length} recordings. ${ok.length} steps were in every one, on the same element, and VetPad can do them.` }),
      table(['Step', 'Stage', 'In', 'Same element', 'Automation'], rows.map(r => [`${r.do} "${r.on}"`, stageName(r.stage), `${r.in} of ${r.of}`, r.sameElement ? 'Yes' : 'No', [can(r.can), r.reliable ? h('p', { className: 'dim', textContent: 'Same every time' }) : null]])));
  };
  pick.onchange = go; go();
  main.replaceChildren(h('header', {}, h('h1', { textContent: 'Compare recordings' }), h('div', { className: 'tools' }, pick, h('button', { textContent: 'Download comparison', onclick: () => save('view360_comparison.json', JSON.stringify({ journey: pick.value, steps: compare(recs.filter(r => r.name === pick.value)) }, null, 1), 'application/json') }))), body);
}
(async () => {
  const q = new URLSearchParams(location.search);
  if (q.has('compare')) return drawCompare(Object.values(await chrome.storage.local.get(null)).filter(r => r && r.format === 'view360-recording' && r.summary));
  const key = `rec|${q.get('id')}`, rec = (await chrome.storage.local.get(key))[key];
  if (rec && !rec.summary) {
    main.append(h('h1', { textContent: rec.name }), h('p', { className: 'notice', textContent: `The recording is complete, but its report could not be made (${rec.reportError}). Download it and send it on as it is.` }), h('button', { className: 'main', textContent: 'Download recording', style: 'justify-self:start', onclick: () => save(`view360_${rec.id}.json`, JSON.stringify(rec, null, 1), 'application/json') }));
  } else if (rec) draw(rec); else main.append(h('p', { textContent: 'This recording was deleted.' }));
})();
