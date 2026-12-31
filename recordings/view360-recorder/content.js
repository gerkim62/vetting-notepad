/* Runs in every View 360 frame. Watches what the agent does and what is visible; never clicks, types, sends or shows anything on View 360.
   Every value from the page goes to the background wrapped by mark(), which replaces it with a placeholder before it is saved. */
(() => {
  if (globalThis.__v3r) return;
  globalThis.__v3r = true;
  const { mark, couldBeName, PLAIN, VERDICT, ANCHORS, isKnownLabel, stageOf } = globalThis.V3R;
  const FLAG = 'v3r-on', isTop = window === window.top;
  const QUIET = 450, SETTLE_MAX = 15000;
  const VETPAD = '#vpad-send-box, #vpad-send-to-notepad, #vpad-undo-send, #vpad-send-to-notepad-style';
  const BUSY = '[role="progressbar"], [aria-busy="true"], .MuiCircularProgress-root, .MuiSkeleton-root, .MuiLinearProgress-root';
  const ACTIONABLE = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="combobox"], [role="checkbox"], [role="radio"], [role="switch"], [role="link"], [tabindex="0"], [onclick]';
  const INTERFACE = 'button, th, label, legend, summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="columnheader"], [role="alert"], [role="status"]';
  const PERSON = /name|owner|recipient|contact|customer|agent|user/i, NOT_PERSON = /product|bundle|plan|package|offer|tariff|site|cell|device|type|status|role|group|template|category|segment|level|operation|event|balance|\bid$/i;
  const ABOUT_PERSON = /msisdn|phone|mobile|email|given|family|first|last|birth|gender/i;
  const TICK = /^(CheckBox(Rounded|Outlined|Sharp|TwoTone)?|Check(Rounded|Outlined)?|CheckCircle\w*|Done\w*)Icon$/;
  const MARK_ICON = /^(Check|Done|Cancel|Close|Clear|Highlight|Error|Warning|DisabledByDefault|Block|Report|Indeterminate|Remove|DoNot|Dangerous|Info|Help|Priority)\w*Icon$/;
  const NOISE = /(^|\.)(dynatrace\.com|google-analytics\.com|googletagmanager\.com|analytics\.google\.com|doubleclick\.net|clarity\.ms)$/;
  const SECRET = /pass(word|code)?\b|\botp\b|\bpin ?\d?\b|\bpuk ?\d?\b|one.?time|secret|\bcvv\b|token/i;

  let on = null; // null until the background answers; then false, or { id, startedAt }
  let early = [], seq = 0;
  const FID = Math.random().toString(36).slice(2, 6);

  /* ---------- text ---------- */
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const personHint = label => PERSON.test(label || '') && !NOT_PERSON.test(label || '') ? 'name' : undefined;
  const byVetPad = el => !!(el && el.closest && el.closest(VETPAD));
  const q = (sel, root = document) => { try { return [...root.querySelectorAll(sel)]; } catch { return []; } };

  function columnOf(cell) {
    const row = cell.parentElement, at = row ? [...row.children].indexOf(cell) : -1;
    const head = cell.closest('table, [role="grid"], [role="table"]')?.querySelectorAll('th, [role="columnheader"]')[at];
    return clean(head?.textContent);
  }
  /* The label in front of a value, the same way VetPad finds it: the text element just before it. */
  function labelBefore(el) {
    const p = el.previousElementSibling;
    if (!p || el.parentElement.children.length > 3) return '';
    const t = clean(p.textContent);
    return t && t.length <= 60 && !p.querySelector('input, button') ? t : '';
  }
  /* "Line Is Not Roaming" followed by a tick or cross, in a list of at least three such lines. */
  const checkIcon = el => { const n = el.nextElementSibling, id = n && n.tagName.toLowerCase() === 'svg' && n.getAttribute('data-testid'); return id && MARK_ICON.test(id) ? n : null; };
  const checkLines = root => q('svg[data-testid]', root).map(i => i.previousElementSibling).filter(e => e && !e.childElementCount && clean(e.textContent) && checkIcon(e) && !e.closest('button'));
  function isCheck(el) { const d = checkIcon(el) && el.closest('[role="dialog"], main, body'); return !!d && checkLines(d).length > 2; }
  /* Interface wording stays readable; anything that can be about a customer is marked. The background decides what to mask in it. */
  function say(el, s) {
    s = clean(s);
    if (!s || PLAIN.test(s)) return s;
    if (el.closest(INTERFACE) && !el.closest('td, [role="gridcell"]')?.matches(':not(:has(button, [role="button"]))')) return s;
    const cell = el.closest('td, [role="gridcell"], [role="cell"]');
    if (cell) {
      if (isKnownLabel(s)) return s;
      const row = cell.parentElement;
      if (row.firstElementChild === cell && [...row.children].some(c => VERDICT.test(clean(c.textContent)))) return s;
      return mark(s, personHint(columnOf(cell)));
    }
    if (isKnownLabel(s) || s.endsWith(':')) return s;
    if (isCheck(el)) return s;
    if (couldBeName(s)) return mark(s, s === s.toUpperCase() ? 'name' : undefined);
    const label = labelBefore(el);
    if (label) return /status|result|reason|outcome|check|message/i.test(label) || VERDICT.test(s) ? s : mark(s, personHint(label));
    if (/(^|\s)[a-z]{2,}(\s|$|[,.])/.test(s) && s.split(' ').length > 2) return s; // a sentence: digits and known names in it are still masked
    const next = el.nextElementSibling;
    if (next && clean(next.textContent) && !next.matches('button, svg') && s.length <= 60) return s; // it is a label
    if (el.closest('h1, h2, h3, h4, h5, h6, [role="heading"], nav, dt') && !/^[A-Z'’]{2,}( [A-Z'’]{2,})+$/.test(s)) return s;
    return mark(s);
  }
  const sayAll = (el, max = 160) => {
    const out = []; let n = 0;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode() && n < max) { const p = w.currentNode.parentElement, t = clean(w.currentNode.data); if (t && p && !p.closest('style, script')) { out.push(say(p, t)); n += t.length; } }
    return out.join(' ');
  };

  /* ---------- visibility ---------- */
  const shown = el => { try { if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; } catch { return false; } };
  /* 'seen': on screen now. 'scroll': outside the window. 'covered': behind something, such as a dialog. */
  function seen(el) {
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return 'scroll';
    const top = document.elementFromPoint(x, y);
    return !top || el.contains(top) || top.contains(el) ? 'seen' : 'covered';
  }
  const openDialog = () => q('[role="dialog"], dialog[open], [aria-modal="true"]').filter(shown).pop() || null;
  const titleOf = d => { if (!d) return ''; const id = d.getAttribute('aria-labelledby'), h = (id && document.getElementById(id)) || d.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]'); if (h) return say(h, h.textContent); const p = q('p', d).find(e => !e.childElementCount && clean(e.textContent)), t = p ? say(p, p.textContent) : ''; return clean(d.getAttribute('aria-label')) || (t.startsWith('\u0001') || t.length > 80 ? '' : t); };
  const busy = () => q(BUSY).some(shown);

  /* ---------- finding an element again ---------- */
  const quote = s => `"${String(s).replace(/["\\]/g, '\\$&')}"`;
  const steady = id => id && !/\d{2,}|^:|^_r_|^mui-|^radix|^headless/i.test(id);
  const roleOf = el => el.getAttribute('role') || ({ BUTTON: 'button', A: 'link', SELECT: 'combobox', TEXTAREA: 'textbox' })[el.tagName] || (el.tagName === 'INPUT' ? ({ checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button' })[el.type] || 'textbox' : '');

  function labelOf(el) {
    const by = el.getAttribute('aria-labelledby');
    return clean(el.labels?.[0]?.textContent) || clean(el.getAttribute('aria-label')) || clean(by && by.split(' ').map(i => document.getElementById(i)?.textContent || '').join(' ')) || clean(el.getAttribute('placeholder')) || clean(el.closest('fieldset')?.querySelector('legend')?.textContent) || clean(el.getAttribute('name'));
  }
  const iconOf = el => el.querySelector('svg[data-testid]')?.getAttribute('data-testid') || undefined;
  /* What an icon-only button belongs to: the first wording in the closest box that has any. */
  function nearText(el) {
    for (let e = el.parentElement, i = 0; e && i < 4; e = e.parentElement, i++) {
      if (!clean(e.textContent)) continue;
      const leaf = q('p, span, h1, h2, h3, h4, h5, h6, label, div', e).find(x => !x.childElementCount && clean(x.textContent)), t = leaf ? say(leaf, leaf.textContent) : '';
      return t.length <= 80 && !t.startsWith('\u0001') ? t : '';
    }
    return '';
  }
  function path(el) {
    const parts = [];
    for (let e = el; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
      if (steady(e.id)) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
      const same = e.parentElement ? [...e.parentElement.children].filter(c => c.tagName === e.tagName) : [e];
      parts.unshift(e.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''));
      if (parts.length > 1 && q(parts.join(' > ')).length === 1) break;
    }
    return parts.join(' > ');
  }
  /* Ways to find it, sturdiest first, each with how many elements it matches right now. `best` is the first that matches exactly one. */
  function locate(el) {
    const tag = el.tagName.toLowerCase(), out = [], scope = el.closest('[role="dialog"]') ? '[role="dialog"] ' : '';
    const css = sel => out.push({ by: 'css', sel, n: q(sel).length });
    for (const a of ['data-testid', 'data-test', 'data-cy']) if (el.hasAttribute(a)) css(`[${a}=${quote(el.getAttribute(a))}]`);
    if (el.getAttribute('name')) css(`${scope}${tag}[name=${quote(el.getAttribute('name'))}]`);
    if (steady(el.id)) css(`#${CSS.escape(el.id)}`);
    if (el.getAttribute('aria-label')) css(`${scope}${tag}[aria-label=${quote(el.getAttribute('aria-label'))}]`);
    const role = roleOf(el), text = clean(el.textContent);
    if (role && text && text.length <= 60) {
      const like = el.getAttribute('role') ? `[role=${quote(role)}]` : tag;
      out.push({ by: 'text', sel: scope + like, text: sayAll(el, 60), n: q(scope + like).filter(e => clean(e.textContent) === text).length });
    }
    if (tag === 'input' && el.getAttribute('placeholder')) css(`${scope}input[placeholder=${quote(el.getAttribute('placeholder'))}]`);
    const label = !role && labelBefore(el);
    if (label && !say(el.previousElementSibling, label).startsWith('\u0001')) out.push({ by: 'label', text: label, n: q('p, h1, h2, h3, h4, h5, h6, span, dt, div, td, label').filter(e => !e.childElementCount && clean(e.textContent) === label).length });
    const near = role === 'button' && !text && nearText(el);
    if (near) out.push({ by: 'near', sel: scope + tag, text: near, icon: iconOf(el), n: q(scope + tag).filter(b => iconOf(b) === iconOf(el) && !clean(b.textContent) && nearText(b) === near).length });
    css(path(el));
    return { best: out.find(o => o.n === 1) || null, all: out };
  }

  /* ---------- describing elements ---------- */
  const secret = el => el.type === 'password' || SECRET.test(`${el.name || ''} ${el.id || ''} ${el.autocomplete || ''} ${labelOf(el)}`);
  const valueOf = el => secret(el) ? '‹secret›' : el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.tagName === 'SELECT' ? clean(el.selectedOptions[0]?.text) : el.value ? mark(el.value, personHint(labelOf(el))) : '';
  function target(el) {
    const d = openDialog(), t = { role: roleOf(el) || el.tagName.toLowerCase(), label: /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? labelOf(el) : sayAll(el, 80) || clean(el.getAttribute('aria-label') || el.getAttribute('title')), find: locate(el), seen: seen(el) };
    if (el.name) t.name = el.name;
    if (el.type) t.type = el.type;
    if (d && d.contains(el)) t.dialog = titleOf(d) || 'untitled';
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') t.disabled = true;
    if (iconOf(el)) t.icon = iconOf(el);
    if (!t.label) t.near = nearText(el) || undefined;
    if (byVetPad(el)) t.addedBy = 'VetPad';
    return t;
  }

  /* ---------- the visible screen ---------- */
  function screen() {
    const dialog = openDialog(), root = dialog || document.body;
    if (!root) return null;
    const uiOnly = [], take = (list, max, fn) => list.filter(shown).slice(0, max).map(fn);
    const fields = take(q('input:not([type="hidden"]), select, textarea', root), 60, el => {
      const f = { label: labelOf(el), name: el.name || undefined, type: el.type, value: valueOf(el), find: locate(el).best, seen: seen(el) };
      if (el.required || el.getAttribute('aria-required') === 'true') f.required = true;
      if (el.disabled || el.readOnly) f.locked = true;
      if (el.maxLength > 0) f.maxLength = el.maxLength;
      if (el.getAttribute('aria-invalid') === 'true') f.invalid = true;
      if (el.tagName === 'SELECT') f.options = [...el.options].slice(0, 40).map(o => clean(o.text));
      return f;
    });
    const buttons = take(q('button, [role="button"], [role="menuitem"]', root), 80, el => ({ text: sayAll(el, 80) || clean(el.getAttribute('aria-label') || el.getAttribute('title')), icon: clean(el.textContent) ? undefined : iconOf(el), disabled: el.disabled || el.getAttribute('aria-disabled') === 'true' || undefined, seen: seen(el), addedBy: byVetPad(el) ? 'VetPad' : undefined }));
    const tabs = take(q('[role="tab"]', root), 40, el => ({ text: sayAll(el, 60), open: el.getAttribute('aria-selected') === 'true' || undefined, panel: el.getAttribute('aria-controls') || undefined }));
    const pairs = [];
    const verdicts = q('td, p, span, div, li, dd, [role="gridcell"]', root).filter(el => !el.childElementCount && VERDICT.test(clean(el.textContent)) && shown(el)).length;
    for (const el of q('p, span, h1, h2, h3, h4, h5, h6, dt, label, div', root)) {
      if (pairs.length >= 200) break;
      if (el.childElementCount || byVetPad(el) || el.closest('button, [role="tab"], thead')) continue;
      const text = clean(el.textContent);
      if (!text) continue;
      const next = el.nextElementSibling, value = clean(next?.textContent);
      if (!value || value.length > 120 || text.length > 60 || el.previousElementSibling && labelBefore(el) && !el.matches('dt') || next.querySelector('p, table, input, button') || next.matches('input, button, svg') || !shown(el)) continue;
      const label = say(el, text);
      if (label.startsWith('\u0001')) continue;
      pairs.push({ label, value: next.childElementCount ? sayAll(next, 120) : say(next, value), seen: seen(next) });
    }
    const tables = take(q('table, [role="grid"], [role="table"]', root), 12, el => {
      const rows = q('tbody tr, [role="row"]:has([role="gridcell"], [role="cell"])', el), cells = r => [...r.children].map(c => c.childElementCount ? sayAll(c, 120) : say(c, c.textContent));
      const near = el.closest('[role="tabpanel"]'), tab = near && q('[role="tab"]').find(t => t.getAttribute('aria-controls') === near.id);
      return { columns: q('th, [role="columnheader"]', el).map(h => clean(h.textContent)), rowCount: rows.length, rows: rows.slice(0, 12).map(cells), tab: tab ? clean(tab.textContent) : undefined, find: { by: 'css', sel: path(el) }, seen: seen(el) };
    });
    const messages = take(q('[role="alert"], [role="status"], .MuiSnackbar-root, .MuiAlert-message'), 8, el => sayAll(el, 300)).filter(Boolean);
    const headings = take(q('h1, h2, h3, h4, h5, h6, [role="heading"]', root), 30, el => sayAll(el, 80));
    // passed: a tick. Anything else is kept with its icon and colour, because no failed check has been recorded yet.
    const checks = checkLines(root).filter(shown).slice(0, 40).map(el => ({ text: say(el, el.textContent), passed: TICK.test(checkIcon(el).getAttribute('data-testid')), icon: checkIcon(el).getAttribute('data-testid'), color: getComputedStyle(checkIcon(el)).color }));
    const lines = take(q('p, span, li, div', root).filter(el => !el.childElementCount && clean(el.textContent).length > 2 && !el.closest('button, table, [role="tab"], [role="grid"]') && !byVetPad(el)), 150, el => say(el, el.textContent)).filter(s => !s.startsWith('\u0001'));

    const text = clean(root.innerText).slice(0, 20000), title = titleOf(dialog);
    const stage = stageOf({ text, messages: q('[role="alert"], [role="status"], .MuiSnackbar-root').filter(shown).map(e => clean(e.textContent)).join(' '), status: q('#status-component', root).filter(shown).map(e => clean(e.textContent)).join(' '), checks: checks.length, dialogTitle: title, fields: q('input, select, textarea', root).filter(shown).map(el => `${labelOf(el)} ${el.name || ''}`), verdicts });
    const anchors = {};
    for (const a of ANCHORS) if (a.at.includes(stage)) anchors[a.id] = a.css ? q(a.css).length : q(a.tags || 'p, h1, h2, h3, h4, h5, h6, span').filter(e => (a.tags || !e.childElementCount) && a.text.test(clean(e.textContent))).length;
    const box = document.getElementById('hodari-calling-number');
    const customer = /^Search Results (?:of|for)\s*:\s*(\d{9,12})$/i.exec(q('p').map(e => clean(e.textContent)).find(t => /^Search Results (?:of|for)\s*:/i.test(t)) || '');
    const s = { stage, page: where(location.href), title: clean(document.title), dialog: dialog ? title || 'untitled' : undefined, customer: customer ? mark(customer[1]) : undefined, callerBox: box?.value ? mark(box.value) : undefined, headings, tabs, fields, buttons, pairs, tables, checks, messages, lines: [...new Set(lines)], anchors, scroll: { y: Math.round(scrollY), height: document.documentElement.scrollHeight, window: innerHeight } };
    // What makes it "the same screen": its structure, not its values.
    s.kind = hash(JSON.stringify([stage, s.dialog, tabs.map(t => [t.text, t.open]), fields.map(f => f.label), buttons.map(b => b.text), pairs.map(p => p.label), checks.map(c => [c.text, c.icon, c.color]), tables.map(t => t.columns), headings.length]).replace(/\u0001[^\u0002]*\u0002/g, ''));
    return s;
  }
  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function where(href) {
    try {
      const u = new URL(href, location.href);
      const p = u.pathname.split('/').map(x => /^[0-9a-f-]{16,}$/i.test(x) || /^[\w=+-]{24,}$/.test(x) ? ':id' : decodeURIComponent(x)).join('/');
      return (u.origin === location.origin ? '' : u.origin) + p + ([...u.searchParams].length ? '?' + [...u.searchParams].map(([k, v]) => `${k}=${SECRET.test(k) || /code|state|session/i.test(k) ? '‹secret›' : mark(v)}`).join('&') : '');
    } catch { return ''; }
  }

  /* The page's DOM with values masked, without styles, scripts and drawings. */
  const KEEP = /^(id|name|role|type|for|disabled|readonly|required|hidden|tabindex|colspan|maxlength|data-(testid|test|cy|field|id|rowindex|colindex)|aria-(label|labelledby|controls|selected|expanded|hidden|modal|haspopup|checked|disabled|required|invalid|describedby|busy))$/;
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function dom(node = document.body, budget = { left: 300000 }) {
    if (!node || budget.left < 0) return '';
    if (node.nodeType === 3) { const t = clean(node.data); const s = t ? esc(say(node.parentElement, t)) : ''; budget.left -= s.length; return s; }
    if (node.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|LINK|META)$/.test(node.tagName)) return '';
    const tag = node.tagName.toLowerCase();
    if (tag === 'svg') return `<svg${node.getAttribute('data-testid') ? ` data-testid="${esc(node.getAttribute('data-testid'))}"` : ''}/>`;
    let a = '';
    for (const { name, value } of node.attributes) if (KEEP.test(name)) a += ` ${name}="${esc(value.slice(0, 120))}"`;
    const mui = [...node.classList].filter(c => /^Mui[A-Z]\w+-(root|error|disabled)$|^Mui-/.test(c)).slice(0, 3);
    if (mui.length) a += ` class="${mui.join(' ')}"`;
    if (node.placeholder) a += ` placeholder="${esc(node.placeholder)}"`;
    if (node.getAttribute('href')) a += ` href="${esc(where(node.href))}"`;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName)) a += ` value="${esc(valueOf(node))}"`;
    if (getComputedStyle(node).display === 'none') a += ' data-not-shown';
    budget.left -= tag.length * 2 + a.length + 5;
    const kids = tag === 'textarea' ? '' : [...(node.shadowRoot ? node.shadowRoot.childNodes : []), ...node.childNodes].map(c => dom(c, budget)).join('');
    return /^(input|br|hr|img)$/.test(tag) ? `<${tag}${a}>` : `<${tag}${a}>${kids}</${tag}>`;
  }

  /* ---------- sending ---------- */
  function emit(type, data) {
    if (on === false) return null;
    const ev = { type, id: `${FID}${++seq}`, ts: Date.now(), ...(isTop ? {} : { frame: where(location.href) }), ...data };
    if (on === null) early.push(ev); else post(ev);
    return ev.id;
  }
  function post(ev) { try { chrome.runtime.sendMessage({ t: 'ev', rec: on.id, ev }).catch(() => {}); } catch { stopHere(); } } // the extension was reloaded

  /* ---------- waiting for the screen to settle ---------- */
  let cause = null, windowStart = 0, firstChange = 0, lastChange = 0, lastResponse = 0, busyFrom = 0, busyTo = 0, timer = 0, pending = new Set(), requests = [], lastKind = '', lastScreen = '', screenId = null, dirty = true;
  function poke(change) {
    if (on === false) return;
    const now = Date.now();
    if (!windowStart) { windowStart = now; firstChange = lastChange = lastResponse = busyFrom = busyTo = 0; }
    if (change) { firstChange ||= now; lastChange = now; dirty = true; }
    clearTimeout(timer);
    timer = setTimeout(settle, QUIET);
  }
  function checkBusy() {
    if (busy()) { busyFrom ||= Date.now(); busyTo = 0; return true; }
    if (busyFrom && !busyTo) busyTo = Date.now();
    return false;
  }
  function settle(force) {
    if (!on) { if (on === null) timer = setTimeout(settle, 200); return; }
    const now = Date.now(), waiting = checkBusy() || pending.size > 0;
    if (waiting && force !== true && now - windowStart < SETTLE_MAX) { timer = setTimeout(settle, 150); return; }
    const from = cause ? cause.ts : windowStart, since = t => t ? Math.max(0, t - from) : undefined;
    const s = dirty || !screenId ? screen() : null;
    dirty = false;
    if (s) {
      const same = JSON.stringify({ ...s, scroll: 0 });
      if (same !== lastScreen) {
        lastScreen = same;
        screenId = emit('screen', { ...s, dom: s.kind === lastKind ? undefined : dom() });
        lastKind = s.kind;
      }
    }
    if (cause || requests.length) emit('settled', { cause: cause?.id, screen: screenId, requests, gaveUp: waiting && force !== true || undefined, movedOn: force === true || undefined, ms: { firstChange: since(firstChange), lastChange: since(lastChange), lastResponse: since(lastResponse), loadingGone: since(busyTo) } });
    cause = null; windowStart = 0; requests = [];
  }
  let ticking = false;
  new MutationObserver(records => {
    if (on === false || records.every(r => byVetPad(r.target))) return;
    if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; checkBusy(); }); }
    poke(true);
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-hidden', 'aria-selected', 'aria-expanded', 'aria-busy', 'aria-disabled', 'open', 'value', 'data-call'] });

  /* ---------- requests ---------- */
  const started = new Map();
  document.addEventListener('v3r:net', e => {
    if (on === false) return;
    let d; try { d = JSON.parse(e.detail); } catch { return; }
    if (d.at === 'start') { if (NOISE.test(new URL(d.url).hostname)) return; started.set(d.id, d); pending.add(d.id); setTimeout(() => pending.delete(d.id), SETTLE_MAX); poke(); return; }
    const s = started.get(d.id);
    pending.delete(d.id); started.delete(d.id);
    if (!s) return;
    lastResponse = d.t;
    const signIn = /auth|login|token|oauth|sso|session|signin/i.test(new URL(s.url).pathname);
    requests.push(emit('request', { ts: s.t, method: s.method, url: where(s.url), status: d.status, ms: d.t - s.t, sent: signIn ? undefined : leaves(s.body), got: signIn ? undefined : leaves(d.body), note: signIn ? 'Sign-in request: contents not recorded' : d.why ? `Reply not recorded: ${d.why}` : undefined }));
    poke();
  });
  /* A JSON body as [path, value] lines. Lists keep their first 3 items. */
  function leaves(body) {
    if (!body) return undefined;
    if (/^\s*--/.test(body)) body = (body.split(/\r?\n/).find(l => /^\s*[{[]/.test(l)) || ''); // a reply sent in parts: the first part has the data
    let json; try { json = JSON.parse(body); } catch { try { const p = [...new URLSearchParams(body)]; if (!/^[\w.[\]-]+=/.test(body)) return undefined; json = Object.fromEntries(p); } catch { return undefined; } }
    const out = []; let stopAt = 500;
    (function walk(v, at, key, person) {
      if (out.length >= stopAt) return;
      if (v && v.__v3rCount) { out.push([`${at}[]`, `${v.__v3rCount} items`]); v.first.forEach((x, i) => walk(x, `${at}[${i}]`, key)); return; }
      if (Array.isArray(v)) { out.push([`${at}[]`, `${v.length} items`]); v.slice(0, at === '' ? 20 : key === 'checkList' ? 40 : 3).forEach((x, i) => { if (at === '') stopAt = out.length + 500; walk(x, `${at}[${i}]`, key); }); return; } // a batch keeps all its requests, a check list all its checks
      if (v && typeof v === 'object') {
        // { name: "Swap History", status: "PASS" } describes a check, not a person.
        const check = Object.values(v).some(x => typeof x === 'string' && VERDICT.test(x));
        const person = Object.keys(v).some(k => ABOUT_PERSON.test(k));
        for (const [k, x] of Object.entries(v)) if (check && typeof x === 'string' && isKnownLabel(x)) out.push([at ? `${at}.${k}` : k, x]); else walk(x, at ? `${at}.${k}` : k, k, person);
        return;
      }
      if (/^(operationName|__typename)$/.test(key)) { out.push([at, String(v)]); return; }
      if (key === 'query' && /^\s*(query|mutation|subscription|fragment|\{)/.test(v)) { out.push([at, clean(v.replace(/"(?:[^"\\]|\\.)*"/g, '"…"')).slice(0, 3000)]); return; }
      if (SECRET.test(key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '))) { out.push([at, '‹secret›']); return; }
      if (v === null || typeof v === 'boolean') { out.push([at, v]); return; }
      const s = String(v);
      const readable = /(status|state|code|type|result|reason|message|description|category|flag|outcome)$/i.test(key) && !PERSON.test(key) && typeof v === 'string';
      out.push([at, s === '' || readable ? s.slice(0, 200) : mark(s.slice(0, 300), key === 'name' && !person ? undefined : personHint(key))]);
    })(json, '', '');
    return out;
  }

  /* ---------- actions ---------- */
  function act(type, data, ts = Date.now()) {
    // The agent can act before the page has been quiet for long enough. Save what they were looking at first, or that screen is lost.
    if (on && (windowStart || cause)) settle(true);
    const id = emit(type, { ts, screen: screenId, ...data });
    if (id) { cause = { id, ts }; windowStart = 0; poke(); }
    return id;
  }
  let typing = null, pasted = null;
  const isBox = el => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|reset|image|file|range|color|hidden)$/.test(el.type);
  function finishTyping() {
    if (!typing) return;
    const { el, how, t0, ts } = typing; clearTimeout(typing.timer); typing = null;
    act('type', { target: target(el), value: valueOf(el) || '(emptied)', how, tookMs: ts - t0 }, ts);
  }
  const listen = (type, fn) => document.addEventListener(type, e => { if (on !== false) fn(e); }, true);
  listen('input', e => {
    const el = e.target;
    if (!isBox(el)) return;
    if (typing && typing.el !== el) finishTyping();
    const how = !e.isTrusted ? 'filled by an extension or the page' : e.inputType === 'insertFromPaste' || pasted === el ? 'pasted' : 'typed';
    typing ||= { el, how, t0: Date.now() };
    if (how === 'pasted') typing.how = how;
    pasted = null;
    typing.ts = Date.now(); dirty = true;
    clearTimeout(typing.timer);
    typing.timer = setTimeout(finishTyping, 900);
  });
  listen('focusout', finishTyping);
  listen('click', e => {
    if (!(e.target instanceof Element)) return;
    finishTyping();
    const el = e.target.closest(ACTIONABLE) || e.target;
    if (isBox(el) || el.tagName === 'SELECT' || el.tagName === 'LABEL' && isBox(el.control)) return; // only puts the cursor there
    act('click', { target: target(el), how: e.isTrusted ? undefined : 'clicked by an extension or the page' });
  });
  listen('change', e => {
    const el = e.target;
    if (el.tagName === 'SELECT') act('choose', { target: target(el), value: clean(el.selectedOptions[0]?.text) });
  });
  listen('keydown', e => {
    if (!/^(Enter|Escape)$/.test(e.key) && !(e.key.length === 1 && (e.ctrlKey || e.altKey) && !/^[cvxaz]$/i.test(e.key))) return;
    finishTyping();
    if (e.target instanceof Element) act('key', { key: (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + e.key, target: target(e.target) });
  });
  listen('paste', e => { pasted = e.target; });
  listen('copy', e => {
    const box = isBox(e.target) ? e.target : null, sel = getSelection();
    const text = clean(box ? box.value.slice(box.selectionStart, box.selectionEnd) : String(sel));
    const el = box || (sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode);
    if (text && el instanceof Element) emit('copy', { screen: screenId, value: box && secret(box) ? '‹secret›' : mark(text.slice(0, 300), personHint(labelBefore(el))), label: box ? labelOf(box) : labelBefore(el), find: locate(el).best });
  });
  let scrollTimer = 0;
  listen('scroll', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(() => emit('scroll', { screen: screenId, y: Math.round(scrollY) }), 600); });
  let left = 0;
  if (isTop) {
    addEventListener('blur', () => setTimeout(() => { if (on && !document.hasFocus()) { left = Date.now(); emit('left', { ts: left, screen: screenId }); } }, 50));
    addEventListener('focus', () => { if (on && left) emit('back', { screen: screenId, awayMs: Date.now() - left }); left = 0; });
  }
  addEventListener('pagehide', finishTyping);

  /* ---------- on and off ---------- */
  function setState(rec) {
    const was = on;
    if (rec && was && was.id === rec.id) return;
    if (was) { finishTyping(); }
    on = rec || false;
    try { if (on) sessionStorage.setItem(FLAG, '1'); else sessionStorage.removeItem(FLAG); } catch { /* storage blocked */ }
    document.dispatchEvent(new CustomEvent(on ? 'v3r:on' : 'v3r:off'));
    clearTimeout(timer); windowStart = 0; cause = null; lastKind = lastScreen = ''; dirty = true;
    if (on) { early.forEach(post); early = []; poke(true); } else { early = []; started.clear(); pending.clear(); requests = []; screenId = null; }
  }
  const stopHere = () => setState(null);
  chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m.t === 'flush') { finishTyping(); clearTimeout(timer); if (windowStart) settle(true); reply({ ok: true }); } else if (m.t === 'state') { setState(m.rec); reply({ ok: true }); } });
  chrome.runtime.sendMessage({ t: 'state?' }).then(r => { if (on === null) setState(r?.rec); }, () => { if (on === null) setState(null); });
})();
