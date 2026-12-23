/**
 * Vetting Text Parser & Reverse Re-population Engine
 * Parses standard clipboard vetting blocks back into type selection, values, statuses, and comments.
 */

import { VettingType, VettingField } from '../types/index.js';
import { labelMain, noteLabel, noteName, policyNote, readAutoText } from './note.js';

export interface ParsedVettingResult {
  typeId: string | null;
  comment: string;
  values: Record<string, string>;
  status: Record<string, string | null>;
  /** Self-service advice, outcome and second failure, when the note says so. */
  diy?: string[];
  outcome?: string;
  attempt?: number;
}

const OLD_DECLINED = 'policy restriction triggered.';

/** The type whose name or short name starts the note. `preferred` wins when two types share it. */
function typeByHead(firstLine: string, types: VettingType[], preferred: string | null): VettingType | null {
  const line = firstLine.trim().toLowerCase();
  const found = types.filter(t => [t.name, noteName(t)].some(n => line === n.toLowerCase() || line.startsWith(`${n.toLowerCase()}:`)));
  return found.find(t => t.id === preferred) ?? found.sort((a, b) => noteName(b).length - noteName(a).length)[0] ?? null;
}

const isLabel = (it: VettingField, key: string): boolean =>
  [noteLabel(it), labelMain(it.label), ...(it.was || []).map(labelMain)].some(l => l.toLowerCase() === key.toLowerCase());

function cleanLabel(rawLabel?: string | null): string {
  if (!rawLabel) return '';
  const parts = String(rawLabel).split('//');
  const part0 = parts[0];
  return (part0 ?? '').trim().toLowerCase();
}

/**
 * Checks whether the given text looks like a vetting clipboard block.
 */
export function isVettingClipboardText(rawText: string | null | undefined, types: VettingType[]): boolean {
  if (!rawText || typeof rawText !== 'string') return false;
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;

  const firstLine = (lines[0] ?? '').toLowerCase();

  const named = typeByHead(firstLine, types, null);
  if (named) {
    const items = [...(named.required || []), ...(named.optional || [])];
    if (lines.slice(1).some(l => items.some(it => isLabel(it, l.split(':')[0]?.trim() ?? '')))) return true;
  }

  // Check header match
  for (const t of types) {
    const copyTitle = (t.copyTitle || `${t.name} – Vetting`).toLowerCase();
    const typeName = t.name.toLowerCase();
    if (firstLine === copyTitle || firstLine.includes(typeName) || firstLine.includes('– vetting') || firstLine.includes('- vetting')) {
      return true;
    }
  }

  // Count key-value line matches against known field labels
  let matchedFields = 0;
  for (const line of lines) {
    if (line.includes(':')) {
      const parts = line.split(':');
      const key = cleanLabel(parts[0]);
      for (const t of types) {
        const allItems = [...(t.required || []), ...(t.optional || [])];
        if (allItems.some(it => cleanLabel(it.label) === key || cleanLabel(it.label).includes(key) || key.includes(cleanLabel(it.label)))) {
          matchedFields++;
          break;
        }
      }
    }
  }

  return matchedFields >= 2;
}

/**
 * Parses raw vetting text into typeId, comment, values, and status.
 */
