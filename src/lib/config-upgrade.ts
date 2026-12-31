import type { VettingField, VettingType } from '../types/index.js';
import { labelMain } from './note.js';

const RULE_KEYS = ['label', 'info', 'violationAdvice', 'role', 'itemType', 'excludeFromCount', 'compactChip', 'attachTo'] as const;

/**
 * Brings saved types up to date with config entries marked `since` a newer version than the saved one.
 * Fields listed in `retired` are removed once. Secondary questions are re-sorted once when `orderSince` is newer.
 * Everything else the user changed, reordered or deleted is left alone.
 */
export function upgradeTypes(saved: VettingType[], defaults: VettingType[], savedVersion: number): boolean {
  const isNew = (x: { since?: number }) => (x.since ?? 0) > savedVersion;
  let modified = false;

  for (const def of defaults) {
    const type = saved.find(t => t.id === def.id);
    if (!type) {
      if (isNew(def)) { saved.push(structuredClone(def)); modified = true; }
      continue;
    }
    const retired = new Set((def.retired || []).filter(isNew).map(r => r.id));
    for (const list of ['required', 'optional', 'diyActions'] as const) {
      const before = type[list]?.length ?? 0;
      if (list === 'diyActions') type.diyActions &&= type.diyActions.filter(d => !retired.has(d.id));
      else type[list] &&= type[list].filter(f => !retired.has(f.id));
      if ((type[list]?.length ?? 0) < before) modified = true;
    }
    const outcomes = type.outcomes?.filter(o => !retired.has(o.id));
    if (outcomes && outcomes.length < (type.outcomes?.length ?? 0)) { type.outcomes = outcomes; modified = true; }
    const about = def.contacts?.about;
    if (def.contacts && (type.contacts?.about !== about || Object.keys(def.contacts).some(key => !(key in (type.contacts ?? {}))))) {
      // The user cannot change what it says, so it is always the newest.
      type.contacts = { ...def.contacts, ...type.contacts, ...(about && { about }) };
      modified = true;
    }
    if (type.name === def.name) {
      if (def.shortName && !type.shortName) { type.shortName = def.shortName; modified = true; }
      if (def.passedNote && !type.passedNote) { type.passedNote = def.passedNote; modified = true; }
    }
    for (const { from, to } of def.commentEdits || []) {
      const i = type.comments?.indexOf(from) ?? -1;
      if (!type.comments || i < 0) continue;
      type.comments[i] = to;
      modified = true;
    }
    for (const list of ['required', 'optional'] as const) {
      const defFields = def[list] || [];
      defFields.forEach((field, i) => {
        const mine = [...(type.required || []), ...(type.optional || [])].find(f => f.id === field.id);
        if (!mine) {
          if (!isNew(field)) return;
          const target = (type[list] ??= []);
          const before = target.findIndex(f => f.id === defFields[i - 1]?.id);
          target.splice(i === 0 ? 0 : before >= 0 ? before + 1 : target.length, 0, structuredClone(field));
          modified = true;
          return;
        }
        if (isNew(field)) {
          for (const key of RULE_KEYS) {
            if (field[key] === undefined) delete mine[key];
            else Object.assign(mine, { [key]: field[key] });
          }
          modified = true;
        }
        modified = addMissing(mine, field) || modified;
      });
    }
    if ((def.orderSince ?? 0) > savedVersion) modified = sortFields(type, def, f => f.role === 'secondary') || modified;
    if ((def.reasonOrderSince ?? 0) > savedVersion) modified = sortFields(type, def, f => f.itemType === 'policy' && Boolean(f.compactChip)) || modified;
    if ((def.diyOrderSince ?? 0) > savedVersion && type.diyActions) modified = sortById(type.diyActions, (def.diyActions || []).map(d => d.id)) || modified;
    for (const diy of def.diyActions || []) {
      const mine = type.diyActions?.find(d => d.id === diy.id);
      if (mine) {
        for (const key of ['label', 'adviceText'] as const) {
          if (!diy.was?.includes(mine[key])) continue;
          mine[key] = diy[key];
          modified = true;
        }
        if (diy.was && !mine.was) { mine.was = [...diy.was]; modified = true; }
        if (mine.smsId && diy.smsWas?.includes(mine.smsId)) { mine.smsId = diy.smsId; modified = true; }
        if (diy.smsId && !mine.smsId && isNew({ since: diy.smsSince })) { mine.smsId = diy.smsId; modified = true; }
        continue;
      }
      if (!isNew(diy)) continue;
      (type.diyActions ??= []).push(structuredClone(diy));
      modified = true;
    }
  }
  return modified;
}

