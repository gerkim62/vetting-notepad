import type { MpesaTxnItem } from './parser.js';

const DATE = /\bon\s+(\d{1,2}\/\d{1,2}\/\d{2,4})\s+at\s+(\d{1,2}:\d{2}\s*(?:[AP]M)?)/i;
const PHONE = /\s*((?:\+?254|0)[17][\d*]{8})$/;

/** Who the money went to and how, from the words after the amount. */
function readParty(message: string): { type: string; name: string; number: string } {
  const airtime = /of airtime(?:\s+for\s+(\+?\d{9,13}))?/i.exec(message);
  if (airtime) return { type: 'Airtime', name: '', number: airtime[1] ?? '' };
  const agent = /withdraw\s+ksh[\d,.]+\s+from\s+(\d{4,8})\s*-\s*(.+?)(?=\s+new\s+m-?pesa|\.|$)/i.exec(message);
  if (agent) return { type: 'Withdrawal', name: agent[2] ?? '', number: agent[1] ?? '' };
  const to = /\b(sent|paid)\s+to\s+(.+?)(?=\s+for\s+account\b|\.?\s+on\s+\d|$)/i.exec(message);
  const whole = (to?.[2] ?? '').replace(/\.$/, '').trim();
  const number = PHONE.exec(whole)?.[1] ?? '';
  const type = /\sfor\s+account\b/i.test(message) ? 'Pay Bill' : /paid/i.test(to?.[1] ?? '') ? 'Buy Goods' : to ? 'Send Money' : '';
  return { type, name: number ? whole.replace(PHONE, '').trim() : whole, number: number.replace(/^\+?254/, '0') };
}

/** The transactions in one or more M-PESA messages, as the customer got them. Empty when the text has none. */
export function readMpesaSms(text: string): MpesaTxnItem[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  const starts = [...flat.matchAll(/\b([A-Z][A-Z0-9]{9})\s+Confirmed\b/gi)];
  return starts.flatMap((start, i) => {
    const message = flat.slice(start.index, starts[i + 1]?.index);
    // The first amount is the transaction's. The balance and the cost come after it.
    const amount = /ksh\.?\s*(\d[\d,]*(?:\.\d{1,2})?)/i.exec(message)?.[1] ?? '';
    // Money that came in: the other person is the sender, which is not what these boxes ask for.
    if (!amount || /\breceived\s+ksh/i.test(message)) return [];
    const tid = (start[1] ?? '').toUpperCase();
    const date = DATE.exec(message);
    const dateTime = date ? `${date[1]} ${date[2]}` : '';
    const { type, name, number } = readParty(message);
    const otherParty = [number, name].filter(Boolean).join(' - ');
    return {
      tid, dateTime, type, otherParty, recipientNumber: number, recipientName: name, status: 'Completed', currency: 'KES', amount,
      formattedCompact: [tid, dateTime, name || number || type, amount].join(' | ')
    };
  });
}
