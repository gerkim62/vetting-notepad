const $ = id => document.getElementById(id);
const ask = m => chrome.runtime.sendMessage(m);
let live = null;
function show(s) {
  live = s.rec;
  $('go').textContent = live ? 'Stop recording' : 'Start recording';
  $('go').className = live ? 'stop' : 'main';
  $('named').hidden = !!live;
  $('status').textContent = live ? `Recording "${live.name}". ${s.events} events so far.` : 'Records View 360 only. Names, numbers and balances are masked before they are saved.';
}
async function list() {
  const all = await chrome.storage.local.get(null);
  $('notice').hidden = !all.notice; $('notice').textContent = all.notice || '';
  const recs = Object.values(all).filter(r => r && r.format === 'view360-recording').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  $('compare').hidden = recs.length < 2;
  $('list').replaceChildren(...recs.map(r => {
    const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'), t = document.createElement('span');
    b.textContent = r.name; t.className = 'dim';
    t.textContent = `${new Date(r.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, ${r.summary ? `${r.summary.steps.length} steps` : 'no report'}`;
    d.append(b, t);
    const open = document.createElement('button'); open.textContent = 'Open'; open.onclick = () => chrome.tabs.create({ url: `report.html?id=${r.id}` });
    const del = document.createElement('button'); del.textContent = 'Delete'; del.className = 'plain';
    del.onclick = async () => { if (del.textContent === 'Delete') { del.textContent = 'Sure?'; return; } await chrome.storage.local.remove(`rec|${r.id}`); list(); };
    li.append(d, open, del); return li;
  }));
}
$('go').onclick = async () => { $('go').disabled = true; show(await ask(live ? { t: 'stop' } : { t: 'start', name: $('name').value.trim() })); $('go').disabled = false; list(); };
$('compare').onclick = () => chrome.tabs.create({ url: 'report.html?compare' });
const refresh = async () => show(await ask({ t: 'state?' }));
refresh(); list(); setInterval(refresh, 1000);