function addMissing(mine: VettingField, field: VettingField): boolean {
  let changed = false;
  if (field.was?.includes(mine.label)) {
    mine.label = field.label;
    // The explanations go with the label they were written for.
    if (field.noteWas && field.info) mine.info = field.info;
    if (field.noteWas && field.violationAdvice) mine.violationAdvice = field.violationAdvice;
    changed = true;
  }
  if (field.was && !mine.was) { mine.was = [...field.was]; changed = true; }
  // The user's own wording is used in notes, so the short forms only go with the wording they were made for.
  if (field.short && !mine.short && labelMain(mine.label) === labelMain(field.label)) { mine.short = field.short; changed = true; }
  if (field.tip && mine.tip !== field.tip && labelMain(mine.label) === labelMain(field.label)) { mine.tip = field.tip; changed = true; }
  if (field.onlyWhenDifferent && !mine.onlyWhenDifferent) { mine.onlyWhenDifferent = field.onlyWhenDifferent; changed = true; }
  if (field.noteText && !mine.noteText && (mine.violationAdvice ?? field.violationAdvice) === field.violationAdvice) {
    mine.noteText = field.noteText;
    changed = true;
  }
  if (field.noteText && mine.noteText && field.noteWas?.includes(mine.noteText)) { mine.noteText = field.noteText; changed = true; }
  if (field.info && mine.info && field.infoWas?.includes(mine.info)) { mine.info = field.info; changed = true; }
  if (field.noteWas && !mine.noteWas) { mine.noteWas = [...field.noteWas]; changed = true; }
  if (field.v360 && !mine.v360) { mine.v360 = field.v360; changed = true; }
  if (field.lenAlt && !mine.lenAlt) { mine.lenAlt = [...field.lenAlt]; changed = true; }
  if (field.phone && mine.phone === undefined) { mine.phone = true; changed = true; }
  if (field.caller && mine.caller === undefined) { mine.caller = true; changed = true; }
  if (field.kind && mine.kind === undefined) { mine.kind = field.kind; changed = true; }
  if (field.mpesaTxn && mine.mpesaTxn === undefined) { mine.mpesaTxn = field.mpesaTxn; changed = true; }
  if (field.multiline && mine.multiline === undefined) { mine.multiline = true; mine.maxLines = field.maxLines; changed = true; }
  if (field.v360PasteOnly && mine.v360PasteOnly === undefined) { mine.v360PasteOnly = true; changed = true; }
  return changed;
}

/** Puts the types in the default order, with the user's own types after them in the order they had. */
export function sortTypes(saved: VettingType[], defaults: VettingType[]): void {
  const place = (t: VettingType): number => {
    const i = defaults.findIndex(d => d.id === t.id);
    return i < 0 ? defaults.length : i;
  };
  saved.sort((a, b) => place(a) - place(b));
}

/** Puts the default's fields of one sort in the default order. The user's own fields keep their places. */
function sortFields(type: VettingType, def: VettingType, isOne: (f: VettingField) => boolean): boolean {
  return sortById(type.optional || [], (def.optional || []).filter(isOne).map(f => f.id));
}

/** Puts the entries that are in `order` in that order, in the places they have between them. */
function sortById<T extends { id: string }>(list: T[], order: string[]): boolean {
  const slots = list.flatMap((f, i) => (order.includes(f.id) ? [i] : []));
  const sorted = slots.flatMap(i => list[i] ?? []).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  let changed = false;
  slots.forEach((slot, i) => {
    const field = sorted[i];
    if (!field || list[slot] === field) return;
    list[slot] = field;
    changed = true;
  });
  return changed;
}
