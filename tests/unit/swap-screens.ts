/** View 360's SIM Swap pop-up, built like the recorded one, with made-up details. */
export const LINE = '711111111';
export const CALLER = '712345678';
export const SERIAL = '89254021000000000001';

const icon = (id: string) => `<svg data-testid="${id}"></svg>`;
const popup = (body: string) => `<div role="dialog" aria-labelledby="view-more-details" aria-modal="true"><div><button type="button" aria-label="close">${icon('CloseIcon')}</button><div>${body}</div></div></div>`;
const card = (name: string, passed: boolean | null) => `<div><div><div><p>${name}</p>${passed === null ? '' : icon(passed ? 'CheckBoxIcon' : 'DisabledByDefaultIcon')}</div></div></div>`;

export const CALLER_CHECKS = ['Line Is Active', 'Line Has At Least 30 Days On Network', 'Line Has Not Reached Swap Limit For Others',
  'Line Has Not Been Swapped In The Last 72 Hours', 'Customer Is Not High Alert', 'Line Is Not In Fraud Location'];
export const LINE_CHECKS = ['Number Is Not Golden', 'Line Is Active', 'Line Is Prepaid', 'Line Has At Least 24 Hours On Network', 'Account Is Not Regulated',
  'Line Is Not Self Whitelisted', 'Line Is Not In Fraud Location', 'Customer Is Iprs Verified', 'Customer Is Not High Alert', 'Line Is Not Roaming', 'Line Is Not On Hold'];

export const page = (o: { line?: string; status?: string } = {}) => `
  <p>Search Results of : ${o.line ?? LINE}</p>
  <div><p>Quick Actions</p><div>
    <div id="tile"><div><img alt=""></div><p>SIM Swap</p></div>
    <div id="ota"><div><img alt=""></div><p>SIM Swap OTA</p></div>
  </div></div>
  <div><p>CBS Status</p><p>${o.status ?? 'Active'}</p></div>`;

export const calling = (value = '', usable = true) => popup(`<p>Calling Number</p><p>Enter the calling number</p><form><input type="text" name="calling_number" value="${value}"></form>
  <button type="button">Cancel</button><button type="submit" ${usable ? '' : 'disabled'}>PROCEED</button>`);

export const callerChecks = (failed: string[] = [], loading = false) => popup(`<p>Calling Number Pre-checks Results</p><p>The following is the results of the system validation checks</p>
  <div><img alt=""><div><h4>${failed.length ? 'Pre-checks Failed' : 'Pre-checks Successful'}</h4><p>The calling number ${failed.length ? 'cannot' : 'can'} perform SIM Swap.</p></div></div>
  <div>${CALLER_CHECKS.map(c => card(c, loading ? null : !failed.includes(c))).join('')}</div>
  <button type="button">Back</button><button type="submit">PROCEED</button>`);

export const lineChecks = (failed: string[] = [], o: { title?: string } = {}) => popup(`<p>${o.title ?? 'SIM Swap Pre-checks Results'}</p><p></p>
  <p>Checks passed:<span>${LINE_CHECKS.length - failed.length}/${LINE_CHECKS.length}(100%)</span></p><div id="recommend-component"><p>After successful swap, the customer can be able to make and receive calls immediately.</p></div>
  <div>${LINE_CHECKS.map(c => card(c, !failed.includes(c))).join('')}</div>
  <button type="button">Back</button><button type="submit">PROCEED</button>`);

export type Tab = 'FDNs' | 'GSM Details' | 'M-PESA Details' | 'M-PESA Transactions' | 'Postpay Details';
const ROWS: Record<Tab, [string, string][]> = {
  FDNs: [], 'M-PESA Transactions': [], 'Postpay Details': [],
  'GSM Details': [['Airtime Balance:', '20']],
  'M-PESA Details': [['M-PESA Balance:', 'Ksh. 1,150'], ['KCB M-PESA Limit:', 'Customer has not opted in to KCB M-PESA'],
    ['M-PESA Registration Date:', '07/06/2020'], ['M-Shwari Limit:', 'Ksh. 500'], ['Fuliza Limit:', 'Not opted in']]
};
export const answers = (tab: Tab = 'FDNs', ticked: string[] = []) => popup(`<p>Secondary Vetting Details</p><p>Vetting is successful once a minimum of two categories pass.</p>
  <ul>${Object.keys(ROWS).map(t => `<div role="button" tabindex="0"><div><span>${t}</span></div></div>`).join('')}</ul>
  <div><p>Answers Tracker</p><div><span>${ticked.length} of 2 correct - Let’s go 🏁</span></div></div>
  <div>${ROWS[tab].map(([name, value]) => `<div class="row"><div><p>${name}</p><p>${value}</p></div><div>${ticked.includes(name) ? `<button type="button">${icon('CancelIcon')}</button>` : ''}
    <button type="button" ${ticked.includes(name) ? 'disabled' : ''}>${icon('CheckCircleIcon')}</button></div></div>`).join('')}</div>
  <button type="button">Back</button><button type="button">Refer Customer to Shop</button><button type="button">Confirm Details &amp; Proceed Back</button>
  <button type="button" ${ticked.length < 2 ? 'disabled' : ''}>Proceed</button>`);

