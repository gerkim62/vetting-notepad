/**
 * Reads customer details already on screen in View 360, and compares what a customer says with them.
 * Nothing here stores, logs or sends anything.
 */
export const V360_LINK = 'VPAD_V360_LINK';
export const V360_UPDATE = 'VPAD_V360_UPDATE';
/** Page to notepad: put the form back as it was before the customer was sent. */
export const V360_UNDO = 'VPAD_V360_UNDO';
/** Notepad to page: that is no longer possible, because the form was changed or another call started. */
export const V360_UNDO_OVER = 'VPAD_V360_UNDO_OVER';

export interface V360Ref {
  values: string[];
  /** Every possible answer is known, so a value that is not here is wrong. */
  complete: boolean;
  /** Whether the question can be asked for this customer. null when the page does not say. */
  available: boolean | null;
}
export type V360Refs = Record<string, V360Ref>;
export interface V360Snapshot { msisdn: string; refs: V360Refs }

export function isView360Url(url: string | undefined): boolean {
  try {
    const { protocol, hostname } = new URL(url ?? '');
    return protocol === 'https:' && /(^|\.)view360\.safaricom\.co\.ke$/.test(hostname);
  } catch {
    return false;
  }
}

export function isV360Message(m: unknown): m is V360Message {
  if (!m || typeof m !== 'object' || !('type' in m) || !('snapshot' in m)) return false;
  const s = m.snapshot;
  return (m.type === V360_LINK || m.type === V360_UPDATE) && !!s && typeof s === 'object'
    && 'msisdn' in s && typeof s.msisdn === 'string' && 'refs' in s && !!s.refs && typeof s.refs === 'object';
}

export const isMessageOf = (m: unknown, type: string): boolean => !!m && typeof m === 'object' && 'type' in m && m.type === type;

export interface V360Message { type: typeof V360_LINK | typeof V360_UPDATE; snapshot: V360Snapshot }

const clean = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
const known = (s: string): boolean => s !== '' && !/^(n\/?a|-|no data|null|undefined)$/i.test(s);

function byText(root: ParentNode, text: string): Element | null {
  const want = text.toLowerCase();
  for (const el of root.querySelectorAll('p, h1, h2, h3, h4, h5, h6, span')) {
    if (el.children.length === 0 && clean(el.textContent).toLowerCase() === want) return el;
  }
  return null;
}

/** View 360 puts each value in the element right after its label. */
function valueOf(root: ParentNode | null, label: string): string {
  const value = root ? clean(byText(root, label)?.nextElementSibling?.textContent) : '';
  return known(value) ? value : '';
}

/** The smallest box that holds both the card's title and one of its labels. */
function card(doc: Document, title: string, label: string): Element | null {
  let box = byText(doc, title)?.parentElement ?? null;
  while (box && !byText(box, label)) box = box.parentElement;
  return box === doc.body || box === doc.documentElement ? null : box;
}

function tabPanel(doc: Document, name: RegExp): Element | null {
  for (const tab of doc.querySelectorAll('[role="tab"]')) {
    if (!name.test(clean(tab.textContent))) continue;
    const id = tab.getAttribute('aria-controls');
    return id ? doc.getElementById(id) : null;
  }
  return null;
}

