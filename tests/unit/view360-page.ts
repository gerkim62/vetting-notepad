/** A made-up customer on a page with View 360's structure: every value follows its label. */
const pair = (label: string, value: string, tag = 'p') => `<div><p>${label}</p><${tag}>${value}</${tag}></div>`;

export interface PageOptions {
  fdn?: [string, string][];
  middle?: string; fdnPage?: string; fdnSearch?: string; fulizaOptIn?: string; mshwari?: string; mshwariSavings?: string; mshwariFee?: string; fuliza?: string; loading?: boolean; airtime?: string; balances?: string; msisdn?: string; id?: string;
}

export function view360Page(o: PageOptions = {}): string {
  const fdn = o.fdn ?? [['(+700) 000-001', '9'], ['(+700) 000-002', '3'], ['(+700) 000-003', '1']];
  return `
  <div id="root">
    <p>JANE DOE</p><p>Search Results of : ${o.msisdn ?? '711111111'}</p>
    <section>
      <div><div><p>Bio Card</p></div><button>View All</button></div>
      <div>${pair('First Name', 'JANE')}${pair('Middle Name', o.middle ?? 'N/A')}${pair('Last Name', "O'DOE")}
        ${pair('Gender', 'F')}${pair('D.O.B', '31/12/1990')}${pair('Document Type', 'National Id Card')}${pair('ID Number', o.id ?? '01234567')}</div>
    </section>
    <section>${pair('Activation Date', '05/03/2019')}
      <button role="tab" aria-controls=":r1:">Frequently Dialed Numbers(FDNs)</button>
      <div id=":r1:" role="tabpanel"><input type="text" value="${o.fdnSearch ?? ''}">
        <table><thead><tr><th>MSISDN</th><th>Count</th></tr></thead>
        <tbody>${fdn.map(r => `<tr><td><p>${r[0]}</p></td><td><p>${r[1]}</p></td></tr>`).join('')}</tbody></table><p>${o.fdnPage ?? '1–3 of 3'}</p></div>
    </section>
    <section><div><p>M-PESA Details</p><p>Personal and Pochi la Biashara Details</p></div>
      ${pair('M-PESA Name', o.loading ? 'Not Registered' : 'SOMEONE ELSE', 'div')}${pair('ID Number', o.loading ? 'N/A' : '99999999', 'div')}
      ${pair('Registration Date', o.loading ? 'N/A' : '7/06/2020', 'div')}${pair('M-PESA Personal Balance', o.loading ? 'N/A' : '1,540.75 KES', 'div')}
    </section>
    <section><p>Next Best Offer (NBO)</p><p>Airtime</p><p>999 KES</p></section>
    ${o.balances ?? `<section><p>Balances</p><div><button>View All</button><div><div><div><p>Airtime</p></div></div><div><div><p>${o.loading ? '' : o.airtime ?? '60.40'}<span>KES</span></p></div></div></div><div><div><div><p>Bonga Points</p></div></div><div><div><p>777<span>Points</span></p></div></div></div></div></section>`}
    <section><p>M-PESA Recent Transactions</p><p>SECRETTXN Ksh 777</p></section>
    <section>
      <button role="tab" aria-controls="t1">Fuliza</button><button role="tab" aria-controls="t2"><span>M-Shwari</span></button><button role="tab" aria-controls="t3"><span>KCB M-PESA</span></button>
      <div id="t1">${pair('Fuliza Limit', o.fuliza ?? '1500.50 KES')}${pair('Opt in Date', o.fulizaOptIn ?? '01/02/2021')}</div>
      <div id="t2">${pair('Loan Limit Amount', o.mshwari ?? '0.00 KES')}${pair('Savings Account Balance', o.mshwariSavings ?? '0.00 KES')}${pair('Facility Fee', o.mshwariFee ?? '0 KES')}</div><div id="t3">${pair('Loan Limit Amount', '3000 KES')}</div>
    </section>
  </div>`;
}