export const form = () => popup(`<p>SIM Swap vetting Document</p><p>Enter or Scan SIMEX Serial Number and a comment</p><form><input type="text" name="imsiSerial" value="">
  <textarea name="comments"></textarea><textarea aria-hidden="true" readonly tabindex="-1"></textarea><button type="button">Back</button><button type="button">Proceed</button></form>`);

export const received = (says = 'SIM Swap request has been received and will be processed. Proceed to check status.', title = 'Success') => popup(`<p></p><p></p>
  <div id="status-component"><img alt=""><p><strong>${title}</strong></p>${says}</div><button type="button">Cancel</button><button type="submit">PROCEED</button>`);
export const result = (says = 'SIM Swap request is successful', title = 'Success') => popup(`<p></p><p></p>
  <div id="status-component"><img alt=""><p><strong>${title}</strong></p>${says}</div><button type="submit">Close</button>`);

/** What the mock page is told to do, and what it saw. */
export interface Fake {
  sends: { serial: string; comments: string; caller: string }[];
  clicks: string[];
  /** Milliseconds before the next screen. */
  delay: number;
  callerFailed: string[];
  lineFailed: string[];
  afterSend: () => string;
  result: () => string;
  show(html: string): void;
  close(): void;
  readonly ticked: string[];
}

/** A page that behaves like View 360: each click leads to the next screen after a moment, and the old one stays until then. */
export function fakeView360(o: { line?: string; status?: string } = {}): Fake {
  document.body.innerHTML = `<div id="root">${page(o)}</div><div id="pop"></div>`;
  const pop = document.getElementById('pop')!;
  let tab: Tab = 'FDNs', caller = '', ticked: string[] = [];
  const box = (sel: string) => pop.querySelector<HTMLInputElement>(sel)?.value ?? '';
  const fake: Fake = {
    sends: [], clicks: [], delay: 100, callerFailed: [], lineFailed: [], afterSend: () => received(), result: () => result(),
    show(html) { pop.innerHTML = html; }, close() { pop.innerHTML = ''; }, get ticked() { return ticked; }
  };
  const later = (html: () => string, button?: HTMLButtonElement) => {
    if (button) button.disabled = true;
    // A window that was closed in the meantime stays closed.
    setTimeout(() => { if (pop.childElementCount) fake.show(html()); }, fake.delay);
  };
  document.body.onclick = e => {
    const target = e.target as Element;
    if (target.closest('#ota')) fake.clicks.push('OTA');
    if (target.closest('#tile')) { fake.clicks.push('tile'); fake.show(calling()); return; }
    const button = target.closest<HTMLButtonElement>('#pop button, #pop [role="button"]');
    if (!button) return;
    const name = button.textContent!.trim();
    fake.clicks.push(name || 'icon');
    const row = button.closest('.row')?.querySelector('p')?.textContent;
    if (row) {
      ticked = button.querySelector('[data-testid="CancelIcon"]') ? ticked.filter(t => t !== row) : [...ticked, row];
      fake.show(answers(tab, ticked));
    } else if (button.getAttribute('role') === 'button') { tab = name as Tab; fake.show(answers(tab, ticked)); }
    else if (/^(Cancel|Close)$/.test(name) || button.ariaLabel === 'close') fake.close();
    else if (/^Proceed$/i.test(name)) {
      if (box('[name="calling_number"]')) { caller = box('[name="calling_number"]'); later(() => callerChecks(fake.callerFailed), button); }
      else if (pop.querySelector('[name="imsiSerial"]')) {
        fake.sends.push({ serial: box('[name="imsiSerial"]'), comments: box('[name="comments"]'), caller });
        later(fake.afterSend, button);
      } else if (pop.querySelector('#status-component')) later(fake.result, button);
      else if (pop.textContent!.includes('Calling Number Pre-checks')) later(() => lineChecks(fake.lineFailed), button);
      else if (pop.textContent!.includes('Checks passed')) { ticked = []; tab = 'FDNs'; fake.show(answers()); }
      else if (pop.textContent!.includes('Secondary Vetting')) fake.show(form());
    }
  };
  return fake;
}