export function toAmount(text: string): number | null {
  const m = text.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

const last9 = (s: string): string => s.replace(/\D/g, '').slice(-9);

export function findBioCard(doc: Document): Element | null {
  return card(doc, 'Bio Card', 'ID Number');
}

export function readView360(doc: Document): V360Snapshot | null {
  let msisdn = '';
  for (const p of doc.querySelectorAll('p')) {
    const m = clean(p.textContent).match(/^Search Results (?:of|for)\s*:\s*(\d{9,12})$/i);
    if (m) { msisdn = last9(m[1] ?? ''); break; }
  }
  if (!msisdn) return null;

  const refs: V360Refs = {};
  const put = (key: string, value: string, available: boolean | null = true) => {
    if (value) refs[key] = { values: [value], complete: true, available };
  };

  const bio = findBioCard(doc);
  const names = ['First Name', 'Middle Name', 'Last Name'].map(l => valueOf(bio, l));
  put('firstName', names[0] ?? '');
  put('middleName', names[1] ?? '');
  put('lastName', names[2] ?? '');
  put('fullName', names.filter(Boolean).join(' '));
  put('idNumber', valueOf(bio, 'ID Number'));
  put('gender', valueOf(bio, 'Gender'));
  put('docType', valueOf(bio, 'Document Type'));
  const dob = valueOf(bio, 'D.O.B');
  put('dob', dob);
  put('yob', dob.match(/\b(?:19|20)\d\d\b/)?.[0] ?? '');

  put('lineRegDate', valueOf(doc, 'Activation Date'));
  // Only from its own card, because offers on the page are called "Airtime" too. While it loads there is no number yet.
  const airtime = valueOf(card(doc, 'Balances', 'Airtime'), 'Airtime');
  if (toAmount(airtime) !== null) put('airtimeBalance', airtime);
  const mpesa = card(doc, 'M-PESA Details', 'M-PESA Personal Balance');
  put('mpesaBalance', valueOf(mpesa, 'M-PESA Personal Balance'));
  put('mpesaRegDate', valueOf(mpesa, 'Registration Date'));

  const fuliza = tabPanel(doc, /^Fuliza$/i);
  if (byText(fuliza ?? doc.createElement('div'), 'Opt in Date')) {
    put('fulizaLimit', valueOf(fuliza, 'Fuliza Limit'), valueOf(fuliza, 'Opt in Date') !== '');
  }
  // These have no opt-in date, and a limit of 0 is also given to customers who opted in. Money in the account shows that
  // they did, and so do M-Shwari's fees, which were 0 only on a line that had not opted in. KCB shows no fees.
  // All zeros is left unsure: opted-in KCB lines look like that too.
  const loan = (key: string, tab: RegExp) => {
    const panel = tabPanel(doc, tab);
    const amounts = ['Loan Limit Amount', 'Current Loan Amount', 'Savings Account Balance', 'Saving Balance',
      'Lock Savings Balance', 'Fixed Saving Balance', 'Target Saving Balance', 'Facility Fee', 'Excise Duty'];
    const inUse = amounts.some(label => (toAmount(valueOf(panel, label)) ?? 0) > 0);
    put(key, valueOf(panel, 'Loan Limit Amount'), inUse ? true : null);
  };
  loan('mshwariLimit', /^M-?Shwari$/i);
  loan('kcbLimit', /^KCB/i);

  const fdnPanel = tabPanel(doc, /^Frequently Dialed/i);
  const heads = [...(fdnPanel?.querySelectorAll('th') ?? [])].map(th => clean(th.textContent));
  const numCol = heads.indexOf('MSISDN');
  const countCol = heads.indexOf('Count');
  if (fdnPanel && numCol >= 0 && countCol >= 0) {
    const rows = [...fdnPanel.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(td => clean(td.textContent)));
    const values = rows
      .filter(r => (toAmount(r[countCol] ?? '') ?? 0) >= 2)
      .map(r => last9(r[numCol] ?? ''))
      .filter(n => n.length === 9);
    // The table is paged and searchable: a number that is not on screen may still be a valid one.
    const page = clean(fdnPanel.textContent).match(/(\d+)\s*[–-]\s*(\d+) of (\d+)/);
    const filtered = [...fdnPanel.querySelectorAll('input')].some(i => i.type === 'text' && i.value.trim() !== '');
    const complete = !filtered && !!page && page[1] === '1' && page[2] === page[3];
    if (rows.length > 0) refs.fdns = { values, complete, available: values.length >= 2 ? true : complete ? false : null };
  }

  const bundles = card(doc, 'Data And SMS Bundles', 'Product Name') ?? byText(doc, 'Data And SMS Bundles')?.parentElement?.parentElement;
  if (bundles?.querySelector('[role="gridcell"]')) refs.bundles = { values: [], complete: false, available: true };

  return { msisdn, refs };
}

/** `key` may name alternatives, such as "lineRegDate|mpesaRegDate": matching any one of them is enough. */
export function resolveRef(refs: V360Refs | null | undefined, key: string | null | undefined): V360Ref | null {
  if (!refs || !key) return null;
  const keys = key.split('|');
  const found = keys.map(k => refs[k]).filter((r): r is V360Ref => !!r);
  if (found.length === 0) return null;
  return {
    values: found.flatMap(r => r.values),
    // An alternative that is not on screen does not hold back a fail. If it shows up later and matches, the fail goes.
    complete: found.every(r => r.complete),
    available: found.some(r => r.available === true) ? true : found.every(r => r.available === false) ? false : null,
  };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthYear(text: string): string | null {
  const s = text.toLowerCase();
  const year = s.match(/\b(?:19|20)\d\d\b/)?.[0];
  if (!year) return null;
  const word = s.match(/[a-z]{3,}/)?.[0];
  let month = word ? MONTHS.indexOf(word.slice(0, 3)) + 1 : 0;
  if (!month) {
    const nums = s.replace(year, ' ').match(/\d{1,2}/g) ?? [];
    // Day comes first when both are given (31/12/2020), except in 2020-12-31.
    month = Number((nums.length > 1 && !s.trim().startsWith(year) ? nums[1] : nums[0]) ?? 0);
  }
  return month >= 1 && month <= 12 ? `${year}-${month}` : null;
}

const firstKey = (key: string): string => key.split('|')[0] ?? '';
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The expected answer as a customer would say it. `index` is the field's place in a tied pair. */
export function hintText(key: string, ref: V360Ref | null, index = 0): string {
  const k = firstKey(key);
  if (!ref) return '';
  if (k === 'fdns') return ref.values[index] ? `0${ref.values[index]}` : '';
  const value = ref.values[0] ?? '';
  if ((k.endsWith('Limit') || k === 'airtimeBalance') && toAmount(value) === 0) return '0';
  if (k === 'lineRegDate' || k === 'mpesaRegDate') {
    const [year, month] = monthYear(value)?.split('-') ?? [];
    return year && month ? `${MONTH_NAMES[Number(month) - 1]} ${year}` : '';
  }
  return value.replace(/\s*(KES|KSH)\.?\s*/gi, '').trim();
}

/** The words on the button that fills in a hint. Only here is a month and year shortened: "March 2015" is "Said 3/2015". */
export function saidText(hint: string): string {
  const [name, year] = hint.split(' ');
  const month = MONTH_NAMES.indexOf(name ?? '') + 1;
  return `Said ${month && year ? `${month}/${year}` : hint}`;
}

/** Why a question cannot be asked, for a reference that is not available. */
export function unavailableReason(key: string, ref: V360Ref): string {
  const k = firstKey(key);
  if (k === 'fdns') return ref.values.length > 0 ? `Only ${ref.values.length} FDN` : 'No FDNs';
  return k === 'fulizaLimit' ? 'Not opted in' : 'Not available';
}

const nameKey = (s: string): string => s.toUpperCase().replace(/['’`.]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ');
const idKey = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');

function balanceMargin(actual: number): number {
  if (actual < 1) return 0;
  if (actual <= 100) return 10;
  if (actual <= 1000) return 50;
  if (actual <= 10000) return 100;
  return actual * 0.1;
}

type Matcher = (typed: string, actual: string) => boolean | null;
const same = (key: (s: string) => string | null): Matcher => (typed, actual) => {
  const a = key(typed), b = key(actual);
  return a && b ? a === b : null;
};
const amount = (margin: (actual: number) => number): Matcher => (typed, actual) => {
  const a = toAmount(typed), b = toAmount(actual);
  if (a === null || b === null) return null;
  const diff = Math.abs(a - b);
  // Customers leave out the cents.
  return diff < 1 || diff <= margin(b);
};
const phone = same(s => { const d = last9(s); return d.length === 9 ? d : null; });

const MATCHERS: Record<string, Matcher> = {
  fullName: same(nameKey), firstName: same(nameKey), middleName: same(nameKey), lastName: same(nameKey),
  idNumber: same(idKey),
  yob: same(s => s.match(/\b(?:19|20)\d\d\b/)?.[0] ?? null),
  fdns: phone,
  mpesaBalance: amount(balanceMargin),
  // SAKA gives no margin for airtime, so another amount is left to the agent.
  airtimeBalance: (typed, actual) => amount(() => 0)(typed, actual) || null,
  fulizaLimit: amount(() => 0), mshwariLimit: amount(() => 0), kcbLimit: amount(() => 0),
  lineRegDate: same(monthYear), mpesaRegDate: same(monthYear),
};

/**
 * Passes as soon as the answer matches. Fails only when the agent has finished typing (`final`) and every
 * possible answer is known. Otherwise returns null and leaves the decision to the agent.
 */
export function verdict(key: string, typed: string, ref: V360Ref | null, final: boolean): 'passed' | 'failed' | null {
  const match = MATCHERS[key.split('|')[0] ?? ''];
  if (!match || !ref || ref.values.length === 0 || !typed.trim()) return null;
  const results = ref.values.map(actual => match(typed, actual));
  if (results.some(r => r === true)) return 'passed';
  return final && ref.complete && results.every(r => r === false) ? 'failed' : null;
}

export const sameNumber = (a: string, b: string): boolean => phone(a, b) === true;
