/* Replaces customer details with placeholders such as ‹phone#1:254xxxxxxxxx›.
   The same value always gets the same placeholder within one recording, in any format (0712…, 254712…, "1,250.00", 1250),
   so the report can still tell that "the number typed here is the number shown there". The list of real values
   lives in memory only and is thrown away when the recording stops. Placeholders are counters, not hashes, so they cannot be reversed. */
(() => {
  const OPEN = '\u0001'; // see mark.js
  const MARKED = /\u0001(?:([a-z]+)\u0003)?([^\u0002]*)\u0002/g;
  const TOKEN = /‹[a-z]+(?:#\d+)?(?::[^›]*)?›/g;
  // M-PESA receipts (ABC1DE2FG3) and order numbers (1-0ABCDE1-1). Capitals and digits only, so ordinary words and element IDs do not match.
  const REF = String.raw`(?:[A-Z]?\d-(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,}(?:-\d+)?|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,20})`;
  const REF_ONE = new RegExp(`^${REF}$`), REF_ALL = new RegExp(`(?<![\\w#-])${REF}(?![\\w-])`, 'g');
  /* Written by the recorder or by View 360's developers, never by or about a customer. Masking them broke the report in 1.0.0:
     "click" had been learned as a name, so every click lost its type. */
  const OWN = new Set(['type', 'id', 'kind', 'stage', 'screen', 'cause', 'requests', 'how', 'seen', 'by', 'role', 'method', 'panel', 'icon', 'color', 'note', 'addedBy']);
  const CODE_PATH = /(^|\.)(operationName|__typename|query)$/;
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const two = n => String(n).padStart(2, '0');

  function dateKey(s) {
    let m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s))) return `${m[1]}-${two(m[2])}-${two(m[3])}`;
    if ((m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})(?:[ ,T].*)?$/.exec(s))) return `${m[3]}-${two(m[2])}-${two(m[1])}`;
    if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[-/. ]([a-z]{3})[a-z]*[-/. ,]+(\d{4})(?:[ ,T].*)?$/i.exec(s)) && MONTHS.includes(m[2].toLowerCase())) return `${m[3]}-${two(MONTHS.indexOf(m[2].toLowerCase()) + 1)}-${two(m[1])}`;
    if ((m = /^([a-z]{3})[a-z]*[-/. ]+(\d{1,2})[ ,]+(\d{4})(?:[ ,T].*)?$/i.exec(s)) && MONTHS.includes(m[1].toLowerCase())) return `${m[3]}-${two(MONTHS.indexOf(m[1].toLowerCase()) + 1)}-${two(m[2])}`;
    return null;
  }

  function classify(raw) {
    const s = raw.replace(/\s+/g, ' ').trim();
    const compact = s.replace(/[\s-]/g, '');
    const phone = /^(?:\+?254|0)?([17]\d{8})$/.exec(compact);
    if (phone) return { kind: 'phone', key: 'p:' + phone[1] };
    if (/^\d{15,22}[a-z]?$/i.test(compact)) return { kind: 'serial', key: 's:' + compact.toUpperCase() };
    if (REF_ONE.test(s)) return { kind: 'ref', key: 'r:' + s };
    const d = dateKey(s);
    if (d) return { kind: 'date', key: 'd:' + d };
    if (/^\S+@\S+\.\S+$/.test(s)) return { kind: 'email', key: 'e:' + s.toLowerCase() };
    const money = /^(?:(?:kes|ksh|kshs)\.?\s*)?(-?[\d,]*\.?\d+)(?:\s*(?:kes|ksh|kshs)\.?|\s*\/[-=])?$/i.exec(s);
    if (money && /\d/.test(money[1])) {
      const n = Number(money[1].replace(/,/g, '')), digits = money[1].replace(/\D/g, '').length;
      if (n === 0) return { kind: 'zero' };
      return { kind: /[,.]|kes|ksh/i.test(s) ? 'amount' : digits < 3 ? 'small' : /^(19|20)\d\d$/.test(s) ? 'year' : 'number', key: 'n:' + n };
    }
    // Any other run of digits ("1234-567", a date range). It must not count as text, or masking the text would find the same number again without end.
    if (/^[+\d][\d\s,.+-]*$/.test(s)) return { kind: 'number', key: 'x:' + compact };
    return { kind: 'text', key: 't:' + s.toUpperCase() };
  }

  /* Keeps the format, not the content. */
  function shape(raw, kind) {
    const s = raw.replace(/\s+/g, ' ').trim();
    if (kind === 'phone') return s.replace(/^(\+?254|0)?(.*)$/, (_, a, b) => (a || '') + b.replace(/\d/g, 'x'));
    if (kind === 'text' || kind === 'name') return `${s.split(' ').length}w`;
    if (kind === 'email') return 'x@x';
    return (/kes|ksh/i.test(s) ? s : s.replace(/[a-z]/gi, 'a')).replace(/\d/g, 'x').slice(0, 30);
  }

  class Masker {
    constructor(saved) {
      this.map = new Map(saved ? saved.map : []);     // key -> token name, for example "phone#1"
      this.count = saved ? saved.count : {};
      this.words = new Map(saved ? saved.words : []); // words of people's names and longer values -> token name
      this.rx = null;
    }
    save() { return { map: [...this.map], count: this.count, words: [...this.words] }; }

    token(raw, hint) {
      const s = String(raw).replace(/\s+/g, ' ').trim();
      if (!s) return '';
      if (globalThis.V3R.PLAIN.test(s) || hint !== 'name' && allCommon(s)) return s;
      const c = classify(s);
      if (c.kind === 'zero' || c.kind === 'small') return s; // 0, or a count such as "11 of 11"
      // Ordinary wording stays readable. Only the names, numbers and references inside it are masked.
      if (c.kind === 'text' && hint !== 'name' && !couldBeName(s)) return this.scrub(namesIn(s, n => this.token(n, 'name')));
      const kind = c.kind === 'text' && hint === 'name' ? 'name' : c.kind;
      let name = this.map.get(c.key);
      if (!name) {
        this.count[kind] = (this.count[kind] || 0) + 1;
        name = `${kind}#${this.count[kind]}`;
        this.map.set(c.key, name);
      }
      if (c.kind === 'text') {
        const add = (w, n) => { if (!this.words.has(w)) { this.words.set(w, n); this.rx = null; } };
        if (hint === 'name' && looksLikeName(s)) for (const w of s.toUpperCase().split(/[^\p{L}'’]+/u)) if (w.length > 2 && !globalThis.V3R.PLAIN.test(w) && !globalThis.V3R.COMMON.has(w)) add(w, name);
        if (s.includes(' ') && s.length > 6 && !globalThis.V3R.isKnownLabel(s) && !allCommon(s)) add(s.toUpperCase(), name);
      }
      return `‹${name}:${shape(s, kind)}›`;
    }

    /* Finds details that slipped into interface text: known names, long numbers, emails. Leaves existing placeholders alone. */
    scrub(s) {
      let out = '', last = 0;
      for (const m of s.matchAll(TOKEN)) { out += this.plain(s.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
      return out + this.plain(s.slice(last));
    }
    /* Identifiers and addresses: numbers, emails and references are masked, words are not. */
    code(s) {
      s = s.replace(MARKED, (_, hint, raw) => this.token(raw, hint)).replace(/[\u0001-\u0003]/g, '');
      return s.split(TOKEN_SPLIT).map(p => TOKEN_ONE.test(p) ? p : this.numbers(p.replace(EMAIL, m => this.token(m)))).join('');
    }
    /* An identifier has no spaces. Anything with a space can be about a person. */
    codeOrText(s) { return /\s/.test(s.replace(MARKED, '')) ? this.text(s) : this.code(s); }
    numbers(s) {
      return s.replace(REF_ALL, m => this.token(m)).split(TOKEN_SPLIT).map(p => TOKEN_ONE.test(p) ? p : p.replace(/\+?\d(?:[\d,]|[ -](?=\d{3}))*(?:\.\d+)?/g, m => m.replace(/\D/g, '').length >= 4 ? this.token(m) : m)).join('');
    }
    plain(s) {
      if (!s) return s;
      s = s.replace(EMAIL, m => this.token(m));
      if (this.words.size) {
        if (!this.rx) this.rx = new RegExp(`(?<![\\p{L}\\p{N}_#])(${[...this.words.keys()].sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
        s = s.split(TOKEN_SPLIT).map(p => TOKEN_ONE.test(p) ? p : p.replace(this.rx, m => `‹${this.words.get(m.toUpperCase())}:${shape(m, 'text')}›`)).join('');
      }
      return s.split(TOKEN_SPLIT).map(p => TOKEN_ONE.test(p) ? p : this.numbers(p)).join('');
    }

    text(s) {
      if (!s.includes(OPEN)) return this.scrub(s);
      // Two passes: first learn and replace every marked value, then scrub the text around them.
      return this.scrub(s.replace(MARKED, (_, hint, raw) => this.token(raw, hint)).replace(/[\u0001-\u0003]/g, ''));
    }
    dom(s) {
      return s.replace(/<[^>]*>|[^<]+/g, part => part[0] !== '<' ? this.text(part) : part.replace(/="([^"]*)"/g, (_, v) => `="${this.codeOrText(v)}"`));
    }
    /* One recorded event. Safe to run again on its own result. */
    deep(v, key) {
      if (typeof v === 'string') {
        if (OWN.has(key) && !v.includes(OPEN)) return v;
        if (key === 'url' || key === 'page' || key === 'frame' || key === 'name') return this.codeOrText(v);
        if (key === 'sel') return v.replace(/"((?:[^"\\]|\\.)*)"|[^"]+/g, (m, quoted) => quoted === undefined ? this.code(m) : `"${this.codeOrText(quoted)}"`);
        if (key === 'dom') return this.dom(v);
        return this.text(v);
      }
      if (Array.isArray(v)) {
        if (key === 'sent' || key === 'got') return v.map(([path, x]) => [this.codeOrText(path), typeof x !== 'string' || /^\d+ items$/.test(x) ? x : CODE_PATH.test(path) ? this.code(x) : this.text(x)]);
        return v.map(x => this.deep(x, key));
      }
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.deep(x, k)]));
      return v;
    }
  }
  const EMAIL = /[^\s<>"'=()]+@[^\s<>"'=()]+\.[a-z]{2,}/gi;
  /* Text made only of interface words says nothing about a customer. */
  function allCommon(s) {
    const w = s.toUpperCase().match(/\p{L}+/gu);
    return !!w && !/\d{3}|@/.test(s) && w.every(x => globalThis.V3R.COMMON.has(x));
  }
  const { looksLikeName, couldBeName } = globalThis.V3R;
  /* Names inside a longer value: "B2C Payment - KIPTOO BARASA". Two or more capitalised words in a row that are not interface wording. */
  const NAME_RUN = /(?<![\p{L}\p{N}‹#:])\p{Lu}[\p{L}'’]+(?: \p{Lu}[\p{L}'’]+)+/gu;
  function namesIn(s, token) {
    return s.replace(NAME_RUN, run => {
      const out = []; let name = [];
      const flush = () => { if (name.length) out.push(name.length > 1 ? token(name.join(' ')) : name[0]); name = []; };
      for (const w of run.split(' ')) if (globalThis.V3R.COMMON.has(w.toUpperCase())) { flush(); out.push(w); } else name.push(w);
      flush(); return out.join(' ');
    });
  }
  const TOKEN_SPLIT = /(‹[a-z]+(?:#\d+)?(?::[^›]*)?›)/, TOKEN_ONE = /^‹[^›]*›$/;

  globalThis.V3R = Object.assign(globalThis.V3R || {}, { Masker, TOKEN });
})();