export function parseVettingText(rawText: string | null | undefined, types: VettingType[], fallbackTypeId: string | null = null): ParsedVettingResult {
  const defaultTypeId = fallbackTypeId ?? (types[0] ? types[0].id : null);
  const result: ParsedVettingResult = {
    typeId: defaultTypeId,
    comment: '',
    values: {},
    status: {}
  };

  if (!rawText || typeof rawText !== 'string' || !Array.isArray(types) || types.length === 0) {
    return result;
  }

  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return result;

  // 1. Detect Type
  let matchedType: VettingType | null = typeByHead(lines[0] ?? '', types, fallbackTypeId);
  const headed = matchedType !== null;
  const firstLine = (lines[0] ?? '').toLowerCase();

  // Sort by copyTitle / name length descending so longer/more specific names match first (e.g. 'Airtime Reversal' before 'M-PESA Reversal')
  const sortedTypes = [...types].sort((a, b) => {
    const aLen = Math.max((a.copyTitle || '').length, a.name.length);
    const bLen = Math.max((b.copyTitle || '').length, b.name.length);
    return bLen - aLen;
  });

  if (!matchedType) for (const t of sortedTypes) {
    const copyTitle = (t.copyTitle || `${t.name} – Vetting`).toLowerCase();
    const typeName = t.name.toLowerCase();
    if (
      firstLine === copyTitle ||
      firstLine.startsWith(`${copyTitle}:`) ||
      firstLine.startsWith(`${typeName}:`) ||
      firstLine.startsWith(`${typeName} –`) ||
      firstLine.startsWith(`${typeName} -`) ||
      firstLine.includes(typeName)
    ) {
      matchedType = t;
      break;
    }
  }

  // If first line wasn't an exact title match, search all lines for title match
  if (!matchedType) {
    for (const line of lines) {
      const l = line.toLowerCase();
      for (const t of types) {
        const copyTitle = (t.copyTitle || `${t.name} – Vetting`).toLowerCase();
        if (l === copyTitle) {
          matchedType = t;
          break;
        }
      }
      if (matchedType) break;
    }
  }

  // If still not matched, score types by matching field labels
  if (!matchedType) {
    let bestScore = 0;
    for (const t of types) {
      const allItems = [...(t.required || []), ...(t.optional || [])];
      let score = 0;
      for (const line of lines) {
        if (line.includes(':')) {
          const parts = line.split(':');
          const key = cleanLabel(parts[0]);
          if (allItems.some(it => cleanLabel(it.label) === key || cleanLabel(it.label).includes(key))) {
            score++;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        matchedType = t;
      }
    }
  }

  if (matchedType) {
    result.typeId = matchedType.id;
  } else if (fallbackTypeId) {
    matchedType = types.find(t => t.id === fallbackTypeId) ?? (types[0] ?? null);
  } else {
    matchedType = types[0] ?? null;
  }

  if (!matchedType) return result;

  const allItems = [...(matchedType.required || []), ...(matchedType.optional || [])];

  // Helper to match a field by label string
  const findField = (keyStr: string): VettingField | null => {
    const exact = allItems.find(it => it.itemType !== 'policy' && isLabel(it, keyStr));
    if (exact) return exact;
    const cleanKey = cleanLabel(keyStr).replace(/[^a-z0-9]/g, ' ').trim();
    const keyTokens = cleanKey.split(/\s+/).filter(Boolean);

    // 1. Exact or prefix match
    const match = allItems.find(it => {
      const cl = cleanLabel(it.label).replace(/[^a-z0-9]/g, ' ').trim();
      return cl === cleanKey || cl.startsWith(cleanKey) || cleanKey.startsWith(cl);
    });
    if (match) return match;

    // 2. Token overlap score
    let bestField: VettingField | null = null;
    let maxOverlap = 0;
    for (const it of allItems) {
      const cl = cleanLabel(it.label).replace(/[^a-z0-9]/g, ' ').trim();
      const fieldTokens = cl.split(/\s+/).filter(Boolean);
      let overlap = 0;
      for (const tok of keyTokens) {
        if (fieldTokens.includes(tok)) overlap++;
      }
      if (overlap > maxOverlap && overlap >= 1) {
        maxOverlap = overlap;
        bestField = it;
      }
    }
    return bestField;
  };

  // 2. Parse lines
  let startIndex = 0;
  // If first line was header, check for embedded advice/comment
  if (lines.length > 0) {
    const l0 = lines[0] ?? '';
    const l0Lower = l0.toLowerCase();
    const copyTitle = (matchedType.copyTitle || `${matchedType.name} – Vetting`).toLowerCase();
    const typeName = matchedType.name.toLowerCase();
    if (
      headed ||
      l0Lower === copyTitle ||
      l0Lower.startsWith(`${copyTitle}:`) ||
      l0Lower.startsWith(`${typeName}:`) ||
      l0Lower.startsWith(`${typeName} –`) ||
      l0Lower.startsWith(`${typeName} -`) ||
      l0Lower.includes(typeName)
    ) {
      startIndex = 1;
      const colonIdx = l0.indexOf(':');
      if (colonIdx !== -1) {
        const potentialComment = l0.slice(colonIdx + 1).trim();
        // If not empty and not just the type name/vetting
        if (potentialComment && !potentialComment.toLowerCase().includes('– vetting')) {
          const auto = readAutoText(matchedType, potentialComment);
          if (!auto) result.comment = potentialComment;
          else {
            result.diy = auto.diy;
            if (auto.outcome) result.outcome = auto.outcome;
            if (auto.attempt) result.attempt = auto.attempt;
            if (auto.policyId) result.status[auto.policyId] = 'failed';
          }
        }
      }
    }
  }

  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineLower = line.toLowerCase();

    // Check for Siebel summary lines or referral / callback footer notes to skip
    if (
      lineLower.startsWith('vetting: passed') ||
      lineLower.startsWith('vetting: failed') ||
      lineLower.startsWith('advised:') ||
      line.startsWith('Referred to Retail') ||
      line.startsWith('Failed vetting.') ||
      line.startsWith('Failed vetting again.')
    ) {
      continue;
    }

    // The rule that stopped the vetting, under the agent's own comment.
    const stopped = allItems.find(it => it.itemType === 'policy' && policyNote(it) === line);
    if (stopped) {
      result.status[stopped.id] = 'failed';
      continue;
    }
    // The same in older notes. Only one reason is kept.
    const rule = line.match(/^(.+?):\s*Violated \(Policy Restriction\)$/i)?.[1]?.trim();
    if (rule) {
      const policy = allItems.find(it => it.itemType === 'policy' && isLabel(it, rule));
      // Two old rules had the same name. The advice on the top line tells which one it was.
      const other = result.comment.toLowerCase().startsWith(OLD_DECLINED) && !result.comment.includes(policy?.violationAdvice ?? '');
      const already = allItems.some(it => it.itemType === 'policy' && result.status[it.id] === 'failed');
      if (policy && !other && !already) result.status[policy.id] = 'failed';
      continue;
    }
    // A finished step. One that is no longer in this type must not end up in another field.
    const step = line.match(/^([^:]+):\s*Done$/)?.[1]?.trim();
    if (step) {
      const action = allItems.find(it => it.itemType === 'action' && isLabel(it, step));
      if (action) {
        result.status[action.id] = 'passed';
        result.values[action.id] = 'Done';
      }
      if (action || !allItems.some(it => isLabel(it, step))) continue;
    }

    if (!line.includes(':')) {
      // Unlabeled line -> Treat as comment if no comment set yet
      if (!result.comment) {
        result.comment = line;
      } else {
        result.comment += '\n' + line;
      }
      continue;
    }

    // Split potentially comma-separated fields on the line
    const kvSegments = line.split(/,\s*(?=[^:]+:)/);

    for (const segment of kvSegments) {
      const match = segment.match(/^\s*([^:]+?)\s*:\s*(.*?)(?:\s*\((Passed|Failed|not counted)\))?\s*$/i);
      if (match) {
        const rawKey = (match[1] ?? '').trim();
        let rawVal = (match[2] ?? '').trim();
        const rawStatus = match[3] ? match[3].toLowerCase() : null;

        // Dynamically match any grouped fields via configured groupLabel or composite label
        const matchedGroupItem = allItems.find(it => {
          if (!it.group) return false;
          const kLower = rawKey.toLowerCase();
          if (it.groupLabel && it.groupLabel.toLowerCase() === kLower) return true;
          if (it.groupLabel && it.groupLabel.toLowerCase().replace(/\s*&\s*/g, ' and ') === kLower.replace(/\s*&\s*/g, ' and ')) return true;
          return false;
        });

        if (matchedGroupItem && matchedGroupItem.group) {
          const groupMembers = allItems.filter(it => it.group === matchedGroupItem.group);
          if (groupMembers.length > 0) {
            const isFailedVal = rawVal.toLowerCase() === 'failed' || rawStatus === 'failed';
            // No mark means passed. Only failed answers are marked now.
            const isPassedVal = !isFailedVal;

            if (rawVal.includes('/')) {
              const parts = rawVal.split('/').map(s => s.trim());
              groupMembers.forEach((member, idx) => {
                const part = parts[idx];
                result.values[member.id] = (part && part.toLowerCase() !== 'none' && part.toLowerCase() !== 'failed') ? part : '';
              });
            } else {
              if (rawVal.toLowerCase() !== 'failed' && rawVal.toLowerCase() !== 'passed') {
                result.values[groupMembers[0].id] = rawVal;
              }
            }

            if (isFailedVal) {
              groupMembers.forEach(m => { result.status[m.id] = 'failed'; });
            } else if (isPassedVal) {
              groupMembers.forEach(m => { result.status[m.id] = null; });
            }
            continue;
          }
        }

        const field = findField(rawKey);
        if (field) {
          if (rawVal.toLowerCase() === 'failed') {
            rawVal = '';
            result.status[field.id] = 'failed';
          } else if (rawStatus === 'failed') {
            result.status[field.id] = 'failed';
          } else if (rawStatus === 'passed' || (!rawStatus && ['primary', 'secondary'].includes(field.role ?? ''))) {
            result.status[field.id] = null;
          }
          result.values[field.id] = rawVal;
        }
      }
    }
  }

  return result;
}

/* ==========================================================================
   Smart M-PESA Transaction Statement Parser (View360-style)
   ========================================================================== */

export interface MpesaTxnItem {
  tid: string;
  dateTime: string;
  type: string;
  otherParty: string;
  recipientNumber: string;
  recipientName: string;
  status: string;
  currency: string;
  amount: string;
  formattedCompact: string;
}

export interface ParsedMpesaResult {
  [key: string]: unknown;
  msisdn?: string;
  customerName?: string;
  transactions: MpesaTxnItem[];
  txn1?: string;
  txn2?: string;
  tid?: string;
  receiptNumber?: string;
  amount?: string;
  dateTime?: string;
  completionTime?: string;
  recipient?: string;
  recipientNumber?: string;
  recipientName?: string;
  orgName?: string;
  otherParty?: string;
  type?: string;
}

/**
 * Parses raw copied M-PESA transaction extracts into structured details.
 * Supports both multiline extracts and single-line/tabular statement rows.
 */
export function parseMpesaTxnText(rawText: string | null | undefined): ParsedMpesaResult | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const text = rawText.trim();
  if (!text) return null;

  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;

  // 1. Check for single-line / tabular transaction statement rows
  // Example: UJ60396QNL 06/10/2026 07:30:00 Pay Bill 400200 - Co-operative Bank Money Transfer Completed KES -3,000.00
  const tabularRowRegex = /^([A-Z0-9]{10})\s+(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}(?::\d{2})?)\s+(Pay\s*Bill|Buy\s*Goods(?:\s*and\s*Services)?|Send\s*Money|Customer\s*Transfer|Deposit|Withdrawal|[A-Za-z\s]+?)\s+(?:(\d{4,8})\s*-\s*)?(.+?)\s+(Completed|Failed|Reversed|Cancelled|Pending)\s+(?:(?:KES|KSH)\s*)?(-?[\d,]+(?:\.\d{1,2})?)(?:\s*(?:KES|KSH))?$/i;

  const tabularTransactions: MpesaTxnItem[] = [];
  for (const line of lines) {
    const m = line.match(tabularRowRegex);
    if (m) {
      const tid = (m[1] ?? '').toUpperCase();
      const dateTime = m[2] ?? '';
      const type = (m[3] ?? '').trim();
      const shortcode = (m[4] ?? '').trim();
      let orgOrParty = (m[5] ?? '').trim();
      const status = m[6] ?? 'Completed';
      const rawAmt = m[7] ?? '';

      // Normalize amount to positive formatted string (e.g. 3,000.00)
      const cleanAmt = rawAmt.replace(/^-/, '').trim();

      let recipientNumber = shortcode;
      let recipientName = orgOrParty;
      let otherParty = shortcode ? `${shortcode} - ${orgOrParty}` : orgOrParty;

      if (!recipientNumber && orgOrParty.includes('-')) {
        const parts = orgOrParty.split('-');
        recipientNumber = parts[0]?.trim().replace(/^\+?254([17]\d)/, '0$1') ?? '';
        recipientName = parts.slice(1).join('-').trim();
      }

      const formattedCompact = `${tid} | ${dateTime} | ${recipientName || otherParty} | ${cleanAmt}`;

      tabularTransactions.push({
        tid,
        dateTime,
        type,
        otherParty,
        recipientNumber,
        recipientName,
        status,
        currency: 'KES',
        amount: cleanAmt,
        formattedCompact
      });
    }
  }

  if (tabularTransactions.length > 0) {
    const firstTxn = tabularTransactions[0];
    return {
      transactions: tabularTransactions,
      txn1: tabularTransactions[0]?.formattedCompact || '',
      txn2: tabularTransactions[1]?.formattedCompact || '',
      tid: firstTxn?.tid,
      receiptNumber: firstTxn?.tid,
      amount: firstTxn?.amount,
      dateTime: firstTxn?.dateTime,
      completionTime: firstTxn?.dateTime,
      recipient: firstTxn?.otherParty,
      recipientNumber: firstTxn?.recipientNumber,
      recipientName: firstTxn?.recipientName,
      orgName: firstTxn?.recipientName,
      otherParty: firstTxn?.otherParty,
      type: firstTxn?.type
    };
  }

  // 2. Multiline statement extract parsing
  const tidRegex = /^(?:(?:receipt\s*(?:no\.?|id)?|txn\s*(?:id|no\.?)?|transaction\s*id)[:\s-]*)?([A-Z0-9]{10})$/i;
  const dateTimeRegex = /^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}(?::\d{2})?$/;
  const amountRegex = /^-?\d+(?:,\d{3})*(?:\.\d{1,2})?$/;
  const currencyRegex = /^(?:KES|KSH|USD)$/i;
  const statusRegex = /^(?:Completed|Failed|Reversed|Cancelled|Pending)$/i;

  const tidIndices: { index: number; tid: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(tidRegex);
    if (match) {
      if (
        (i + 1 < lines.length && dateTimeRegex.test(lines[i + 1])) ||
        (i + 2 < lines.length && dateTimeRegex.test(lines[i + 2]))
      ) {
        tidIndices.push({ index: i, tid: match[1].toUpperCase() });
      }
    }
  }

  if (tidIndices.length === 0) {
    return null;
  }

  let headerPhone = '';
  let headerName = '';

  const firstTidIdx = tidIndices[0].index;
  const headerLines = lines.slice(0, firstTidIdx);
  for (const hLine of headerLines) {
    const phoneMatch = hLine.match(/^(?:one|\+?254|0)?([17]\d{8})$/i);
    if (phoneMatch) {
      headerPhone = '0' + phoneMatch[1];
      continue;
    }
    if (/^[A-Za-z\s]{2,40}$/.test(hLine) && !currencyRegex.test(hLine) && !statusRegex.test(hLine)) {
      if (!headerName) headerName = hLine;
    }
  }

  const transactions: MpesaTxnItem[] = [];

  for (let t = 0; t < tidIndices.length; t++) {
    const startIdx = tidIndices[t].index;
    const endIdx = t + 1 < tidIndices.length ? tidIndices[t + 1].index : lines.length;
    const block = lines.slice(startIdx, endIdx);

    const tid = tidIndices[t].tid;
    let dateTime = '';
    let type = '';
    let otherParty = '';
    let status = '';
    let currency = 'KES';
    let rawAmount = '';

    for (let j = 1; j < block.length; j++) {
      const line = block[j];
      const combinedAmountMatch = line.match(/^(?:KES|KSH)\s*(-?\d+(?:,\d{3})*(?:\.\d{1,2})?)$/i) ||
                                  line.match(/^(-?\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:KES|KSH)$/i);

      if (!dateTime && dateTimeRegex.test(line)) {
        dateTime = line;
      } else if (currencyRegex.test(line)) {
        currency = line.toUpperCase();
      } else if (statusRegex.test(line)) {
        status = line;
      } else if (combinedAmountMatch) {
        rawAmount = combinedAmountMatch[1];
      } else if (amountRegex.test(line.replace(/,/g, ''))) {
        rawAmount = line;
      } else if (!type && !line.includes('****') && !/^\d/.test(line)) {
        type = line;
      } else if (!otherParty) {
        otherParty = line;
      }
    }

    let recipientName = otherParty;
    let recipientNumber = otherParty;
    if (otherParty.includes('-')) {
      const parts = otherParty.split('-');
      recipientNumber = parts[0].trim().replace(/^\+?254([17]\d)/, '0$1');
      const candidate = parts.slice(1).join('-').trim();
      if (candidate) recipientName = candidate;
    } else {
      recipientNumber = otherParty.replace(/^\+?254([17]\d)/, '0$1');
    }

    const cleanAmount = (rawAmount || '').replace(/^[-\s]+/, '').replace(/,/g, '').trim();
    const formattedCompact = `${tid} | ${dateTime} | ${recipientName || otherParty} | ${cleanAmount}`;

    transactions.push({
      tid,
      dateTime,
      type,
      otherParty,
      recipientNumber,
      recipientName,
      status,
      currency,
      amount: cleanAmount,
      formattedCompact
    });
  }

  const txn1 = transactions[0]?.formattedCompact || '';
  const txn2 = transactions[1]?.formattedCompact || '';
  const firstTxn = transactions[0];

  return {
    msisdn: headerPhone || undefined,
    customerName: headerName || undefined,
    transactions,
    txn1,
    txn2,
    tid: firstTxn?.tid,
    receiptNumber: firstTxn?.tid,
    amount: firstTxn?.amount,
    dateTime: firstTxn?.dateTime,
    completionTime: firstTxn?.dateTime,
    recipient: firstTxn?.otherParty,
    recipientNumber: firstTxn?.recipientNumber,
    recipientName: firstTxn?.recipientName,
    orgName: firstTxn?.recipientName,
    otherParty: firstTxn?.otherParty,
    type: firstTxn?.type
  };
}

