/* Turns a masked recording into answers for VetPad: which steps it can do, where each value is, what to wait for. */
(() => {
  const V = globalThis.V3R;
  const tokens = s => typeof s === 'string' ? [...s.matchAll(/‹([a-z]+#\d+)/g)].map(m => m[1]).filter(t => !t.startsWith('small#')) : [];
  const words = key => key.replace(/\[\d*\]/g, '').split('.').pop().replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  const sec = ms => ms === undefined || ms === null ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
  const stageName = id => (V.STAGES.find(s => s.id === id) || { name: id || 'unknown' }).name;
  // The same request for another customer is still the same request.
  const place = r => `${r.method} ${r.url.split('?')[0].replace(/‹([a-z]+)[^›]*›/g, ':$1')}`;
  const operations = r => (r.sent || []).filter(([p]) => /(^|\.)operationName$/.test(p)).map(([p, v]) => ({ at: p.replace(/\.?operationName$/, ''), name: v }));
  const address = r => { const o = [...new Set(operations(r).map(x => x.name))]; return o.length ? `${place(r)} (${o.join(' + ')})` : place(r); };
  const howToFind = f => !f ? 'no unique way to find it' : f.by === 'near' ? `${f.sel} with ${f.icon || 'an icon'} beside "${f.text}"` : f.by === 'label' ? `the value after "${f.text}"` : f.by === 'text' ? `${f.sel} with the text "${f.text}"` : f.sel;

  function analyse(rec) {
    const ev = rec.events, byId = new Map(ev.map(e => [e.id, e]));
    const screens = ev.filter(e => e.type === 'screen'), requests = ev.filter(e => e.type === 'request' && !/^Sign-in/.test(e.note || '')), settled = ev.filter(e => e.type === 'settled');
    const after = new Map(settled.filter(s => s.cause).map(s => [s.cause, s]));
    const stageOfReq = new Map(); for (const s of settled) for (const r of s.requests) stageOfReq.set(r, byId.get(s.screen)?.stage);

    /* Where every value was visible, in order of time. */
    const places = new Map(), put = (value, ts, place) => { for (const t of new Set(tokens(value))) { if (!places.has(t)) places.set(t, []); const l = places.get(t); const same = l.find(p => p.where === place.where); if (same) same.at.push(ts); else l.push({ at: [ts], ...place }); } };
    /* A new search starts a new customer, so an older value is not where this one came from. */
    const searches = ev.filter(e => e.type === 'type' && /search/i.test(e.target.name || e.target.label)).map(e => e.ts);
    const since = ts => Math.max(0, ...searches.filter(t => t < ts));
    for (const e of ev) {
      if (e.type === 'screen') {
        put(e.callerBox, e.ts, { kind: 'caller', where: 'Hodari box #hodari-calling-number' });
        put(e.customer, e.ts, { kind: 'page', where: 'the text "Search Results of: …"' });
        for (const p of e.pairs) put(p.value, e.ts, { kind: 'page', where: `the value after "${p.label}"`, stage: e.stage });
        for (const t of e.tables) for (const r of t.rows) r.forEach((c, i) => put(c, e.ts, { kind: 'page', where: `table${t.tab ? ` in tab "${t.tab}"` : ''}, column "${t.columns[i] || i + 1}"`, stage: e.stage }));
      } else if (e.type === 'request') for (const [path, value] of e.got || []) put(value, e.ts + e.ms, { kind: 'response', where: `${address(e)} → ${path.replace(/\[\d+\]/g, '[]')}` });
      else if (e.type === 'type') put(e.value, e.ts, { kind: 'typed', where: `typed earlier in "${e.target.label}"` });
    }
    const sourcesOf = (value, ts) => { const seen = new Map(); for (const t of tokens(value)) for (const p of places.get(t) || []) if (p.at.some(a => a < ts && a >= since(ts))) seen.set(p.where, p); return [...seen.values()].slice(0, 6); };

    /* Steps */
    const isSearch = (e, step) => step.stage === 'search' || /search|msisdn/i.test(`${e.target.label} ${e.target.name || ''}`);
    const actions = ev.filter(e => ['click', 'type', 'choose', 'key', 'copy'].includes(e.type));
    const steps = actions.map((e, i) => {
      const before = byId.get(e.screen), s = after.get(e.id), next = s && byId.get(s.screen);
      const step = { n: i + 1, atMs: e.ts - Date.parse(rec.startedAt), do: e.type, stage: before?.stage || 'other', on: e.type === 'copy' ? e.label : e.target.label || (e.target.near ? `${(e.target.icon || 'icon').replace(/Icon$/, '')} beside ${e.target.near}` : 'an icon without text'), dialog: e.target?.dialog, value: e.value, key: e.key, how: e.how, find: howToFind(e.type === 'copy' ? e.find : e.target.find.best), addedBy: e.target?.addedBy };
      if (s) {
        step.requests = s.requests.map(id => byId.get(id)).filter(Boolean).map(r => `${address(r)} (${r.status}, ${sec(r.ms)})`);
        const ms = s.ms;
        step.wait = s.gaveUp ? 'The page was still loading after 15 s' : s.movedOn && ms.lastResponse === undefined && ms.lastChange === undefined ? 'You moved on before the page changed' : ms.loadingGone !== undefined ? `Loading indicator gone after ${sec(ms.loadingGone)}` : ms.lastResponse !== undefined ? `Last response after ${sec(ms.lastResponse)}, page drawn after ${sec(Math.max(ms.lastResponse, ms.lastChange || 0))}` : ms.lastChange !== undefined ? `Page drawn after ${sec(ms.lastChange)}` : 'Nothing changed on the page';
        if (next && next.stage !== step.stage) step.leadsTo = next.stage;
        if (next?.dialog && next.dialog !== before?.dialog) step.opens = next.dialog;
      }
      return Object.assign(step, verdict(e, step));
    });

    function verdict(e, step) {
      if (e.target?.addedBy || /extension/.test(e.how || '')) return { can: 'done', why: 'An extension already does this' };
      if (e.type === 'copy') return { can: 'read', why: `Copied by hand from "${e.label}". VetPad can read it there.` };
      if (e.type === 'type') {
        if (e.value === '‹secret›') return { can: 'agent', why: 'Password or code' };
        const from = sourcesOf(e.value, e.ts), field = V.FIELDS.find(f => f.input && f.input.test(`${e.target.label} ${e.target.name || ''}`));
        if (from.length) return { can: 'fill', why: `The same value was already in ${from[0].where}`, sources: from.map(p => p.where), vetpad: field?.id };
        if (field) return { can: 'fill', why: `VetPad has it as "${field.label}"`, vetpad: field.id };
        return { can: 'agent', why: 'This value was not on View 360 before it was entered' };
      }
      if (e.type === 'choose') return { can: 'agent', why: 'A choice. Compare several recordings to see if it is always the same.' };
      const follows = V.FOLLOWS.find(f => f.stage === step.stage && f.on.test(e.target.label));
      if (follows) return { can: 'after', why: follows.why };
      if (step.stage === 'secondary' && !e.target.label && e.target.role === 'button') return { can: 'agent', why: 'You mark whether the customer answered correctly.' };
      if (step.stage === 'secondary' && /^(frequently dialed numbers|(gsm|m-pesa|postpay) (details|transactions))$/i.test(e.target.label)) return { can: 'open', why: 'Only opens a vetting category' };
      if (V.DECISION.test(e.target.label)) return { can: 'agent', why: 'A decision, or it changes the line. Leave this click to the agent.' };
      if (['calling_checks', 'line_checks', 'secondary'].includes(step.stage) && e.target.role !== 'tab') return { can: 'agent', why: 'Moves on after checks or vetting. The agent decides that.' };
      // View 360 also uses POST to look things up: a GraphQL "query" only reads, a "mutation" changes something.
      const onlyReads = r => { const q = (r.sent || []).filter(([p]) => /(^|\.)query$/.test(p)).map(([, v]) => v); return r.method === 'GET' || q.length > 0 && q.every(v => /^\s*(query\b|\{)/.test(v)); };
      const sends = (after.get(e.id)?.requests || []).map(id => byId.get(id)).filter(r => r && !onlyReads(r)).map(r => address(r));
      if (sends.length && !isSearch(e, step)) return { can: 'agent', why: `Sends data to View 360 (${sends[0]}). Find out what it does there before you automate it.` };
      if (e.type === 'key') return e.key === 'Enter' && isSearch(e, step) ? { can: 'open', why: 'Starts the search after the number is filled' } : { can: 'agent', why: 'Keyboard' };
      return /^(tab|button|link|menuitem)$/.test(e.target.role) ? { can: 'open', why: step.requests?.length ? 'Only opens or loads information' : 'Only changes what is visible' } : { can: 'agent', why: 'Not a clear control' };
    }

    /* VetPad items: where can each be read? */
    const spots = (rx, inStages) => {
      const out = new Map(), hit = (where, more) => { const o = out.get(where) || { where, times: 0, ...more }; o.times++; out.set(where, o); };
      for (const s of screens) if (!inStages || inStages.includes(s.stage)) {
        for (const p of s.pairs) if (rx.test(p.label)) hit(`value after "${p.label}"`, { stage: s.stage, value: p.value, seen: p.seen });
        for (const t of s.tables) {
          t.columns.forEach((c, i) => { if (rx.test(c)) hit(`column "${c}"${t.tab ? ` in tab "${t.tab}"` : ''}`, { stage: s.stage, value: t.rows[0]?.[i], seen: t.seen }); });
          for (const r of t.rows) if (rx.test(r[0]) && r.length > 1 && !tokens(r[0]).length) hit(`table row "${r[0]}"`, { stage: s.stage, value: r.slice(1).join(' | '), seen: t.seen });
        }
        for (const t of s.tabs) if (rx.test(t.text)) hit(`tab "${t.text}"`, { stage: s.stage });
        if (inStages) for (const l of s.lines) if (rx.test(l) && !s.pairs.some(p => p.label === l || p.value === l)) hit(`text "${l}"`, { stage: s.stage });
      }
      for (const r of requests) if (!inStages || inStages.includes(stageOfReq.get(r.id))) for (const [path, value] of r.got || []) if (rx.test(words(path))) hit(`${address(r)} → ${path.replace(/\[\d+\]/g, '[]')}`, { stage: stageOfReq.get(r.id), value, response: true });
      return [...out.values()].slice(0, 10);
    };
    const fields = V.FIELDS.filter(f => f.shows).map(f => { const at = spots(f.shows); return { id: f.id, label: f.label, linked: !!f.linked, status: at.length ? f.linked ? 'already read' : 'can be added' : 'not seen', at }; });
    /* View 360's replies list every check by name with true or false. They are exact; the icons on screen are the fallback. */
    const inReply = r => (r.got || []).flatMap(([p, v]) => {
      const m = /^(.*checkList\[\d+\])\.(key|name)$/.exec(p); if (!m) return [];
      const value = r.got.find(([q]) => q === `${m[1]}.value`)?.[1];
      return [{ stage: /calling/i.test(p) ? 'calling_checks' : 'line_checks', text: String(v).toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), passed: String(value) === 'true' }];
    });
    const replied = requests.flatMap(inReply);
    const sentences = new Map(); // check sentences with an icon
    for (const c of replied) { const k = `${c.stage}|${c.text}`, o = sentences.get(k) || { ...c, times: 0, passed: 0, icons: new Set() }; o.times++; if (c.passed) o.passed++; sentences.set(k, o); }
    if (replied.length) for (const s of screens) for (const c of s.checks || []) sentences.get(`${s.stage}|${c.text}`)?.icons.add(`${c.icon} ${c.color || ''}`.trim());
    else for (const s of screens) for (const c of s.checks || []) { const k = `${s.stage}|${c.text}`, o = sentences.get(k) || { stage: s.stage, text: c.text, times: 0, passed: 0, icons: new Set() }; o.times++; if (c.passed) o.passed++; o.icons.add(c.icon); sentences.set(k, o); }
    const checks = V.CHECKS.map(c => { const said = [...sentences.values()].filter(s => s.stage === c.on && c.shows.test(s.text)); said.forEach(s => { s.used = true; }); const at = said.length ? said.map(s => ({ where: `the icon after "${s.text}"`, times: s.times, value: s.passed === s.times ? 'always passed' : `passed ${s.passed} of ${s.times}`, icons: [...s.icons] })) : spots(c.shows, [c.on]); return { note: c.note, id: c.id, label: c.label, stage: c.on, status: !at.length ? 'not seen' : c.id ? 'can be added' : 'no VetPad chip', at }; });

    const anchors = V.ANCHORS.map(a => { const on = screens.filter(s => a.id in s.anchors); return { id: a.id, what: a.what, screens: on.length, found: on.filter(s => s.anchors[a.id] > 0).length, most: Math.max(0, ...on.map(s => s.anchors[a.id])) }; });
    const seenStages = [...new Set(screens.map(s => s.stage))];
    const time = {}; screens.forEach((s, i) => { time[s.stage] = (time[s.stage] || 0) + ((screens[i + 1]?.ts ?? Date.parse(rec.startedAt) + rec.tookMs) - s.ts); });
    const back = ev.filter(e => e.type === 'back');
    const customers = [...new Set(screens.flatMap(s => tokens(s.customer)))];

    /* One entry per swap, however many customers are in the recording. */
    const JOURNEY = ['calling_number', 'calling_checks', 'line_checks', 'secondary', 'simex', 'submitted', 'result'], swaps = []; let cur = null;
    screens.forEach((s, i) => {
      if (!JOURNEY.includes(s.stage)) { if (cur && !s.dialog) { cur.end = s.ts; cur = null; } return; }
      if (!cur) swaps.push(cur = { start: s.ts, stages: {}, failed: [] });
      const until = screens[i + 1]?.ts ?? s.ts; cur.end = until; cur.last = s.stage;
      cur.stages[s.stage] = (cur.stages[s.stage] || 0) + until - s.ts;
      for (const c of s.checks || []) if (!c.passed && !cur.failed.includes(c.text)) cur.failed.push(c.text);
    });
    const during = w => ev.filter(e => e.ts >= w.start && e.ts <= w.end);
    // From the requests too, in case a screen was closed before it was saved.
    const sent = w => during(w).some(e => e.type === 'request' && e.status === 200 && (e.sent || []).some(([p]) => /simex(serial)?$/i.test(p)));
    const confirmed = w => sent(w) && during(w).some(e => e.type === 'request' && (e.got || []).some(([p, v]) => /message$/.test(p) && /swap request is successful/i.test(v)));
    const swapList = swaps.map((w, i) => ({ n: i + 1, atMs: w.start - Date.parse(rec.startedAt), tookMs: w.end - w.start, stages: w.stages, outcome: w.stages.result !== undefined || confirmed(w) ? 'Result shown' : w.stages.submitted !== undefined || sent(w) ? 'Sent, no result seen' : `Stopped at: ${stageName(w.last)}`, failed: [...new Set([...w.failed, ...during(w).filter(e => e.type === 'request').flatMap(inReply).filter(c => !c.passed).map(c => c.text)])],
      waitingMs: during(w).filter(e => e.type === 'settled' && e.cause).reduce((n, e) => n + (e.ms.lastResponse || 0), 0), clicks: during(w).filter(e => e.type === 'click').length, typed: during(w).filter(e => e.type === 'type').length, awayMs: during(w).filter(e => e.type === 'back').reduce((n, e) => n + e.awayMs, 0) }));
    const warnings = [];
    if (customers.length > 1) warnings.push(`${customers.length} customers were searched. The report treats each search as a new customer.`);
    if (!screens.length) warnings.push('No View 360 screen was recorded. Open View 360 before you stop the recording.');
    const unknown = screens.filter(s => s.stage === 'other' && s.dialog).map(s => s.dialog);
    if (unknown.length) warnings.push(`Dialogs that match no swap stage: ${[...new Set(unknown)].join(', ')}. Add their wording to stageOf in swap.js.`);

    const unmapped = [...sentences.values()].filter(s => !s.used).map(s => s.text);
    if (unmapped.length) warnings.push(`Checks that match no VetPad chip: ${unmapped.join(', ')}. Add them to CHECKS in swap.js.`);
    const unread = requests.filter(r => /^Reply not/.test(r.note || '') && !/x-component/.test(r.note)); // those are page code, not data
    const lost = ev.filter(e => e.type === 'lost');
    if (lost.length) warnings.push(`${lost.length} events could not be saved (${[...new Set(lost.map(e => e.of))].join(', ')}). This is a fault in the recorder.`);
    const holes = new Set(ev.map(e => e.screen).filter(id => id && !byId.has(id))).size;
    if (holes) warnings.push(`${holes} screens are missing from this recording, so steps on them have no stage.`);
    if (unread.length) warnings.push(`${unread.length} replies could not be recorded: ${[...new Set(unread.map(r => r.note.replace('Reply not recorded: ', '').replace(/of \d+ kB /, '')))].join(', ')}.`);

    /* A GraphQL call can hold several requests. List each one with what it asks for and returns. */
    const list = new Map();
    for (const r of requests) for (const o of operations(r).length ? operations(r) : [null]) {
      const k = o ? `${place(r)}: ${o.name}` : place(r), e = list.get(k) || { request: k, times: 0, stage: stageOfReq.get(r.id), slowestMs: 0, sends: new Set(), fields: new Set() }; list.set(k, e);
      e.times++; e.slowestMs = Math.max(e.slowestMs, r.ms);
      const under = p => !o || !o.at || p.startsWith(`${o.at}.`), short = p => (o && o.at ? p.slice(o.at.length + 1) : p).replace(/\[\d+\]/g, '[]');
      for (const [p] of r.sent || []) if (under(p) && /variables\./.test(p) || !o) e.sends.add(short(p).replace(/^variables\./, ''));
      for (const [p] of r.got || []) if (under(p) && !/__typename$/.test(p)) e.fields.add(short(p).replace(/^data\./, ''));
    }

    return {
      vetpadVersion: V.VETPAD, warnings, swaps: swapList,
      stages: V.STAGES.filter(s => s.id !== 'other').map(s => ({ id: s.id, name: s.name, seen: seenStages.includes(s.id), ms: time[s.id] || 0, vetpad: s.vetpad })),
      steps, fields, checks, anchors,
      away: { times: back.length, ms: back.reduce((n, b) => n + b.awayMs, 0) },
      endpoints: [...list.values()].map(e => ({ ...e, sends: [...e.sends], fields: [...e.fields], returns: e.fields.size }))
    };
  }

  /* Several recordings of one journey: which steps are the same every time? */
  function compare(recs) {
    const all = new Map();
    for (const r of recs) for (const s of new Map(r.summary.steps.map(s => [`${s.stage}|${s.do}|${s.on}|${s.dialog || ''}`, s]))) {
      const o = all.get(s[0]) || { stage: s[1].stage, do: s[1].do, on: s[1].on, in: 0, finds: new Set(), can: new Set(), why: s[1].why }; o.in++; o.finds.add(s[1].find); o.can.add(s[1].can); all.set(s[0], o);
    }
    return [...all.values()].map(o => ({ stage: o.stage, do: o.do, on: o.on, in: o.in, of: recs.length, sameElement: o.finds.size === 1, can: [...o.can].join(' or '), why: o.why, reliable: recs.length >= 3 && o.in === recs.length && o.finds.size === 1 && o.can.size === 1 && !o.can.has('agent') }));
  }

  const CAN = { fill: 'VetPad can fill this', open: 'VetPad can click this', after: 'VetPad can do this after your Proceed', read: 'VetPad can read this', done: 'Already automated', agent: 'Leave to the agent' };
  function markdown(rec) {
    const s = rec.summary, out = [`# ${rec.name}: what VetPad can automate`, `Recorded ${rec.startedAt.slice(0, 16).replace('T', ' ')} UTC, ${sec(rec.tookMs)}. Checked against VetPad ${s.vetpadVersion}. Customer details are placeholders: the same placeholder means the same value.`];
    const add = (title, lines) => { if (lines.length) out.push(`## ${title}\n${lines.join('\n')}`); };
    add('Check first', s.warnings.map(w => `- ${w}`));
    add('Swaps', s.swaps.map(w => `- Swap ${w.n}: ${w.outcome}. ${sec(w.tookMs)}, of which ${sec(w.waitingMs)} waiting for View 360 and ${sec(w.awayMs)} in other windows. ${w.clicks} clicks, ${w.typed} boxes filled.${w.failed.length ? ` Not passed: ${w.failed.join(', ')}.` : ''}`));
    add('Steps', s.steps.map(x => `${x.n}. **${stageName(x.stage)}**: ${x.do} ${x.key ? `${x.key} on ` : ''}"${x.on}"${x.value ? ` = ${x.value}` : ''}\n   - ${CAN[x.can]}${x.vetpad ? ` (${x.vetpad})` : ''}: ${x.why}\n   - Find it: \`${x.find}\`${x.wait ? `\n   - Wait: ${x.wait}` : ''}${x.requests?.length ? `\n   - Requests: ${x.requests.join('; ')}` : ''}${x.leadsTo ? `\n   - Leads to: ${stageName(x.leadsTo)}` : ''}`));
    const spot = a => a.map(p => `\`${p.where}\`${p.seen && p.seen !== 'seen' ? ` (${p.seen === 'scroll' ? 'needs scrolling' : 'covered'})` : ''}`).join(', ');
    add('VetPad items it could start reading', s.fields.filter(f => f.status === 'can be added').map(f => `- **${f.label}** (${f.id}): ${spot(f.at)}`));
    add('Pass or fail checks it could read', s.checks.filter(c => c.at.length).map(c => `- **${c.label}** (${c.id || 'no chip in VetPad'}), ${stageName(c.stage)}: ${c.at.map(p => `\`${p.where}\`${p.value !== undefined ? ` = ${p.value}` : ''}`).join(', ')}${c.note ? ` **${c.note}**` : ''}`));
    add('What VetPad relies on today', s.anchors.filter(a => a.screens).map(a => `- ${a.found ? 'Found' : '**Missing**'} on ${a.found} of ${a.screens} screens: ${a.what}`));
    add('Not seen in this recording', [`- Stages: ${s.stages.filter(x => !x.seen).map(x => x.name).join(', ') || 'none'}`, `- Items: ${s.fields.filter(f => !f.at.length).map(f => f.label).join(', ') || 'none'}`, `- Checks: ${s.checks.filter(c => !c.at.length).map(c => c.label).join(', ') || 'none'}`]);
    add('Time', [...s.stages.filter(x => x.seen).map(x => `- ${x.name}: ${sec(x.ms)}`), `- Away from View 360: ${s.away.times} times, ${sec(s.away.ms)}`]);
    add('Data requests', s.endpoints.map(e => `- \`${e.request}\`: ${e.times} times, slowest ${sec(e.slowestMs)}${e.sends.length ? `. Sends: ${e.sends.slice(0, 12).join(', ')}` : ''}${e.fields.length ? `. Returns: ${e.fields.slice(0, 40).join(', ')}` : ''}`));
    return out.join('\n\n') + '\n';
  }

  globalThis.V3R = Object.assign(V, { analyse, compare, markdown, stageName, CAN, sec });
})();
