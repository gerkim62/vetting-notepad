/* Masks every event before it is stored, one at a time and in order. Nothing leaves the browser: there is no network code here. */
importScripts('swap.js', 'mask.js', 'analyse.js');
const { Masker, analyse } = globalThis.V3R;
const SITE = 'https://*.view360.safaricom.co.ke/*';
const PART_MS = 60 * 60_000;      // after an hour, save this part and carry on in a new one, so the real values never stay in memory for a whole shift
const PART_LATEST_MS = 90 * 60_000;
const MAX_MS = 10 * 60 * 60_000; // left on by mistake
const IN_SWAP = ['calling_number', 'calling_checks', 'line_checks', 'secondary', 'simex', 'submitted'];

let live = null; // { rec: { id, name, startedAt }, n, masker }
const ready = (async () => {
  const { live: saved } = await chrome.storage.session.get('live');
  if (saved) live = { ...saved, masker: new Masker(saved.masker) };
  else {
    // Chrome closed during a recording. Its list of real values is gone, so the leftovers cannot get their final masking pass.
    const left = Object.keys(await chrome.storage.local.get(null)).filter(k => k.startsWith('e|'));
    if (left.length) { await chrome.storage.local.remove(left); await chrome.storage.local.set({ notice: 'The last recording was not finished because Chrome closed or the extension was updated, so it was deleted.' }); }
  }
  badge();
})();
let queue = ready;
const inOrder = fn => (queue = queue.then(fn, fn));
const keep = () => live ? chrome.storage.session.set({ live: { rec: live.rec, n: live.n, stage: live.stage, masker: live.masker.save() } }) : chrome.storage.session.remove('live');
function badge() { chrome.action.setBadgeText({ text: live ? 'REC' : '' }); chrome.action.setBadgeBackgroundColor({ color: '#c62f2f' }); }

async function tell(message) {
  const tabs = await chrome.tabs.query({ url: SITE });
  await Promise.all(tabs.map(t => Promise.race([chrome.tabs.sendMessage(t.id, message).catch(() => {}), new Promise(r => setTimeout(r, 1500))])));
  return tabs;
}

async function start(name, from) {
  if (live) return;
  live = { rec: { id: `r${Date.now().toString(36)}`, name: name || 'SIM swap', startedAt: Date.now(), part: from ? from.part + 1 : 1, firstStart: from ? from.firstStart : Date.now() }, n: 0, masker: new Masker() };
  await chrome.storage.local.remove('notice');
  await keep(); badge();
  // Tabs that were open before the recorder was installed have no recorder in them yet; add it without reloading the page.
  for (const tab of await chrome.tabs.query({ url: SITE })) {
    const there = await chrome.tabs.sendMessage(tab.id, { t: 'state', rec: live.rec }).catch(() => null);
    if (there) continue;
    const target = { tabId: tab.id, allFrames: true };
    await chrome.scripting.executeScript({ target, files: ['hook.js'], world: 'MAIN' }).catch(() => {});
    await chrome.scripting.executeScript({ target, files: ['swap.js', 'mark.js', 'content.js'] }).catch(() => {});
  }
}

async function add(recId, ev) {
  if (!live || live.rec.id !== recId) return;
  const before = live.masker.map.size;
  // If an event cannot be masked it is not saved, but the report says so.
  let clean; try { clean = live.masker.deep(ev); } catch (e) { clean = { type: 'lost', id: ev.id, ts: ev.ts, of: ev.type, note: e.name }; console.error('Event lost', ev.type, e.name); }
  await chrome.storage.local.set({ [`e|${recId}|${String(++live.n).padStart(6, '0')}`]: clean });
  if (live.masker.map.size !== before || live.n % 10 === 0) await keep();
  if (ev.type === 'screen') live.stage = ev.stage;
  const age = Date.now() - live.rec.startedAt;
  if (Date.now() - live.rec.firstStart > MAX_MS) setTimeout(stop);
  else if (age > PART_LATEST_MS || age > PART_MS && ev.type === 'left' && !IN_SWAP.includes(live.stage)) setTimeout(nextPart); // between customers, while the agent is on another window
}
let changing = false;
async function nextPart() {
  if (changing || !live) return;
  changing = true;
  try { const from = live.rec; await stop(); await start(from.name, from); } finally { changing = false; }
}

async function stop() {
  if (!live) return;
  await tell({ t: 'flush' });
  await new Promise(r => setTimeout(r, 150)); // events sent by the flush
  await inOrder(async () => {
    if (!live) return;
    const { rec, masker } = live, prefix = `e|${rec.id}|`;
    const all = await chrome.storage.local.get(null), keys = Object.keys(all).filter(k => k.startsWith(prefix)).sort();
    // Second pass: a name can be on screen before the page shows which text is a name.
    const again = e => { try { return masker.deep(e); } catch { return e; } }; // it was already masked once
    const events = keys.map(k => again(all[k])).sort((a, b) => a.ts - b.ts);
    const done = { format: 'view360-recording', version: 1, id: rec.id, name: rec.part > 1 ? `${rec.name} (part ${rec.part})` : rec.name, startedAt: new Date(rec.startedAt).toISOString(), tookMs: Date.now() - rec.startedAt, events };
    // The recording matters more than the report about it: keep it even if the report fails.
    try { done.summary = analyse(done); } catch (e) { done.summary = null; done.reportError = String(e); }
    await chrome.storage.local.set({ [`rec|${rec.id}`]: done });
    await chrome.storage.local.remove(keys);
    live = null;
    await keep(); badge();
  });
  await tell({ t: 'state', rec: null });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (m.t === 'ev') { inOrder(() => add(m.rec, m.ev)); return; }
  ready.then(async () => {
    if (m.t === 'start') await start(m.name);
    if (m.t === 'stop') await stop();
    reply({ rec: live && live.rec, events: live ? live.n : 0 });
  });
  return true;
});