/**
 * Resolves the appropriate value from a parsed M-PESA statement for a given vetting field.
 * Strictly config-driven via item.mpesaTxn (identical to item.v360) — zero guessing.
 * Supports standard aliases (receiptNumber -> tid, completionTime -> dateTime, otherParty -> recipientNumber).
 * Returns null if no explicit mpesaTxn mapping exists on the field.
 */
export function resolveMpesaPastedFieldValue(
  item: VettingField | null | undefined,
  parsedMpesa: ParsedMpesaResult | null | undefined
): string | null {
  if (!item || !parsedMpesa || !item.mpesaTxn) return null;
  const key = item.mpesaTxn;
  if (key === 'receiptNumber' || key === 'tid') {
    return parsedMpesa.tid || parsedMpesa.receiptNumber || null;
  }
  if (key === 'completionTime' || key === 'dateTime') {
    return parsedMpesa.dateTime || parsedMpesa.completionTime || null;
  }
  if (key === 'otherParty' || key === 'recipientNumber') {
    return parsedMpesa.recipientNumber || parsedMpesa.recipient || parsedMpesa.otherParty || null;
  }
  if (key === 'recipientName' || key === 'orgName') {
    return parsedMpesa.recipientName || parsedMpesa.orgName || null;
  }
  const val = parsedMpesa[key];
  return typeof val === 'string' && val.length > 0 ? val : null;
}


