/* What the recorder knows about the swap journey and about VetPad.
   Stages: SAKA SCEK-0002 (VIEW 360 – SIM SWAP for Call Center). Field and check IDs: Vetting Notepad 4.2.1.
   Screen wording: a real recording of six swaps, 25 Dec 2026.
   Change this file when the journey or VetPad changes; nothing else hardcodes them. */
(() => {
  const STAGES = [
    { id: 'search', name: 'Search the line', vetpad: 'Put "Line to Swap" (sw_msisdn) in the search box.' },
    { id: 'customer', name: 'Customer page and primary vetting', vetpad: 'Read name, ID and year of birth (already done). Read the secondary details that VetPad does not read yet.' },
    { id: 'calling_number', name: 'Enter the calling number', vetpad: 'Fill calling_number (already done from the Hodari box).' },
    { id: 'calling_checks', name: 'Checks on the calling number', vetpad: 'Read each pass or fail and set the matching "Calling Number" chip.' },
    { id: 'line_checks', name: 'Pre-checks on the line to swap', vetpad: 'Read each pass or fail and set the matching "Line to Swap" chip.' },
    { id: 'secondary', name: 'Secondary vetting', vetpad: 'Read FDNs, GSM, M-PESA and postpay details into the secondary items.' },
    { id: 'simex', name: 'Enter the new SIMEX', vetpad: 'After the agent passes secondary vetting: fill the serial (sw_simex) and the comments. This form\'s Proceed sends the swap.' },
    { id: 'submitted', name: 'Swap sent, waiting for its status', vetpad: 'Click PROCEED. The swap was already sent; this only asks for its status.' },
    { id: 'result', name: 'Swap result', vetpad: 'Read success or the failure reason into the note.' },
    { id: 'other', name: 'Other screen', vetpad: '' }
  ];

  /* linked: VetPad already reads it from the customer page. shows: labels, column names or API keys to look for. input: the View 360 box it goes into. */
  const FIELDS = [
    { id: 'sw_callno', label: 'Calling Number', input: /calling[ _-]?(number|no|line|msisdn)/i },
    { id: 'sw_msisdn', label: 'Line to Swap', input: /search|msisdn|phone|mobile/i },
    { id: 'sw_name', label: 'Full Names', linked: true, shows: /^(first|middle|last|full|customer)[ _]?names?$/i },
    { id: 'sw_idnum', label: 'ID Number', linked: true, shows: /^(id|document)[ _]?(number|no)$/i },
    { id: 'sw_yob', label: 'Year of Birth', linked: true, shows: /^(d\.?o\.?b\.?|date[ _]?of[ _]?birth|year[ _]?of[ _]?birth)$/i },
    { id: 'sw_simex', label: 'New SIMEX Serial', input: /sim[ _-]?ex|imsi|serial|iccid|new[ _]?sim/i },
    { id: null, label: 'the note', input: /comment/i },
    { id: 'sw_airtime_bal', label: 'Airtime Balance', shows: /^airtime([ _]?balance)?:?$|main[ _]?(account[ _]?)?balance|prepaid[ _]?balance/i },
    { id: 'sw_mpesa_bal', label: 'M-PESA Balance', linked: true, shows: /m-?pesa[ _]?(personal[ _]?)?balance/i },
    { id: 'sw_fuliza_limit', label: 'Fuliza Limit', linked: true, shows: /fuliza[ _]?limit/i },
    { id: 'sw_mshwari_limit', label: 'M-Shwari Limit', linked: true, shows: /shwari.*limit|^loan[ _]?limit[ _]?amount$/i },
    { id: 'sw_kcb_limit', label: 'KCB M-PESA Limit', linked: true, shows: /kcb.*limit/i },
    { id: 'sw_fdn1', label: 'FDN 1 and 2', linked: true, shows: /frequently[ _]?dial|\bfdns?\b/i },
    { id: 'sw_regdate', label: 'Registration Date', linked: true, shows: /^(activation|registration)[ _]?date$/i },
    { id: 'sw_mpesa_txn1', label: 'M-PESA self-transactions', shows: /m-?pesa[ _]?transactions?|transaction[ _]?(amount|date|type|id)|recipient|paid[ _]?in|withdrawn|receipt[ _]?(no|number)/i },
    { id: 'sw_bundle', label: 'Last Bundle Purchase', shows: /(last|recent)[ _]?(bundle|purchase)|purchase[ _]?(date|price|amount)|bundle[ _]?(price|amount)/i },
    { id: 'sw_bundle_plan', label: 'Active Bundle Plan', linked: true, shows: /^(product|bundle|plan)[ _]?name$/i },
    { id: 'sw_storo', label: 'Storo Target', shows: /storo|daily[ _]?target/i }
  ];

  /* View 360 shows each check as a sentence with an icon ("Line Is Not Roaming" and a tick), recorded 25 Dec 2026.
     id null: View 360 or SCEK-0002 has this check but VetPad has no chip for it. note: where View 360 and SAKA differ. */
  const CHECKS = [
    { on: 'calling_checks', id: 'sw_call_72h', label: 'Swapped <72h', shows: /swap[ _]?history|last[ _]?swap|swapped in the last|\b72\b/i },
    { on: 'calling_checks', id: 'sw_call_30d', label: 'AON <30d', shows: /age[ _]?on[ _]?network|network[ _]?age|\baon\b|tenure|days? on (the )?network/i },
    { on: 'calling_checks', id: 'sw_call_inactive', label: 'Not Active on IN-Data', shows: /line[ _]?status|in[ _-]data|line is (not |in)?active/i },
    { on: 'calling_checks', id: 'sw_call_fraud', label: 'Fraud Location', shows: /fraud/i },
    { on: 'calling_checks', id: 'sw_call_2swaps', label: '2 Swaps/24h', shows: /frequency|swap[ _]?(requests?|count|limit)/i },
    { on: 'calling_checks', id: 'sw_call_roam', label: 'Roaming', shows: /roam|vlr/i },
    { on: 'calling_checks', id: null, label: 'High alert on the calling number (SAKA: carry on with the swap)', shows: /high[ _]?alert/i },
    { on: 'line_checks', id: 'swap_whitelist', label: 'Whitelisted', shows: /white[ _-]?list/i },
    { on: 'line_checks', id: 'swap_golden', label: 'Golden Number', shows: /golden|platinum|special[ _]?number/i },
    { on: 'line_checks', id: 'swap_aon_2d', label: 'AON <2d', note: 'View 360 passes a line after 24 hours, SAKA asks for 2 days. Use the activation date, not this check.', shows: /age[ _]?on[ _]?network|network[ _]?age|\baon\b|tenure|(hours|days?) on (the )?network/i },
    { on: 'line_checks', id: 'swap_high_alert', label: 'High Alert', shows: /high[ _]?alert/i },
    { on: 'line_checks', id: 'swap_roam', label: 'Roaming', shows: /roam|vlr/i },
    { on: 'line_checks', id: 'swap_fraud_loc', label: 'Fraud Location', shows: /fraud/i },
    { on: 'line_checks', id: 'swap_diverts', label: 'Barring/Divert', shows: /barr(ing|ed)|divert/i },
    { on: 'line_checks', id: 'swap_pooled', label: 'Pooled or deleted', shows: /pooled|deleted|cbs|line[ _]?status|line is (not |in)?active/i },
    { on: 'line_checks', id: null, label: 'IPRS check', shows: /iprs/i },
    { on: 'line_checks', id: null, label: 'Corporate postpaid', shows: /corporate|line is (not )?(prepaid|postpaid)/i },
    { on: 'line_checks', id: null, label: 'Regulated account', shows: /regulated/i },
    { on: 'line_checks', id: null, label: 'Line ON or OFF', note: 'Not passing only means the line is ON. SAKA: if the customer is calling from that line, warn them the call will drop. If not, call the line first.', shows: /line[ _]?(is )?(not )?(on|off)$|on[ _]?\/[ _]?off|power|reachab/i }
  ];

  /* The exact things VetPad looks for (same in 4.1.0 and 4.2.1). If one stops matching, VetPad stops working there. `at`: the stages where it should exist. */
  const ANCHORS = [
    { id: 'search-results', what: 'p "Search Results of: <number>"', at: ['customer'], text: /^Search Results (?:of|for)\s*:\s*\d{9,12}$/i, tags: 'p' },
    { id: 'bio-card', what: '"Bio Card"', at: ['customer'], text: /^bio card$/i },
    { id: 'id-number', what: '"ID Number"', at: ['customer'], text: /^id number$/i },
    { id: 'dob', what: '"D.O.B"', at: ['customer'], text: /^d\.o\.b$/i },
    { id: 'activation-date', what: '"Activation Date"', at: ['customer'], text: /^activation date$/i },
    { id: 'mpesa-details', what: '"M-PESA Details"', at: ['customer'], text: /^m-pesa details$/i },
    { id: 'mpesa-balance', what: '"M-PESA Personal Balance"', at: ['customer'], text: /^m-pesa personal balance$/i },
    { id: 'tab-fuliza', what: 'tab "Fuliza"', at: ['customer'], text: /^fuliza$/i, tags: '[role="tab"]' },
    { id: 'tab-mshwari', what: 'tab "M-Shwari"', at: ['customer'], text: /^m-?shwari$/i, tags: '[role="tab"]' },
    { id: 'tab-kcb', what: 'tab "KCB..."', at: ['customer'], text: /^kcb/i, tags: '[role="tab"]' },
    { id: 'tab-fdn', what: 'tab "Frequently Dialed..."', at: ['customer'], text: /^frequently dialed/i, tags: '[role="tab"]' },
    { id: 'view-all', what: 'button "View All"', at: ['customer'], text: /^view all$/i, tags: 'button' },
    { id: 'calling-input', what: '[role="dialog"] input[name="calling_number"]', at: ['calling_number'], css: '[role="dialog"] input[name="calling_number"]' }
  ];

  /* Clicks that decide something or change the customer's line. The report leaves these to the agent, except the ones in FOLLOWS. */
  const DECISION = /submit|confirm|proceed|approve|sim ?swap|swap now|\bbar\b|suspend|wipe|delete|deactivate|reset|send|save|cancel|complete/i;

  /* Once the agent has clicked Proceed on secondary vetting, the rest of the swap needs no new decision. */
  const FOLLOWS = [
    { stage: 'simex', on: /^(proceed|submit)$/i, why: 'Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.' },
    { stage: 'submitted', on: /^proceed$/i, why: 'The swap was already sent. This only asks for its status.' },
    { stage: 'result', on: /^close$/i, why: 'Closes the result' }
  ];

  /* Values that are the same for thousands of customers, so they stay readable. */
  const PLAIN = /^(active|inactive|idle|expiry|expired|suspended|pooled|deleted|barred|pass|passed|fail|failed|yes|no|y|n|on|off|true|false|ok|male|female|m|f|prepaid|postpaid|prepay|postpay|hybrid|verified|not verified|unverified|valid|invalid|success|successful|error|completed?|pending|open|closed|n\/?a|no data|none|null|undefined|-+|national id|passport|military id|alien id|kes|ksh|kes\.|normal|golden|platinum|opted in|not opted in|reachable|unreachable|roaming|not roaming|whitelisted|not whitelisted|clear|flagged)$/i;
  const VERDICT = /^(pass|passed|fail|failed|ok|clear|flagged|verified|not verified|success|successful|error)$/i;

  /* Interface words are never learned as part of someone's name, even when View 360 returns them in a field called "name". */
  const COMMON = new Set('sim swap line number calling caller check checks pre status history network age location fraud frequency request requests white whitelist whitelisted golden platinum special high alert iprs barring divert roaming pooled corporate regulated account customer details vetting secondary primary search results submit proceed continue next back cancel close confirm view all quick actions overview mpesa pesa shwari kcb fuliza airtime balance limit loan savings data voice sms bundle bundles product plan tariff prepaid postpaid safaricom home daily weekly monthly date name first middle last full gender document type bio card registration activation the and for not new old has was with from this that agent serial simex card error message success failed completed reason click enter your please select search type is in at to on of or no be can an it by if as any all one two you last least hours hour days day month months ago been reached others other self have are was only verified active inactive perform request requests received processed successful valid validation system following number numbers frequently dialed dialled gsm postpay postpaid transactions transaction refer shop vetting correct answer answers tracker comment comments scan identity subscriber interaction interactions add go back services call calls care center centre team lead role user profile open pending order orders service financial financials home internet fibre router reset refresh wifi password manage view download link install version activate activation deactivate application app apps sent resend copy paste edit save delete remove update filter sort page details detail info information help support blank none normal expiry idle pool pooled deleted barred network hours location provide ownership perform limit lipa mdogo pochi biashara okoa jahazi tunukiwa payment payments money merchant agent paybill till buy goods withdraw withdrawal deposit loans saving savings lock target excise duty facility fee non functional contact recent installed latest version operating resources restrict end usage consumers top'.split(' ').map(w => w.toUpperCase()));

  /* "How to reset your Wi-Fi" is a title, even in a field called "name". */
  const looksLikeName = s => /^[\p{L}'’.\- ]+$/u.test(s) && s.split(' ').length <= 5 && !/(^| )(to|your|the|for|of|how|and|with)( |$)/i.test(s);
  /* Two to five capitalised words, none of them interface wording: "KIPTOO BARASA". Single words are masked once View 360 shows them as a name. */
  const couldBeName = s => looksLikeName(s) && s.includes(' ') && s.split(' ').every(w => /^\p{Lu}/u.test(w)) && !s.toUpperCase().match(/\p{L}+/gu).some(w => COMMON.has(w));

  const LABELS = /^(first name|middle name|last name|full names?|id number|document (type|number)|d\.o\.b|date of birth|gender|activation date|registration date|opt in date|bio card|account overview|quick actions|msisdn|count|amount|date|status|balance|recipient|loan limit amount|current loan amount|savings account balance|data and sms bundles|product name)$/i;
  const isKnownLabel = s => !/\d{4}/.test(s) && LABELS.test(s) || FIELDS.some(f => f.shows && s.length < 45 && f.shows.test(s)) || CHECKS.some(c => s.length < 60 && !/\d{4}/.test(s) && c.shows.test(s));

  /* c: { text, messages, status, dialogTitle, fields: [label + name], verdicts, checks } — only what is visible, and only the open dialog when there is one.
     status: the text of View 360's own result box. checks: how many sentences have a pass or fail icon. */
  function stageOf(c) {
    const said = [c.messages, c.status, c.dialogTitle].join(' ');
    if (/swap[^.]{0,80}received|proceed to check status/i.test(said)) return 'submitted';
    if (/swap[^.]{0,80}(success|complete|fail|reject|declin)|(success|fail)[^.]{0,60}swap/i.test(said)) return 'result';
    if (c.checks > 2 || c.verdicts > 1) {
      if (/calling number pre-?check/i.test(c.text)) return 'calling_checks';
      return c.checks > 2 || /(number|line|msisdn) to (be )?swap|pre-?check|iprs|white-?list/i.test(c.text) ? 'line_checks' : 'calling_checks';
    }
    if (c.fields.some(f => /sim[ _-]?ex|imsi|serial|iccid/i.test(f))) return 'simex';
    if (/secondary (vetting|details|check)/i.test(c.text)) return 'secondary';
    if (c.fields.some(f => /calling[ _-]?number/i.test(f))) return 'calling_number';
    if (/search results (of|for)/i.test(c.text) || /bio card/i.test(c.text)) return 'customer';
    if (c.fields.some(f => /search|msisdn/i.test(f))) return 'search';
    return 'other';
  }

  globalThis.V3R = Object.assign(globalThis.V3R || {}, { VETPAD: '4.2.1', STAGES, FIELDS, CHECKS, ANCHORS, DECISION, FOLLOWS, PLAIN, VERDICT, COMMON, looksLikeName, couldBeName, isKnownLabel, stageOf });
})();
