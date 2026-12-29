/* Runs in the page itself. Passes a copy of each View 360 data request to the recorder while it is on.
   Header values are never read, so sign-in tokens are not captured. When the recorder is off, calls go straight through. */
(() => {
  if (window.__v3rHook) return;
  Object.defineProperty(window, '__v3rHook', { value: true });
  const FLAG = 'v3r-on', MAX = 8000000;
  let on = false, seq = 0;
  try { on = sessionStorage.getItem(FLAG) === '1'; } catch { /* storage blocked */ }
  document.addEventListener('v3r:on', () => { on = true; });
  document.addEventListener('v3r:off', () => { on = false; });
  const send = d => { try { document.dispatchEvent(new CustomEvent('v3r:net', { detail: JSON.stringify(d) })); } catch { /* never break the page */ } };
  const bodyText = b => typeof b === 'string' ? b.slice(0, MAX) : b instanceof URLSearchParams ? b.toString() : b instanceof FormData ? JSON.stringify(Object.fromEntries([...b].map(([k, v]) => [k, typeof v === 'string' ? v : 'file']))) : null;
  const isText = ct => !ct || /json|text\/plain|xml|multipart\/mixed/i.test(ct);
  /* Some replies carry lists of thousands of templates or service types. Keep the first 3 and the count, so the rest of the reply still fits. */
  const cut = v => Array.isArray(v) ? v.length > 20 ? { __v3rCount: v.length, first: v.slice(0, 3).map(cut) } : v.map(cut) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cut(x)])) : v;
  const slim = text => { if (!text || text.length < 200000) return text; try { return JSON.stringify(cut(JSON.parse(text))); } catch { return text; } };
  /* View 360 cancels some calls as soon as it has the answer. What had arrived by then is kept. */
  async function readAll(copy) {
    if (!copy.body) return [''];
    const reader = copy.body.getReader(), decode = new TextDecoder(); let text = '', ended = false;
    try { for (;;) { const { done, value } = await reader.read(); if (done) { ended = true; break; } text += decode.decode(value, { stream: true }); if (text.length > MAX) { reader.cancel().catch(() => {}); return [null, tooLong(text)]; } } } catch { /* cancelled by the page */ }
    return ended || text ? [slim(text)] : [null, 'the page stopped reading it'];
  }
  const tooLong = b => b && b.length > MAX ? `reply of ${Math.round(b.length / 1024)} kB is too long` : undefined;

  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const call = realFetch.apply(this, arguments);
    if (!on) return call;
    const id = `f${++seq}`, t = Date.now();
    try {
      const req = input instanceof Request ? input : null;
      send({ at: 'start', id, t, method: ((init && init.method) || (req && req.method) || 'GET').toUpperCase(), url: new URL(req ? req.url : String(input), location.href).href, body: bodyText(init && init.body) });
    } catch { /* never break the page */ }
    call.then(res => {
      const ct = res.headers.get('content-type'), done = (body, why) => send({ at: 'end', id, t: Date.now(), status: res.status, body, why });
      if (isText(ct)) readAll(res.clone()).then(r => done(...r), () => done(null, 'the page stopped reading it')); else done(null, `it is ${ct}`);
    }, () => send({ at: 'end', id, t: Date.now(), status: 0, error: true }));
    return call;
  };

  const X = XMLHttpRequest.prototype, open = X.open, sendX = X.send, info = new WeakMap();
  X.open = function (method, url) {
    try { info.set(this, { method: String(method).toUpperCase(), url: new URL(String(url), location.href).href }); } catch { /* never break the page */ }
    return open.apply(this, arguments);
  };
  X.send = function (body) {
    const i = info.get(this);
    if (on && i) {
      const id = `x${++seq}`;
      send({ at: 'start', id, t: Date.now(), method: i.method, url: i.url, body: bodyText(body) });
      this.addEventListener('loadend', () => {
        let text = null, why;
        try {
          const type = this.getResponseHeader('content-type');
          if (this.responseType === '' || this.responseType === 'text') text = isText(type) ? this.responseText : null;
          else if (this.responseType === 'json') text = JSON.stringify(this.response);
          if (text === null) why = `it is ${this.responseType || type}`;
        } catch { /* never break the page */ }
        send({ at: 'end', id, t: Date.now(), status: this.status, body: tooLong(text) ? null : slim(text), why: why || tooLong(text), error: this.status === 0 });
      }, { once: true });
    }
    return sendX.apply(this, arguments);
  };
})();
