/* Wraps a value from the page so the background masks it. */
globalThis.V3R = Object.assign(globalThis.V3R || {}, { mark: (s, hint) => '\u0001' + (hint ? hint + '\u0003' : '') + String(s).replace(/[\u0001-\u0003]/g, '') + '\u0002' });
