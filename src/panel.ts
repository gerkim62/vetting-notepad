// @ts-nocheck
/**
 * Vetting Notepad — Chrome Extension Controller
 * Ultra-compact, fast, KISS, lightweight.
 */
import { MIN_WINDOW_WIDTH } from './lib/window-size.js';
import defaultConfig from './safaricom-vetting-config.json';
import { AppDialog, DEFAULT_KEYBOARD_SHORTCUTS } from './lib/dialog.js';
import { CallTracker, V360_CALLER, V360_HELLO, callHash, callerNumber, isNumberQuestion, isPageReport, sameIdNumber } from './lib/caller.js';
import { StatsBook, type Count, type StatNames, type Stats } from './lib/stats.js';
import { VetTrace, type How } from './lib/vet-trace.js';
import { StatsView } from './lib/stats-view.js';
import { reasonApplies, tileSpans } from './lib/decline-rows.js';
import { QuickButton, readPlace } from './lib/quick-button.js';
import { QuickNotes, noteId } from './lib/quick-notes.js';
import { freshTemplate, updateTemplates } from './lib/sms-upgrade.js';
import { MessageLine, copiedMessage } from './lib/message-line.js';
import { pasteProblem } from './lib/paste-check.js';
import { fillFromMpesa } from './lib/mpesa-fill.js';
import { attachFieldUndo } from './lib/field-undo.js';
import { AND, codesIn, partsOf, phonesIn } from './lib/pick.js';
import { attachAutoExpand } from './lib/multiline.js';
import { escapeHtml, escapeRegExp, smsCount, uid, getAppVersion, getBuildName, dropVar, dropUnknownVars } from './lib/utils.js';
import { SmartCallPad, migrateCallpadStorage, readPads } from './lib/callpad.js';
import { DEFAULT_MAX_SECONDARY, groupStatus, tallySecondary } from './lib/tally.js';
import { ContactsView } from './lib/contacts-view.js';
import { emptyDraft, type Draft } from './lib/contact-draft.js';
import { mergeBook, readBook, savedBook } from './lib/contacts.js';
import { buildNote, declinedBy, labelMain, noteResult, type NoteInput } from './lib/note.js';
import { V360_LINK, V360_UNDO, V360_UNDO_OVER, isMessageOf, isV360Message, hintText, saidText, isView360Url, resolveRef, sameNumber, unavailableReason, unsureText, verdict, type V360Snapshot } from './lib/view360.js';
import { cleanPhone, expectedLength, isFullLength, lengthState } from './lib/field-length.js';
import { sortTypes, upgradeTypes } from './lib/config-upgrade.js';
import { parseVettingText, isVettingClipboardText, parseMpesaTxnText, resolveMpesaPastedFieldValue } from './lib/parser.js';
import { initShortcuts } from './lib/shortcuts.js';
import { SwapRun, type Say, type SwapView } from './lib/swap-run.js';
import { V360_SWAP_HOME, commentWords, isSameComment, isSwapPage, nine } from './lib/swap-page.js';
import { RichNotepad, htmlForCopy, writeDualClipboard } from './lib/notepad.js';
import { NotesBox } from './lib/notes-box.js';
import { editedLong, isEmptyNote, noteName, readNotes } from './lib/notes.js';
import {
  buildExportPayload,
  validateImportPayload,
  exportConfiguration,
  buildDebugDiagnostics,
  exportDebugDiagnostics
} from './lib/exporter.js';
import 'quill/dist/quill.snow.css';
import './panel.css';
import type { LineOffer, NoteItem, VettingField, VettingType } from './types/index.js';
import { logger } from './lib/logger.js';
import { renderIcon, initIcons } from './lib/icons.js';
import { answerKey, carryOver, type FormAnswers } from './lib/carry.js';
import { TypeBar } from './lib/type-bar.js';
import {
  getVarSuggestions,
  saveVarRecord,
  deleteVarRecord,
  isVarRemembered,
  isVarHighChurn,
  purgeVarFromHistory,
  migrateLegacyVars
} from './lib/var-history.js';

const morphTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const copyFeedbackTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const autoExpanders = new WeakMap<HTMLTextAreaElement, { adjustHeight: () => void }>();

const Storage = {
  async get(key, fallback) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        const res = await chrome.storage.local.get(key);
        return res[key] !== undefined ? res[key] : fallback;
      } catch (e) {
        logger.captureError('storage', e, { action: 'get', key });
        return fallback;
      }
    }
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      logger.captureError('storage', e, { action: 'get-localStorage', key });
      return fallback;
    }
  },
  /** Says whether it was saved. */
  async set(key, value) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        await chrome.storage.local.set({ [key]: value });
        return true;
      } catch (e) {
        logger.captureError('storage', e, { action: 'set', key });
      }
      return false;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      logger.captureError('storage', e, { action: 'set-localStorage', key });
      return false;
    }
  },
  async setMultiple(obj) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        await chrome.storage.local.set(obj);
        return;
      } catch (e) {
        logger.captureError('storage', e, { action: 'setMultiple' });
      }
      return;
    }
      try {
        for (const [k, v] of Object.entries(obj)) {
          localStorage.setItem(k, JSON.stringify(v));
        }
      } catch (e) {
        logger.captureError('storage', e, { action: 'setMultiple-localStorage' });
      }
    },
    async remove(key) {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        try {
          await chrome.storage.local.remove(key);
        } catch (e) {
          logger.captureError('storage', e, { action: 'remove', key });
        }
        return;
      }
      try {
        localStorage.removeItem(key);
      } catch (e) {
        logger.captureError('storage', e, { action: 'remove-localStorage', key });
      }
    },
    async getMultiple(keys) {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        try {
          return await chrome.storage.local.get(keys);
        } catch (e) {
          logger.captureError('storage', e, { action: 'getMultiple', keys });
          return {};
        }
      }
      const res = {};
      for (const k of keys) {
        try {
          const v = localStorage.getItem(k);
          if (v !== null) res[k] = JSON.parse(v);
        } catch (e) {
          logger.captureError('storage', e, { action: 'getMultiple-localStorage', key: k });
        }
      }
      return res;
    }
  };

  function defaultVettingTypes() {
    return JSON.parse(JSON.stringify(defaultConfig?.types || []));
  }

  let types = [];
  let settings = { theme: 'auto', autoClear: 0 };
  let callAttempt = 1;
  let notes = [];
let activeNoteId = null;
let typeBar: TypeBar | null = null;
let saveNotesTimer = null;

let activeTypeId = null;
let savedComments = [];
let formValues = {};
let itemStatus = {};
let autoClearTimer = null;
let autoClearSeconds = 0;
let clearCallpadOnClear = false;
let quickSmsSearchQuery = '';

const curType = () => types.find(t => t.id === activeTypeId) || types[0] || null;
const curValues = () => {
  const tId = activeTypeId || (types[0] ? types[0].id : 'default');
  return formValues[tId] || (formValues[tId] = {});
};
const curStatus = () => {
  const tId = activeTypeId || (types[0] ? types[0].id : 'default');
  return itemStatus[tId] || (itemStatus[tId] = {});
};

/** Customer details sent from View 360. Kept in memory only: never stored or logged, and dropped on Clear. */
let view360: V360Snapshot | null = null;
/** Vetting types already filled from the current customer, so a field the agent empties stays empty. */
let filledTypes = new Set<string>();
/** Fields the agent marked by hand. Automatic pass/fail leaves these alone. */
let manualStatus: Record<string, Record<string, boolean>> = {};
const markManual = (id: string) => {
  if (activeTypeId) (manualStatus[activeTypeId] ??= {})[id] = true;
};

/** The calling number, which is the same in every vetting type. */
let callingNumber = '';
/** The calling number as it was filled in for the agent. Once they change it, it is theirs and is not replaced. */
let autoNumber = '';
const calls = new CallTracker();
/** The call that the answers in the form belong to. */
let formCall = 0;
/**
 * Forms, by type, that still hold an earlier caller's customer: who that was in View 360, and which attempt it was.
 * They keep their own calling number. Every other form belongs to the caller on the line.
 */
let oldForms = new Map<string, { customer: V360Snapshot | null; attempt: number }>();
/** The ID number of the customer open in View 360, for comparing only. */
let shownId = '';
/** The ID numbers typed in the form, and who was open in View 360 at that time. */
let typedIds = '';
let typedWhileShown = '';
/** What each type held when it was last copied. */
let copiedForms: Record<string, string> = {};
/** Answers that came along from another type, by type and field, as they were then. They are not the agent's work in this type. */
let carried: Record<string, Record<string, string>> = {};
/** The last type the agent left that shares questions with others. */
let carryFrom = '';

let fillingOrders: Record<string, string[]> = {};
const curFillingOrder = () => {
  const tId = activeTypeId || (types[0] ? types[0].id : 'default');
  return fillingOrders[tId] || (fillingOrders[tId] = []);
};
const recordFillingOrder = (id: string) => {
  if (!id) return;
  const order = curFillingOrder();
  if (!order.includes(id)) {
    order.push(id);
  }
};

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  settings.theme = theme;
  Storage.set('vpad.settings', settings);
}

const saveTypes = () => { Storage.setMultiple({ 'vpad.types': types, 'vpad.active': activeTypeId }); };
const saveSettings = () => { Storage.set('vpad.settings', settings); };

/* ==========================================================================
   Reusable CreatableSelect Component
   ========================================================================== */
class CreatableSelect {
  static n = 0;
  constructor(root, o = {}) {
    this.o = { options: [], value: null, placeholder: 'Select or type...', onChange: null, onCreate: null, ...o };
    this.opts = this.o.options.map(CreatableSelect.norm);
    this.val = this.o.value !== null ? String(this.o.value) : (this.opts[0] ? this.opts[0].value : null);
    this.q = ''; this.dirty = false; this.isOpen = false; this.idx = 0; this.items = [];
    this.id = 'cs' + (++CreatableSelect.n);
    this.root = root;
    this.renderSkeleton();
    this.sync();
  }

  static norm(x) {
    return typeof x === 'object' ? { value: String(x.value), label: String(x.label ?? x.value) } : { value: String(x), label: String(x) };
  }

  get selected() {
    return this.opts.find(o => o.value === this.val) || null;
  }

  setOptions(newOpts, newVal = null) {
    this.opts = newOpts.map(CreatableSelect.norm);
    if (newVal !== null) this.val = String(newVal);
    this.sync();
    this.render();
  }

  renderSkeleton() {
    this.root.innerHTML = `
      <div class="box">
        <input role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${this.id}-l" autocomplete="off" spellcheck="false" placeholder="${this.o.placeholder}">
        <span class="ctl">
          <button type="button" class="tog" tabindex="-1" aria-label="Toggle">
            ${renderIcon('ChevronDown', { size: 14, class: 'arrow' })}
          </button>
        </span>
      </div>
      <ul id="${this.id}-l" role="listbox"></ul>
    `;
    this.input = this.root.querySelector('input');
    this.list = this.root.querySelector('ul');
    this.box = this.root.querySelector('.box');

    this.box.addEventListener('click', () => this.open());
    this.root.querySelector('.tog').addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.isOpen) {
        this.close();
      } else {
        this.open();
      }
    });

    this.list.addEventListener('mousedown', e => e.preventDefault());
    this.list.addEventListener('click', e => {
      const li = e.target.closest('li[data-i]');
      if (li) this.pick(this.items[+li.dataset.i]);
    });

    this.input.addEventListener('focus', () => {
      this.root.classList.add('focus');
      this.input.select();
      this.sync();
    });
    this.input.addEventListener('blur', () => {
      this.root.classList.remove('focus');
      this.close();
    });
    this.input.addEventListener('input', () => {
      this.dirty = true;
      this.q = this.input.value;
      this.idx = 0;
      this.open();
      this.render();
    });
    this.input.addEventListener('keydown', e => this.key(e));
  }

  sync() {
    if (!this.dirty) {
      this.input.value = this.selected ? this.selected.label : '';
    }
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.root.classList.add('open');
    this.input.setAttribute('aria-expanded', 'true');
    this.render();
    this.sync();
  }

  close() {
    if (!this.isOpen && !this.dirty) return;
    this.isOpen = false;
    this.dirty = false;
    this.q = '';
    this.root.classList.remove('open');
    this.input.setAttribute('aria-expanded', 'false');
    this.sync();
  }

  hl(label) {
    const q = this.q.trim();
    if (!q) return CreatableSelect.esc(label);
    const terms = q.split(/\s+/).filter(Boolean);
    if (!terms.length) return CreatableSelect.esc(label);
    let escaped = CreatableSelect.esc(label);
    terms.forEach(term => {
      const reg = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      escaped = escaped.replace(reg, '<mark>$1</mark>');
    });
    return escaped;
  }

  static esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  render() {
    if (!this.isOpen) return;
    const q = this.q.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    this.items = this.opts.filter(o => {
      if (!terms.length) return true;
      const lbl = (o.label || '').toLowerCase();
      return terms.every(t => lbl.includes(t));
    }).map(o => ({ o }));
    const exact = this.opts.some(o => (o.label || '').toLowerCase() === q);
    if (q && !exact) {
      this.items.push({ create: this.q.trim() });
    }

    this.idx = Math.min(this.idx, Math.max(this.items.length - 1, 0));
    const tick = renderIcon('Check', { size: 13, class: 'tick' });

    this.list.innerHTML = this.items.length ? this.items.map((it, i) => it.create !== undefined
      ? `<li role="option" id="${this.id}-o${i}" data-i="${i}" class="create">+ Create “${CreatableSelect.esc(it.create)}”</li>`
      : `<li role="option" id="${this.id}-o${i}" data-i="${i}" aria-selected="${it.o.value === this.val}"><span>${this.hl(it.o.label)}</span>${tick}</li>`).join('')
      : '<li class="empty">No results</li>';

    this.paintActive(true);
  }

  paintActive(scroll) {
    this.list.querySelectorAll('li.active').forEach(l => l.classList.remove('active'));
    const el = this.list.querySelector(`li[data-i="${this.idx}"]`);
    if (el) {
      el.classList.add('active');
      this.input.setAttribute('aria-activedescendant', el.id);
      if (scroll) el.scrollIntoView({ block: 'nearest' });
    }
  }

  pick(it) {
    if (!it) return;
    let o = it.o;
    if (it.create !== undefined) {
      o = { value: uid(), label: it.create };
      this.opts.push(o);
      this.o.onCreate?.(o);
    }
    this.val = o.value;
    this.close();
    this.sync();
    this.o.onChange?.(this.val, this);
  }

  key(e) {
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      if (!this.isOpen) return this.open();
      const n = this.items.length;
      if (!n) return;
      this.idx = (this.idx + (k === 'ArrowDown' ? 1 : -1) + n) % n;
      this.paintActive(true);
    } else if (k === 'Enter') {
      if (this.isOpen) {
        e.preventDefault();
        this.pick(this.items[this.idx]);
      }
    } else if (k === 'Escape') {
      if (this.isOpen) {
        e.preventDefault();
        this.close();
      }
    }
  }
}

/* ==========================================================================
   Message Line
   ========================================================================== */
const messages = new MessageLine(document.getElementById('msgLine'), () => document.getElementById('quickDock')?.getBoundingClientRect());

function showBanner(message, actionLabel = null, actionCallback = null, durationMs = 3500, type = 'info') {
  const actions = actionLabel && actionCallback ? [{ label: actionLabel, run: actionCallback }] : [];
  const tone = type === 'warning' ? 'warn' : type === 'error' ? 'danger' : type;
  messages.show({ text: message, actions, ms: durationMs, tone });
}

// Alias for backwards compatibility
const showToast = showBanner;

let activeDiyState: Record<string, string[]> = {};
let activeOutcomeState: Record<string, string> = {};

function morphButton(btn: HTMLElement | null, text: string, iconName = 'Check', type: 'success' | 'error' = 'success', durationMs = 1200) {
  if (!btn) return;
  const originalHtml = btn.dataset.origHtml || btn.innerHTML;
  btn.dataset.origHtml = originalHtml;

  btn.classList.remove('morph-success', 'morph-error');
  btn.classList.add(type === 'error' ? 'morph-error' : 'morph-success');

  const icon = renderIcon(iconName, { size: 12, strokeWidth: 2.2 });
  btn.innerHTML = `${icon}<span>${escapeHtml(text)}</span>`;

  const existingTimer = morphTimers.get(btn);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    btn.classList.remove('morph-success', 'morph-error');
    btn.innerHTML = originalHtml;
    delete btn.dataset.origHtml;
    morphTimers.delete(btn);
  }, durationMs);
  morphTimers.set(btn, timer);
}

/* ==========================================================================
   View 360 Bio-Card Clipboard Parser
   ========================================================================== */
function parseView360Text(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const text = rawText.trim();
  if (!text) return null;

  const labelDefs = [
    { key: 'firstName', regex: /^f?irst\s*name$/i, colonRegex: /^f?irst\s*name[:\t]\s*(.*)$/i },
    { key: 'middleName', regex: /^(?:middle|second)\s*name$/i, colonRegex: /^(?:middle|second)\s*name[:\t]\s*(.*)$/i },
    { key: 'lastName', regex: /^(?:(?:last|third)\s*name|surname)$/i, colonRegex: /^(?:(?:last|third)\s*name|surname)[:\t]\s*(.*)$/i },
    { key: 'gender', regex: /^(?:gender|sex)$/i, colonRegex: /^(?:gender|sex)[:\t]\s*(.*)$/i },
    { key: 'dob', regex: /^(?:d\.?o\.?b\.?|date\s*of\s*birth)$/i, colonRegex: /^(?:d\.?o\.?b\.?|date\s*of\s*birth)[:\t]\s*(.*)$/i },
    { key: 'docType', regex: /^(?:document\s*type|doc\s*type|id\s*type)$/i, colonRegex: /^(?:document\s*type|doc\s*type|id\s*type)[:\t]\s*(.*)$/i },
    { key: 'idNumber', regex: /^(?:id\s*number|id\s*no\.?|document\s*number)$/i, colonRegex: /^(?:id\s*number|id\s*no\.?|document\s*number)[:\t]\s*(.*)$/i },
    { key: 'ageOnNetwork', regex: /^(?:age\s*on\s*(?:the\s*)?network|tenure)$/i, colonRegex: /^(?:age\s*on\s*(?:the\s*)?network|tenure)[:\t]\s*(.*)$/i }
  ];

  const isLabel = (str) => labelDefs.some(d => d.regex.test(str) || d.colonRegex.test(str));

  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const data = {};
  let matchCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check colon/tab delimiter on same line
    let foundSameLine = false;
    for (const def of labelDefs) {
      const cm = line.match(def.colonRegex);
      if (cm) {
        data[def.key] = (cm[1] || '').trim();
        matchCount++;
        foundSameLine = true;
        break;
      }
    }
    if (foundSameLine) continue;

    // Check alternating lines (label on line i, value on line i+1)
    const def = labelDefs.find(d => d.regex.test(line));
    if (def) {
      matchCount++;
      if (i + 1 < lines.length && !isLabel(lines[i + 1])) {
        data[def.key] = lines[i + 1];
        i++; // consume value line
      } else {
        data[def.key] = '';
      }
    }
  }

  // Must have matched at least one genuine View 360 label line
  if (matchCount === 0) return null;

  let yob = '';
  if (data.dob) {
    const yMatch = data.dob.match(/\b(19\d\d|20\d\d)\b/);
    if (yMatch) yob = yMatch[1];
  }

  const nameParts = [data.firstName, data.middleName, data.lastName].filter(p => p && p !== '-' && p.toLowerCase() !== 'n/a');
  const fullName = nameParts.join(' ');

  return {
    firstName: data.firstName || '',
    middleName: data.middleName || '',
    lastName: data.lastName || '',
    fullName: fullName,
    gender: data.gender || '',
    dob: data.dob || '',
    yob: yob,
    docType: data.docType || '',
    idNumber: data.idNumber || '',
    ageOnNetwork: data.ageOnNetwork || ''
  };
}

/* ==========================================================================
   Label Parser (Separates Clean Label from Reference Hint marked with //)
   ========================================================================== */
function parseLabel(raw) {
  const str = String(raw || '');
  const idx = str.indexOf('//');
  if (idx === -1) {
    return { main: str.trim(), hint: '', copy: str.trim() };
  }
  const main = str.slice(0, idx).trim();
  const hint = str.slice(idx + 2).trim();
  return { main, hint, copy: main || str.trim() };
}

/* ==========================================================================
   Build Text Output & Copy Operations
   ========================================================================== */
function getFieldRole(it: Partial<VettingField> | null | undefined): 'identifier' | 'primary' | 'secondary' | 'action' | 'policy' {
  if (!it) return 'identifier';
  return it.role || 'identifier';
}

function isVettingItem(it: Partial<VettingField> | null | undefined): boolean {
  if (!it) return false;
  if (it.isVetting !== undefined) return Boolean(it.isVetting);
  const role = getFieldRole(it);
  return role === 'primary' || role === 'secondary';
}

function isPrimaryItem(it: Partial<VettingField> | null | undefined): boolean {
  if (!it) return false;
  return getFieldRole(it) === 'primary';
}

/** What the panel under the form says once the vetting has to stop. */
function getCallbackInfo(t, st) {
  const { kind } = noteResult(t, noteInput(t));
  const primary = [...t.required, ...t.optional].some(it => st[it.id] === 'failed' && isPrimaryItem(it));
  return { show: kind === 'failed', primary };
}

function syncFormValuesFromDom() {
  if (!mainForm) return;
  const v = curValues();
  mainForm.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.mat-input').forEach(input => {
    const id = input.dataset.id;
    if (id) {
      v[id] = input.value;
      if (input.value.trim().length > 0) {
        recordFillingOrder(id);
      }
    }
  });
}

const attemptIn = (typeId: string): number => oldForms.get(typeId)?.attempt ?? callAttempt;
function setAttempt(attempt: number) {
  const old = oldForms.get(activeTypeId);
  if (old) oldForms.set(activeTypeId, { ...old, attempt });
  else callAttempt = attempt;
}

function noteInput(t: VettingType): NoteInput {
  return {
    values: formValues[t.id] ?? {}, status: itemStatus[t.id] ?? {}, order: fillingOrders[t.id], diy: activeDiyState[t.id],
    outcome: activeOutcomeState[t.id], attempt: attemptIn(t.id), skip: isUnvettable
  };
}

function buildCopyText(t) {
  if (!t) return '';
  syncFormValuesFromDom();
  return buildNote(t, noteInput(t));
}

async function writeToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    logger.warn('clipboard', 'navigator.clipboard.writeText failed, trying execCommand copy', { err });
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e2) {
      logger.captureError('clipboard', e2, { action: 'execCommandCopy' });
      return false;
    }
  }
}

/* ==========================================================================
   Auto-Clear Countdown on Clear Button
   ========================================================================== */
const btnClear = document.getElementById('btnClear');
const clearBtnText = document.getElementById('clearBtnText');
let clearBtnParts = [];

function stopAutoClear() {
  if (autoClearTimer) {
    clearInterval(autoClearTimer);
    autoClearTimer = null;
  }
  autoClearSeconds = 0;
  btnClear.classList.remove('countdown-active');
  clearBtnText.textContent = 'Clear';
  messages.clear('autoClear');
}

function startAutoClear(typeId) {
  stopAutoClear();
  if (!settings.autoClear || settings.autoClear <= 0) return;

  autoClearSeconds = settings.autoClear;
  btnClear.classList.add('countdown-active');
  clearBtnText.textContent = `Clear (${autoClearSeconds}s)`;

  const showCountdown = () => messages.show({
    key: 'autoClear', ms: 0, tone: 'warn', text: `Clearing in ${autoClearSeconds}s`,
    actions: [{ label: 'Cancel', run: stopAutoClear }]
  });
  showCountdown();

  autoClearTimer = setInterval(async () => {
    autoClearSeconds--;
    if (autoClearSeconds <= 0) {
      stopAutoClear();
      countEvent('autoClear');
      noteNext('none');
      if (oldForms.has(typeId)) {
        clearOldForms([typeId]);
        showClearedFeedback();
        return;
      }
      formValues[typeId] = {};
      itemStatus[typeId] = {};
      activeDiyState[typeId] = [];
      delete activeOutcomeState[typeId];
      delete copiedForms[typeId];
      delete carried[typeId];
      delete fillingOrders[typeId];
      vetTrace.drop(typeId);
      countedVets = Object.fromEntries(Object.entries(countedVets).filter(([, v]) => v.typeId !== typeId));
      countedSms = new Set();
      callingNumber = '';
      // A calling number that is alone in a type was only there because this one had it.
      for (const t of types) if (!hasWork(t)) delete formValues[t.id]?.[callerField(t)?.id];
      view360 = null;
      filledTypes = new Set();
      manualStatus = {};
      renderForm();
      syncForm();
      showClearedFeedback();
      setTimeout(() => {
        checkClipboardForVetting(false);
      }, 350);
    } else {
      clearBtnText.textContent = `Clear (${autoClearSeconds}s)`;
      showCountdown();
    }
  }, 1000);
}

/** Returns a function that puts every form back as it is now. */
function rememberCall(): () => void {
  const restoreTrace = vetTrace.remember();
  const old = {
    values: structuredClone(formValues), status: structuredClone(itemStatus), diy: structuredClone(activeDiyState),
    outcome: structuredClone(activeOutcomeState), attempt: callAttempt, view360, filledTypes, manualStatus: structuredClone(manualStatus),
    orders: structuredClone(fillingOrders), copiedForms, carried: structuredClone(carried), countedVets, countedSms, lastDid, callingNumber, autoNumber, formCall, typedIds, typedWhileShown, oldForms: new Map(oldForms)
  };
  return () => {
    restoreTrace();
    formValues = old.values;
    itemStatus = old.status;
    view360 = old.view360;
    filledTypes = old.filledTypes;
    manualStatus = old.manualStatus;
    activeDiyState = old.diy;
    activeOutcomeState = old.outcome;
    callAttempt = old.attempt;
    fillingOrders = old.orders;
    copiedForms = old.copiedForms;
    carried = old.carried;
    countedVets = old.countedVets;
    countedSms = old.countedSms;
    lastDid = old.lastDid;
    callingNumber = old.callingNumber;
    autoNumber = old.autoNumber;
    formCall = old.formCall;
    typedIds = old.typedIds;
    typedWhileShown = old.typedWhileShown;
    oldForms = old.oldForms;
    // Someone else has called since.
    if (isOccupied() && formCall !== calls.id) startNewCaller();
    renderForm();
    syncForm();
  };
}

/** Empties every form, puts in the number of the caller on the line, and returns a function that puts everything back. */
function resetCall(nextCustomer: V360Snapshot | null = null) {
  const restore = rememberCall();
  formValues = {};
  itemStatus = {};
  oldForms = new Map();
  view360 = nextCustomer;
  filledTypes = new Set();
  manualStatus = {};
  activeDiyState = {};
  activeOutcomeState = {};
  callAttempt = 1;
  fillingOrders = {};
  copiedForms = {};
  carried = {};
  countedVets = {};
  countedSms = new Set();
  lastDid = {};
  vetTrace.reset();
  callingNumber = '';
  autoNumber = '';
  fillCaller();
  renderForm();
  syncForm();
  glowCaller();
  return restore;
}

/** The work so far is an earlier caller's from now on. Empty forms get the number of the caller on the line. */
function startNewCaller() {
  for (const t of types) {
    if (oldForms.has(t.id)) continue;
    if (!hasWork(t)) {
      vetTrace.drop(t.id);
      delete carried[t.id];
      delete lastDid[t.id];
      continue;
    }
    const it = callerField(t);
    if (it) (formValues[t.id] ??= {})[it.id] ??= callingNumber;
    oldForms.set(t.id, { customer: view360, attempt: callAttempt });
  }
  view360 = null;
  filledTypes = new Set();
  callAttempt = 1;
  setCallingNumber(calls.number);
  autoNumber = calls.number;
  formCall = calls.id;
}

/** Empties forms of an earlier caller and gives them to the one on the line, whose own forms stay as they are. */
function clearOldForms(ids: string[]) {
  for (const id of ids) {
    oldForms.delete(id);
    vetTrace.drop(id);
    lastDid = Object.fromEntries(Object.entries(lastDid).filter(([typeId]) => typeId !== id));
    for (const part of [formValues, itemStatus, manualStatus, activeDiyState, activeOutcomeState, fillingOrders, copiedForms, carried]) delete part[id];
    filledTypes.delete(id);
  }
  countedVets = Object.fromEntries(Object.entries(countedVets).filter(([, v]) => !ids.includes(v.typeId)));
  renderForm();
  syncForm();
}

/** Clear in the message about a new caller. */
function clearEarlierCaller() {
  if (oldForms.size === 0 || !isOccupied()) return clearCall();
  stopAutoClear();
  countUse('clear');
  const uncount = countCleared([...oldForms.keys()], 'clearedNewCall');
  const restore = rememberCall();
  clearOldForms([...oldForms.keys()]);
  messages.show({
    key: 'cleared', text: 'Cleared the earlier caller', ms: 6000,
    actions: [{ label: 'Undo', run: () => { countUndo('newCall'); uncount(); restore(); } }]
  });
}

/** Clears the forms of the earlier caller by itself once none of them is left to copy. */
function clearDoneForms() {
  const ids = [...oldForms.keys()];
  if (ids.length === 0 || types.some(t => ids.includes(t.id) && needsCopy(t))) return;
  const restore = rememberCall();
  clearOldForms(ids);
  sayCleared(restore);
}

function sayCleared(restore: () => void) {
  messages.show({
    key: 'cleared', text: 'Cleared for the new caller', ms: 10000,
    actions: [{ label: 'Undo', run: () => { countUndo('newCall'); restore(); } }]
  });
}

const padsToClear = (): string[] => (clearCallpadOnClear && smartCallPadInstance ? smartCallPadInstance.getPads().filter(pad => pad.trim()) : []);

/** Whether Clear would change anything. A number that would only be filled in again does not count. */
const canClear = (): boolean => anyWork() || !!view360 || callingNumber !== calls.number || callAttempt > 1 || padsToClear().length > 0
  || Object.values(activeDiyState).some(ids => ids?.length) || Object.values(activeOutcomeState).some(Boolean);

function clearCall() {
  stopAutoClear();

  const pads = padsToClear();
  if (!canClear()) {
    // A second press must not take the Undo away.
    if (!messages.isShowing('cleared')) messages.show({ text: 'Nothing to clear', ms: 2000 });
  } else {
    countUse('clear');
    const uncount = countCleared(types.map(t => t.id), 'cleared');
    const restore = resetCall();
    if (pads.length) smartCallPadInstance.setPads(['']);
    messages.show({
      key: 'cleared', text: pads.length ? 'Call and Callpad cleared' : 'Cleared', ms: 6000,
      actions: [{
        label: 'Undo',
        run: () => {
          countUndo('clear');
          uncount();
          restore();
          // What was written since is kept as well.
          if (pads.length) smartCallPadInstance.setPads([...pads, ...smartCallPadInstance.getPads().filter(pad => pad.trim())]);
          setMiddleActionButton('clear');
        }
      }]
    });
  }

  setTimeout(() => {
    checkClipboardForVetting(false);
  }, 350);
}
btnClear.onclick = clearCall;

/** For the countdown, which clears without a click. */
function showClearedFeedback() {
  // Kept as they are, so that the countdown still finds its text.
  if (!btnClear.classList.contains('cleared-success')) clearBtnParts = [...btnClear.childNodes];
  btnClear.classList.add('cleared-success');
  btnClear.innerHTML = `
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m5 12 5 5L20 7"/></svg>
    <span>Cleared</span>
  `;
  setTimeout(() => {
    btnClear.classList.remove('cleared-success');
    btnClear.replaceChildren(...clearBtnParts);
  }, 1200);
}

/* ==========================================================================
   Main Form Rendering (Masked Underline Slots)
   ========================================================================== */
const mainForm = document.getElementById('mainForm');

/** The wait before the first tip. From one to the next there is none. */
const TIP_AFTER_MS = 400;
/** Opens or closes the info tip in a moment. */
let popoverTimeout = null;

function closeInfoPopover() {
  clearTimeout(popoverTimeout);
  const pop = document.getElementById('activeSakaPopover');
  if (pop) pop.remove();
  document.querySelectorAll('.mat-info-btn.active').forEach(b => b.classList.remove('active'));
}

const infoBodyHtml = (text: string) => text.split('\n').map(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('•') || trimmed.startsWith('-')) {
    return `<div class="pop-bullet"><span class="pop-dot">•</span><span>${escapeHtml(trimmed.replace(/^[•-]\s*/, ''))}</span></div>`;
  }
  return `<div class="pop-line">${escapeHtml(trimmed)}</div>`;
}).join('');

/** Under the button, or above it where there is no room below. */
function placePopover(pop: HTMLElement, btn: HTMLElement) {
  const btnRect = btn.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const left = Math.min(Math.max(10, btnRect.left - 20), window.innerWidth - popRect.width - 10);
  let top = btnRect.bottom + 4;
  if (top + popRect.height > window.innerHeight - 8) top = Math.max(8, btnRect.top - popRect.height - 4);
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function showInfoPopover(btn, text, label) {
  closeInfoPopover();
  if (!text) return;
  btn.classList.add('active');

  const { main: cleanTitle } = parseLabel(label);
  const pop = document.createElement('div');
  pop.className = 'saka-popover';
  pop.id = 'activeSakaPopover';
  pop.dataset.ownerBtn = btn.dataset.infoId;

  // Extract [SAKA XXXX] tag if present
  let articleTag = '';
  let cleanText = text;
  const artMatch = text.match(/^\[SAKA\s+([^\]]+)\]\s*\n?/);
  if (artMatch) {
    articleTag = artMatch[1];
    cleanText = text.slice(artMatch[0].length);
  } else {
    const t = curType();
    if (t && t.article) articleTag = t.article;
  }

  const bodyHtml = infoBodyHtml(cleanText);

  const articleBadge = articleTag ? `<span class="pop-article">${escapeHtml(articleTag)}</span>` : '';

  pop.innerHTML = `
    <div class="pop-header">
      <div class="pop-title-wrap">
        <span class="pop-title">
          ${renderIcon('Info', { size: 10, strokeWidth: 2.6 })}
          ${escapeHtml(cleanTitle)}
        </span>
        ${articleBadge}
      </div>
      <button type="button" class="pop-close" aria-label="Close popover">${renderIcon('X', { size: 10, strokeWidth: 2.5 })}</button>
    </div>
    <div class="pop-content">${bodyHtml}</div>
  `;

  document.body.appendChild(pop);

  placePopover(pop, btn);

  pop.querySelector('.pop-close').onclick = (e) => {
    e.stopPropagation();
    closeInfoPopover();
  };

  pop.addEventListener('mouseenter', () => clearTimeout(popoverTimeout));
  pop.addEventListener('mouseleave', () => {
    popoverTimeout = setTimeout(closeInfoPopover, 300);
  });
}

function setupInfoPopovers() {
  mainForm.querySelectorAll('.mat-info-btn').forEach(btn => {
    const itemId = btn.dataset.infoId;
    const t = curType();
    if (!t) return;
    const it = [...t.required, ...t.optional].find(x => x.id === itemId);
    if (!it || !it.info) return;

    btn.addEventListener('mouseenter', () => {
      clearTimeout(popoverTimeout);
      const show = () => showInfoPopover(btn, it.info, it.label);
      if (document.getElementById('activeSakaPopover')) show();
      else popoverTimeout = setTimeout(show, TIP_AFTER_MS);
    });

    btn.addEventListener('mouseleave', () => {
      clearTimeout(popoverTimeout);
      popoverTimeout = setTimeout(() => {
        const pop = document.getElementById('activeSakaPopover');
        if (pop && !pop.matches(':hover')) {
          closeInfoPopover();
        }
      }, 300);
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pop = document.getElementById('activeSakaPopover');
      if (pop && pop.dataset.ownerBtn === itemId) {
        closeInfoPopover();
      } else {
        showInfoPopover(btn, it.info, it.label);
      }
    });
  });
}

/* ==========================================================================
   Decline Button
   ========================================================================== */
const btnDecline = document.getElementById('btnDecline');
const declineScrim = document.getElementById('declineScrim');
const declinePanel = document.getElementById('declinePanel');

/** The rules that can stop this vetting, in the order of their tiles. */
const declineReasons = (t: VettingType | null | undefined): VettingField[] =>
  (t?.optional || []).filter(x => x.compactChip && x.itemType === 'policy'
    && reasonApplies(x, id => String(curValues()[id] ?? ''), sameNumber));

function updateDeclineButton() {
  const reasons = declineReasons(curType());
  const picked = reasons.find(r => curStatus()[r.id] === 'failed');
  btnDecline.hidden = reasons.length === 0;
  btnDecline.classList.toggle('on', !!picked);
  btnDecline.firstElementChild.textContent = picked ? labelMain(picked.label) : 'Decline';
}

/** A reason that has fallen away, because the two numbers turned out to be one, must not leave its violation behind. */
function dropStaleDeclineReasons() {
  const t = curType();
  if (!t) return;
  const live = new Set(declineReasons(t).map(r => r.id));
  const st = curStatus();
  for (const r of t.optional || []) {
    if (r.compactChip && r.itemType === 'policy' && !live.has(r.id) && st[r.id]) st[r.id] = null;
  }
}

/** The first tip waits a moment, so that a quick pick never sees it. From one tile to the next there is no wait. The pointer goes through it to the tiles below. */
/** Long enough to cross the gap between two tiles. */
const TIP_STAYS_MS = 80;
let tipTimer: ReturnType<typeof setTimeout> | undefined;
function showTip(tile: HTMLElement, info: string | undefined) {
  const isNext = document.querySelector('.tile-tip') !== null;
  hideTip();
  const text = info?.replace(/^\[SAKA\s+[^\]]+\]\s*/, '');
  if (!text) return;
  const show = () => {
    const pop = document.createElement('div');
    pop.className = 'saka-popover tile-tip';
    pop.id = 'activeSakaPopover';
    pop.setAttribute('role', 'tooltip');
    pop.innerHTML = `<div class="pop-content">${infoBodyHtml(text)}</div>`;
    document.body.appendChild(pop);
    const at = tile.getBoundingClientRect();
    const { width, height } = pop.getBoundingClientRect();
    const middle = at.left + at.width / 2;
    const left = Math.max(8, Math.min(middle - width / 2, window.innerWidth - width - 8));
    // The one on the Decline button opens above the message line, so that both can be read.
    const line = document.getElementById('msgLine');
    const top = tile === btnDecline && line?.classList.contains('on') ? Math.min(at.top, line.getBoundingClientRect().top) : at.top;
    const above = top - height - 8 >= 0;
    pop.classList.toggle('below', !above);
    pop.style.left = `${left}px`;
    pop.style.top = `${above ? top - height - 8 : at.bottom + 8}px`;
    pop.style.setProperty('--arrow', `${middle - left}px`);
  };
  if (isNext) show();
  else tipTimer = setTimeout(show, TIP_AFTER_MS);
}
function leaveTip() {
  clearTimeout(tipTimer);
  tipTimer = setTimeout(hideTip, TIP_STAYS_MS);
}
function hideTip() {
  clearTimeout(tipTimer);
  closeInfoPopover();
}

const commentCard = document.getElementById('commentCard');
const commentQuiet = document.querySelector<HTMLInputElement>('#commentQuiet');

/** 'ticking' shows the picked tile for a moment, then the panel shrinks into the button. Both take no more picks. */
let declineState: 'closed' | 'open' | 'ticking' | 'shrinking' = 'closed';
let declineTimer: ReturnType<typeof setTimeout> | undefined;
/** Each of the two steps. The time is also in panel.css. */
const DECLINE_STEP_MS = 120;

function removeDecline() {
  clearTimeout(declineTimer);
  if (declineState === 'closed') return;
  hideTip();
  declineState = 'closed';
  declineScrim.hidden = true;
  declineScrim.classList.remove('closing');
  document.body.classList.remove('declining');
  messages.hold(!commentCard.hidden);
  btnDecline.setAttribute('aria-expanded', 'false');
}

function closeDecline(refocus = false) {
  if (declineState !== 'open' && declineState !== 'ticking') return;
  clearTimeout(declineTimer);
  hideTip();
  declineState = 'shrinking';
  const from = declinePanel.getBoundingClientRect();
  const to = btnDecline.getBoundingClientRect();
  declinePanel.style.transformOrigin = `${to.left + to.width / 2 - from.left}px ${to.top + to.height / 2 - from.top}px`;
  declineScrim.classList.add('closing');
  btnDecline.setAttribute('aria-expanded', 'false');
  if (refocus) btnDecline.focus({ focusVisible: false });
  declineTimer = setTimeout(removeDecline, DECLINE_STEP_MS);
}

/** Opened from a message, the reasons appear under the mouse. The second half of a double click must not pick one. */
let declineReadyAt = 0;
const DECLINE_GUARD_MS = 400;

function openDecline(isUnderMouse = false) {
  removeDecline();
  declineReadyAt = isUnderMouse ? performance.now() + DECLINE_GUARD_MS : 0;
  const t = curType();
  const all = [...t.required, ...t.optional];
  const groups = Map.groupBy(declineReasons(t), r => r.attachTo ?? '');
  declinePanel.innerHTML = [...groups].map(([id, reasons]) => {
    const field = all.find(x => x.id === id);
    return `<h3>${escapeHtml(field ? labelMain(field.label) : 'Other')}</h3><div class="decline-tiles">${reasons.map((r, i) =>
      `<button type="button" data-span="${tileSpans(reasons.length)[i]}" role="menuitemradio" aria-checked="${curStatus()[r.id] === 'failed'}" data-reason="${escapeHtml(r.id)}">${escapeHtml(labelMain(r.label))}</button>`).join('')}</div>`;
  }).join('');
  for (const tile of declinePanel.querySelectorAll('[data-reason]')) {
    tile.addEventListener('mouseenter', () => {
      if (performance.now() < declineReadyAt) return;
      const reason = all.find(x => x.id === tile.dataset.reason);
      showTip(tile, reason?.tip ?? reason?.info);
    });
    tile.addEventListener('mouseleave', leaveTip);
  }
  closeInfoPopover();
  // First, as it hides the message and so gives the form its full height.
  messages.hold(true);
  document.body.classList.add('declining');
  declineScrim.style.height = `${mainForm.offsetHeight}px`;
  declineScrim.hidden = false;
  declineState = 'open';
  btnDecline.setAttribute('aria-expanded', 'true');
  (declinePanel.querySelector('[aria-checked="true"]') ?? declinePanel.querySelector('button'))?.focus({ focusVisible: false });
}

/** Sets the reason and copies the note at once. The same reason again takes it off. */
async function pickDecline(id: string) {
  if (declineState !== 'open') return;
  const t = curType();
  const st = curStatus();
  const isOn = st[id] === 'failed';
  stopAutoClear();
  const rules = [...t.required, ...t.optional].filter(x => x.itemType === 'policy');
  const redraw = rules.some(r => !r.compactChip && st[r.id]);
  for (const r of rules) st[r.id] = null;
  if (!isOn) st[id] = 'failed';
  for (const tile of declinePanel.querySelectorAll('[data-reason]')) tile.setAttribute('aria-checked', String(!isOn && tile.dataset.reason === id));
  if (isOn) {
    closeDecline(true);
  } else {
    hideTip();
    declineState = 'ticking';
    declineTimer = setTimeout(() => closeDecline(true), DECLINE_STEP_MS);
  }
  if (redraw) renderForm();
  renderCallbackPanelOnly();
  syncForm();
  if (isOn) showCopied(false);
  else {
    countUse('decline');
    await doCopy(true);
  }
}

/** The agent closes the reasons without picking one. */
function dismissDecline(refocus = false) {
  if (declineState === 'open') countEvent('declineCancel');
  closeDecline(refocus);
}
btnDecline.onclick = () => (declineState === 'open' ? dismissDecline(true) : openDecline());
declineScrim.onclick = e => {
  if (performance.now() < declineReadyAt) return;
  const tile = e.target.closest('[data-reason]');
  if (tile) pickDecline(tile.dataset.reason);
  else if (!declinePanel.contains(e.target)) dismissDecline(true);
};
/** The tile closest to being above or below the one at `index`. A row is six wide, see `tileSpans`. */
function tileInRow(index: number, by: 1 | -1) {
  let row = -1;
  const places = [...declinePanel.querySelectorAll('.decline-tiles')].flatMap(group => {
    let used = 6;
    return [...group.children].map(el => {
      const span = Number(el.dataset.span);
      if (used + span > 6) { row++; used = 0; }
      used += span;
      return { el, row, middle: used - span / 2 };
    });
  });
  const from = places[index];
  if (!from) return undefined;
  const away = p => Math.abs(p.middle - from.middle);
  return places.filter(p => p.row === from.row + by).sort((a, b) => away(a) - away(b))[0]?.el;
}

// Keys only work while the panel has the focus, so typing in a field is never caught.
declinePanel.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tiles = [...declinePanel.querySelectorAll('button')];
  const at = tiles.indexOf(document.activeElement);
  const next = { ArrowRight: tiles[at + 1], ArrowLeft: tiles[at - 1], ArrowDown: tileInRow(at, 1), ArrowUp: tileInRow(at, -1) };
  if (e.key === 'Escape') dismissDecline(true);
  else if (/^[1-9]$/.test(e.key) && tiles[Number(e.key) - 1]) pickDecline(tiles[Number(e.key) - 1].dataset.reason);
  else if (e.key in next) next[e.key]?.focus();
  else return;
  e.preventDefault();
  e.stopPropagation();
});
document.addEventListener('focusin', e => {
  if (!declineScrim.contains(e.target) && !btnDecline.contains(e.target)) dismissDecline();
});
document.addEventListener('pointerdown', e => {
  if (!declineScrim.contains(e.target) && !btnDecline.contains(e.target)) dismissDecline();
});

function getGroupStatus(grpItems, st) {
  return groupStatus(grpItems || [], st, curValues());
}

function updateTiedGroupBrackets() {
  const t = curType();
  if (!t) return;
  const st = curStatus();
  const allItems = [...t.required, ...t.optional];

  mainForm.querySelectorAll('.tied-group-wrap').forEach(wrap => {
    const grpId = wrap.dataset.group;
    if (!grpId) return;
    const grpItems = allItems.filter(x => x.group === grpId);
    const grpStatus = getGroupStatus(grpItems, st);

    wrap.classList.remove('status-passed', 'status-partial', 'status-failed');
    if (grpStatus) {
      wrap.classList.add(`status-${grpStatus}`);
    }
  });
}

function updateSecondaryCounter() {
  const t = curType();
  const pill = document.getElementById('secCounterPill');
  if (!t || !pill) return;

  const minSec = t.minSecondary || 0;
  if (!minSec) {
    pill.style.display = 'none';
    return;
  }
  pill.style.display = 'inline-flex';

  const { passed, failed, asked } = tallySecondary(t, curStatus(), curValues(), isUnvettable);
  const max = t.maxSecondary || DEFAULT_MAX_SECONDARY;

  pill.textContent = `${passed}/${minSec}${passed >= minSec ? ' ✓' : ''} · asked ${asked}/${max}`;
  pill.title = `${passed} passed, ${failed} failed. ${minSec} needed. A tied pair counts as one question.`;
  pill.classList.toggle('met', passed >= minSec);
  pill.classList.toggle('over', passed < minSec && asked >= max);

  if (failed >= max && !pill.dataset.alertedMax) {
    pill.dataset.alertedMax = 'true';
    showBanner(`${failed} questions failed: advise to call back or visit Retail`, null, null, 6000, 'warn');
  } else if (failed < max) {
    delete pill.dataset.alertedMax;
  }
}

/* ==========================================================================
   View 360 answers: autofill, automatic fail, askable markers
   ========================================================================== */
function findItem(id): VettingField | undefined {
  const t = curType();
  return t ? [...t.required, ...t.optional].find(x => x.id === id) : undefined;
}

/** The customer's View 360 answer for a field, unless the field is about someone else. */
function refFor(it, typeId = activeTypeId) {
  const old = oldForms.get(typeId);
  const customer = old ? old.customer : view360;
  return it?.v360 && !it.v360PasteOnly && isVettingItem(it) ? resolveRef(customer?.refs, it.v360) : null;
}

/** View 360 shows that this question cannot be used for the customer, so an answer to it proves nothing. */
function isUnvettable(it): boolean {
  return !isPrimaryItem(it) && refFor(it)?.available === false;
}

/** The required name, ID number and year of birth of one type, with their values in View 360. */
const detailsFor = (t: VettingType) => t.required.flatMap(it => {
  const value = isPrimaryItem(it) ? refFor(it, t.id)?.values[0] : undefined;
  return value ? [{ it, value }] : [];
});

/** Fills the primary details of one type as real values. Secondary answers are never filled. */
function fillType(t: VettingType, overwrite: boolean): string[] {
  const values = (formValues[t.id] ??= {});
  const status = (itemStatus[t.id] ??= {});
  const order = (fillingOrders[t.id] ??= []);
  filledTypes.add(t.id);
  const filled: string[] = [];
  for (const { it, value } of detailsFor(t)) {
    if (overwrite) {
      status[it.id] = null;
      delete manualStatus[t.id]?.[it.id];
    } else if (String(values[it.id] ?? '').trim() || status[it.id] === 'failed') continue;
    values[it.id] = value;
    if (!order.includes(it.id)) order.push(it.id);
    filled.push(it.id);
    vetTrace.fill(t.id, it.id, 'from360');
  }
  for (const it of [...t.required, ...(t.optional || [])]) {
    const ref = refFor(it, t.id);
    if (!ref || manualStatus[t.id]?.[it.id]) continue;
    if (verdict(it.v360, String(values[it.id] ?? ''), ref, true) === 'failed') status[it.id] = 'failed';
  }
  return filled;
}

/** Fills the open type the first time it is seen, so a field the agent empties stays empty. */
function fillFromView360() {
  const t = curType();
  if (t && view360 && !oldForms.has(t.id) && !filledTypes.has(t.id)) keepingSendUndo(() => fillType(t, false));
}

/* ==========================================================================
   Calling Number, and Telling One Customer From the Next
   ========================================================================== */
const callerField = (t: VettingType | null | undefined): VettingField | undefined =>
  t && [...(t.required || []), ...(t.optional || [])].find(it => it.caller);

/** Puts the calling number in every type of the caller on the line. A copied note stays copied. */
function setCallingNumber(value: string) {
  callingNumber = value;
  for (const t of types) {
    const it = callerField(t);
    if (!it || oldForms.has(t.id)) continue;
    const isCopied = copiedForms[t.id] === formSignature(t);
    (formValues[t.id] ??= {})[it.id] = value;
    if (isCopied) copiedForms[t.id] = formSignature(t);
  }
  if (oldForms.has(activeTypeId)) return;
  const it = callerField(curType());
  const input = it && mainForm.querySelector<HTMLInputElement>(`#inp_${it.id}`);
  if (input && input.value !== value) {
    input.value = value;
    updateRowGuide(it.id);
  }
}

/** Carries an edit of the calling number over to the other types. */
function shareCallingNumber() {
  const it = callerField(curType());
  if (!it || oldForms.has(activeTypeId)) return;
  const value = String(curValues()[it.id] ?? '');
  if (value !== callingNumber) setCallingNumber(value);
}

function fillCaller() {
  if (!calls.number) return;
  setCallingNumber(calls.number);
  autoNumber = calls.number;
  formCall = calls.id;
}

function glowCaller() {
  const it = callerField(curType());
  if (it && !oldForms.has(activeTypeId) && callingNumber && callingNumber === autoNumber) glowFields([it.id]);
}

/** Whether a type holds anything besides the calling number. `own` leaves out what View 360 filled and what came from another type. */
function hasWork(t: VettingType, own = false): boolean {
  const values = formValues[t.id] ?? {};
  const status = itemStatus[t.id] ?? {};
  const cameAlong = (id: string) => own && carried[t.id]?.[id] === answerKey(values[id], status[id]);
  if (Object.entries(status).some(([id, s]) => s && !cameAlong(id))) return true;
  const filled = own ? new Map(detailsFor(t).map(d => [d.it.id, d.value])) : null;
  const items = new Map([...(t.required || []), ...(t.optional || [])].map(it => [it.id, it]));
  return Object.entries(values).some(([id, raw]) => {
    const value = String(raw ?? '').trim();
    const it = items.get(id);
    return value !== '' && !it?.caller && value !== it?.defaultValue?.trim() && value !== filled?.get(id) && !cameAlong(id);
  });
}
const anyWork = () => types.some(t => hasWork(t));
/** Whether there is anything of the caller on the line. A lone number that was filled in and not touched may be replaced by the next caller's. */
const isOccupied = () => types.some(t => !oldForms.has(t.id) && hasWork(t)) || (callingNumber !== '' && callingNumber !== autoNumber);

/* ==========================================================================
   My stats
   ========================================================================== */
/** Features counted in My stats. */
const FEATURES = {
  paste: 'Paste buttons', copy: 'Copy note', quick: 'Quick notes', link: 'Send from 360', decline: 'Decline', diy: 'DIY buttons',
  callpad: 'Callpad', sms: 'SMS templates', book: 'Contacts', keys: 'Shortcuts', notepad: 'Notes', edit: 'Edit vetting items', interactions: 'Interactions',
  clear: 'Clear', beside: 'One-click note'
};
/**
 * Versions of the screen, so that vets before and after a change can be compared. Add one, and never change an old one,
 * when the layout, the order, a label or a default of the vetting form or its buttons changes.
 */
const UI_CHANGES = {
  1: 'Counting by type starts. Copy is the widest button',
  2: 'Main types and More in one bar, the name as a title, and answers that come along to another type',
  3: 'The line is offered from View 360, PIN Reset comes first, and Quick notes are closer to their button'
};
const UI_VERSION = String(Math.max(...Object.keys(UI_CHANGES).map(Number)));

/** Names for what is counted. Only ids from the default settings are ever saved, as the user's own may say anything. */
function statNames(): StatNames {
  const { types: all, quickNotes, quickSmsTemplates: sms } = defaultConfig;
  const base = (name: string) => name.split(/ \/ | \(/)[0];
  const names = pairs => Object.fromEntries(pairs);
  const guides = quickNotes.groups.flatMap(g => g.guides);
  const linked = new Set(all.flatMap(t => (t.diyActions ?? []).map(d => d.smsId)));
  const vet = names(all.map(t => [t.id, all.some(x => x !== t && base(x.name) === base(t.name)) ? t.shortName ?? t.name : base(t.name)]));
  const field = names(all.flatMap(t => {
    const items = tracedItems(t);
    return items.map(it => {
      const label = labelMain(it.label);
      const isRepeated = items.some(x => x !== it && labelMain(x.label) === label);
      return [`${t.id}.${it.id}`, `${vet[t.id]}: ${label}${isRepeated ? ` (${it.id})` : ''}`];
    });
  }));
  return {
    vet, field,
    ui: names(Object.keys(UI_CHANGES).map(n => [n, n])),
    // The plain ids are from before 2h and 72h were counted apart.
    note: names(quickNotes.notes.flatMap(n => {
      const id = noteId(quickNotes, n);
      return id === n.id ? [[id, n.name]] : [[n.id, n.name], [id, `${n.name} ${n.sla}`]];
    })),
    diy: {
      // SMS that are gone keep a name for the days they were counted on.
      ...names(sms.flatMap(s => (s.replaces ? [[s.replaces.id, `${base(s.title)} (earlier SMS)`]] : []))),
      ...names(sms.filter(s => linked.has(s.id)).map(s => [s.id, base(s.title)])), ...names(guides.map(g => [g.sms, g.title]))
    },
    result: { all: 'All vets' },
    decline: names(all.flatMap(t => declineReasons(t).map(r => [r.id, labelMain(r.label)]))),
    feature: FEATURES
  };
}

const STATS_KEY = 'vpad.stats';
/** Not `Storage`: that hides a failure, and saving after a failed read would wipe the counts. */
const hasChromeStorage = () => typeof chrome !== 'undefined' && chrome.storage?.local;
let statsBook: StatsBook | null = null;
/** SMS templates that are self-service advice. */
let diyIds = new Set<string>();

/** Counting may never get in the way of what is being counted. */
function count(counts: Count[], request = false): string {
  try {
    return statsBook?.add(counts, request) ?? '';
  } catch (err) {
    logger.captureError('stats', err, { action: 'count' });
    return '';
  }
}
const countUse = (id: keyof typeof FEATURES) => {
  // A copy is what comes before, and a shortcut key is counted before what it does.
  if (id !== 'copy' && id !== 'keys') noteNext(NEXT_BY_USE[id] ?? 'other');
  if (id === 'decline') noteLast('decline');
  count([{ group: 'feature', id, action: 'used' }]);
};
const countEvent = (id: 'autoClear' | 'declineCancel' | 'lineReminder' | 'lineAdded' | 'toUpgrade') => { count([{ group: 'event', id, action: 'happened' }]); };
const countUndo = (id: 'clear' | 'newCall' | 'send' | 'paste') => { count([{ group: 'undo', id, action: 'used' }]); };

/** The fields that are counted. The reasons in Decline are counted by themselves. */
const tracedItems = (t: VettingType): VettingField[] => [...t.required, ...(t.optional || [])].filter(it => !(it.compactChip && it.itemType === 'policy'));
/** How the forms on the screen were filled. In memory only, and only ids. */
const vetTrace = new VetTrace();
/** Tracing may never get in the way of a vetting. */
function trace(what: () => void) {
  try {
    what();
  } catch (err) {
    logger.captureError('stats', err, { action: 'trace' });
  }
}
/** Clicks on the form and its buttons, up to the first copy. The ones the notepad makes itself are not trusted, and keys have no detail. */
document.addEventListener('click', e => {
  if (!e.isTrusted || !e.detail || !(e.target instanceof Element) || !e.target.closest('#mainForm, #typeBar, #btnSwap, .footer-bar, #msgLine, #commentCard')) return;
  trace(() => vetTrace.click(activeTypeId));
}, true);
/** The agent gave an answer in the open form. */
function traceAnswer(id: string, how: How) {
  trace(() => {
    if (findItem(id)?.caller && callingNumber !== '' && callingNumber === autoNumber) vetTrace.fill(activeTypeId, id, 'from360');
    vetTrace.touch(activeTypeId, id, how);
  });
}

const NEXT_MS = 60_000;
const NEXT_BY_USE: Partial<Record<keyof typeof FEATURES, string>> = { diy: 'sms', sms: 'sms', quick: 'note', beside: 'note', clear: 'clear' };
/** The vet that was copied last, until the first thing the agent does after it. */
let lastCopied: { typeId: string; at: number } | null = null;
function noteNext(action: string) {
  if (!lastCopied) return;
  const { typeId, at } = lastCopied;
  lastCopied = null;
  count([{ group: 'next', id: typeId, action: Date.now() - at > NEXT_MS ? 'none' : action }]);
}

/** What the agent did last in a type besides answering, by type. It says why a form was cleared without copying. */
let lastDid: Record<string, string> = {};
function noteLast(what: 'sms' | 'note' | 'swapRun' | 'decline') { lastDid = { ...lastDid, [activeTypeId]: what }; }

/** Counts forms with the agent's work that are cleared and were never copied. Returns a function that takes it back, for Undo. */
function countCleared(typeIds: string[], action: 'cleared' | 'clearedNewCall'): () => void {
  const lost = types.filter(t => typeIds.includes(t.id) && !t.contacts && copiedForms[t.id] === undefined && hasWork(t, true));
  const counts: Count[] = lost.flatMap(t => [{ group: 'trace', id: t.id, action }, { group: 'before', id: t.id, action: lastDid[t.id] ?? 'other' }]);
  if (counts.length === 0) return () => {};
  const date = count(counts);
  return () => trace(() => statsBook?.replace(date, counts, []));
}
const countDiy = (id: string) => { noteLast('sms'); count([{ group: 'diy', id, action: 'sent' }], true); };

/** Vets that were counted since Clear, with how they ended. In memory only. */
let countedVets: Record<string, { typeId: string; date: string; end: Count[]; effort: string; isRecopied: boolean }> = {};
/** The self-service SMS counted for those vets. */
let countedSms = new Set<string>();

/** Counts a vet once until it is cleared. When it is copied again and ended differently, only its last end counts. */
function countVet(t: VettingType, code: string, isChanged: boolean) {
  try {
    if (!statsBook) return;
    const end: Count[] = [];
    if (!t.contacts) {
      const { kind } = noteResult(t, noteInput(t));
      end.push({ group: 'end', id: t.id, action: kind || 'unfinished' });
      if (kind) end.push({ group: 'result', id: 'all', action: kind });
      const reason = declinedBy(t, curStatus());
      if (reason) end.push({ group: 'decline', id: reason.id, action: 'declined' });
    }
    const key = JSON.stringify([t.id, code]);
    const before = countedVets[key];
    if (before) {
      if (JSON.stringify(before.end) !== JSON.stringify(end)) statsBook.replace(before.date, before.end, end);
      before.end = end;
      if (isChanged && !t.contacts && !before.isRecopied) {
        before.isRecopied = true;
        statsBook.replace(before.date, [], [{ group: 'trace', id: t.id, action: 'recopied' }, { group: 'effort', id: before.effort, action: 'recopied' }]);
      }
    } else {
      const { counts, effort } = t.contacts ? { counts: [], effort: '' } : vetTrace.finish(t.id, copiedFields(t));
      if (!t.contacts) counts.push({ group: 'ui', id: UI_VERSION, action: 'vets' }, ...lineCounts(t));
      const date = count([{ group: 'vet', id: t.id, action: 'copied' }, ...end, ...counts], true);
      countedVets[key] = { typeId: t.id, date, end, effort, isRecopied: false };
      if (!t.contacts) {
        noteNext('other');
        lastCopied = { typeId: t.id, at: Date.now() };
      }
    }
  } catch (err) {
    logger.captureError('stats', err, { action: 'countVet' });
  }
}

/** Whether the line was left out, and whether it is the one that is open in View 360. */
function lineCounts(t: VettingType): Count[] {
  const line = lineField(t);
  if (!line) return [];
  const value = String(formValues[t.id]?.[line.id] ?? '').trim();
  const shown = view360 && !oldForms.has(t.id) ? view360.msisdn : '';
  const action = value ? (shown ? (sameNumber(value, shown) ? 'same360' : 'other360') : '') : shown ? 'blank360' : 'blank';
  return action ? [{ group: 'field', id: `${t.id}.${line.id}`, action }] : [];
}

/** Which fields have an answer, and which failed. */
function copiedFields(t: VettingType) {
  const values = formValues[t.id] ?? {};
  const items = tracedItems(t);
  const isFilled = (it: VettingField) => {
    const value = String(values[it.id] ?? '').trim();
    return value !== '' && value !== it.defaultValue?.trim();
  };
  const caller = callerField(t);
  if (caller && !oldForms.has(t.id) && isFilled(caller) && callingNumber === autoNumber) vetTrace.fill(t.id, caller.id, 'from360');
  const failed = items.filter(it => itemStatus[t.id]?.[it.id] === 'failed').map(it => it.id);
  return {
    shown: items.map(it => it.id),
    filled: new Set(items.filter(isFilled).map(it => it.id)),
    failed: new Set(failed),
    failedBy360: new Set(failed.filter(id => !manualStatus[t.id]?.[id]))
  };
}

const statsView = document.getElementById('statsView');
function closeStats() { statsView.hidden = true; }
function initStats() {
  const names = statNames();
  diyIds = new Set(Object.keys(names.diy));
  statsBook = new StatsBook(names, {
    load: async () => hasChromeStorage() ? (await chrome.storage.local.get(STATS_KEY))[STATS_KEY] : JSON.parse(localStorage.getItem(STATS_KEY) ?? 'null'),
    save: async stats => hasChromeStorage() ? chrome.storage.local.set({ [STATS_KEY]: stats }) : localStorage.setItem(STATS_KEY, JSON.stringify(stats)),
    onError: err => logger.captureError('stats', err, { action: 'save' })
  });
  const view = new StatsView(document.getElementById('statsBody'), {
    names, book: statsBook,
    saveFile: (text, filename) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
    onCleared: () => { countedVets = {}; countedSms = new Set(); lastCopied = null; }
  });
  document.getElementById('menuItemStats').onclick = () => {
    closeMenu();
    statsView.hidden = false;
    void view.open();
  };
  document.getElementById('btnBackStats').onclick = closeStats;
  // Deletes old days even when nothing is counted.
  void statsBook.read().then(stats => { typeUses = usesOf(stats); }).catch(err => logger.captureError('stats', err, { action: 'read' }));
}

function usesOf(stats: Stats): Record<string, number> {
  const uses: Record<string, number> = {};
  for (const { counts } of Object.values(stats)) {
    for (const t of types) uses[t.id] = (uses[t.id] ?? 0) + (counts[`vet/${t.id}/copied`] ?? 0);
  }
  return uses;
}

function formSignature(t: VettingType): string {
  const kept = (o = {}) => Object.entries(o).filter(([, v]) => v).sort(([a], [b]) => a < b ? -1 : 1);
  return JSON.stringify([kept(formValues[t.id]), kept(itemStatus[t.id]), activeDiyState[t.id] ?? [], activeOutcomeState[t.id] ?? '']);
}
/** `isPrompted`: copied again by Mark Done, which is not a mistake in the first copy. */
const markCopied = (t: VettingType, code = '', isPrompted = false) => {
  const form = formSignature(t);
  const isChanged = copiedForms[t.id] !== undefined && copiedForms[t.id] !== form;
  copiedForms[t.id] = form;
  countVet(t, code, isChanged && !isPrompted);
  updateCallerLine();
};

/** Full ID numbers in the form that belong to the customer in View 360, not to someone else. */
function idsInForm(): string[] {
  return types.filter(t => !oldForms.has(t.id)).flatMap(t => [...t.required, ...(t.optional || [])].flatMap(it => {
    const value = String(formValues[t.id]?.[it.id] ?? '').trim();
    return it.v360 === 'idNumber' && !it.v360PasteOnly && lengthState(it, value) === 'ok' ? [value] : [];
  }));
}

/** Whether an ID number in View 360 belongs to someone other than the customer in the form. */
function isOtherCustomer(idNumber: string): boolean {
  const linked = view360?.refs.idNumber?.values[0];
  const ids = linked ? [linked] : idsInForm();
  return idNumber !== '' && ids.length > 0 && !ids.some(id => sameIdNumber(id, idNumber));
}

/** The calling number, but only when the form is surely about this customer and no other call has started since. */
function numberForCustomer(idNumber: string): string {
  const linked = view360?.refs.idNumber?.values[0];
  const ids = linked ? [linked] : idsInForm();
  const same = idNumber !== '' && ids.length > 0 && ids.every(id => sameIdNumber(id, idNumber));
  return same && formCall === calls.id ? callerNumber(callingNumber) : '';
}

const isNewCall = () => oldForms.size > 0;

/** What View 360 filled in is not the agent's work, so on its own it is nothing to copy. */
const needsCopy = (t: VettingType) => hasWork(t, true) && copiedForms[t.id] !== formSignature(t);

/** Says that someone else is calling while the last customer is still in the form. Changes nothing by itself. */
function updateCallerLine() {
  checkSendUndo();
  // The agent emptied it by hand, so it is free for the caller on the line.
  const emptied = types.filter(t => oldForms.has(t.id) && !hasWork(t));
  if (emptied.length > 0) {
    for (const t of emptied) {
      oldForms.delete(t.id);
      delete carried[t.id];
      vetTrace.drop(t.id);
    }
    setCallingNumber(callingNumber);
  }
  if (!isOccupied()) formCall = calls.id;
  const ids = idsInForm().join();
  if (ids !== typedIds) {
    typedIds = ids;
    typedWhileShown = shownId;
  }
  // A customer who gives a wrong ID number is not a new customer: View 360 has to move on as well.
  const movedOn = !!view360 || shownId !== typedWhileShown;
  const who = isNewCall() ? 'New caller'
    : !calls.number && isOccupied() && movedOn && isOtherCustomer(shownId) ? 'New customer' : '';
  if (!who) {
    messages.clear('caller');
    return;
  }
  const left = types.filter(t => (!isNewCall() || oldForms.has(t.id)) && needsCopy(t));
  // Short, so that it stays on one row next to its buttons. A long name gives way to its short one.
  const namesOf = (some: VettingType[]) => {
    const names = some.map(t => t.name.length > 16 && t.shortName ? t.shortName : t.name);
    return names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(' and ');
  };
  const copiedBefore = (t: VettingType) => copiedForms[t.id] !== undefined;
  const missing = namesOf(left.filter(t => !copiedBefore(t)));
  const changed = namesOf(left.filter(copiedBefore));
  messages.show({
    key: 'caller', reason: `${who} ${isNewCall() ? calls.id : shownId}`, ms: 0, behind: true, tone: 'warn', 
    text: [missing && `Last ${missing} not copied`, changed && `${missing ? 'recopy' : 'Recopy last'} ${changed}`].filter(Boolean).join(', ') || who,
    actions: [{ label: 'Clear', run: clearEarlierCaller }]
  });
}

function onCaller(tab: number, number: string, call: string) {
  const typedByHand = !calls.number && callingNumber !== autoNumber && callerNumber(callingNumber) === number;
  const before = calls.id;
  const wasGone = !calls.number;
  if (calls.report(tab, number, call)) {
    const isDone = !types.some(needsCopy) && types.some(t => hasWork(t) && copiedForms[t.id] !== undefined);
    if (typedByHand && formCall === before) {
      // The agent typed this number before it was reported, so it is the same call.
      formCall = calls.id;
    } else if (isDone) {
      stopAutoClear();
      disarmPaste();
      noteNext('none');
      sayCleared(resetCall());
    } else {
      disarmPaste();
      noteNext('none');
      startNewCaller();
      syncAllGuides();
      syncForm();
      glowCaller();
    }
  } else if (wasGone && calls.number && !callingNumber && !isOccupied()) {
    // The same call is back, and the form was cleared in between.
    fillCaller();
    syncForm();
  }
  updateMiddleActionButton();
  updateCallerLine();
}

/** Asks open View 360 pages what is on screen, and notices when they are gone. */
async function watchView360() {
  if (!chrome.tabs?.query) return;
  const hello = (tab: number): Promise<unknown> => chrome.tabs.sendMessage(tab, { type: V360_HELLO });
  const gone = (tab: number) => {
    calls.tabClosed(tab);
    swapRun.closed(tab);
    updateCallerLine();
  };
  chrome.tabs.onRemoved?.addListener(gone);
  chrome.tabs.onUpdated?.addListener((tab, change) => {
    if (change.status !== 'complete' || !calls.isWatching(tab)) return;
    // The tab may have left View 360. After a reload, the page needs a moment before it can answer.
    setTimeout(() => { hello(tab).catch(() => gone(tab)); }, 2000);
  });
  // Other tabs have nothing of ours listening, so asking them fails and does no harm.
  for (const { id } of await chrome.tabs.query({})) {
    if (id !== undefined) hello(id).catch(() => {});
  }
}

function paintStatus(id) {
  const row = mainForm.querySelector(`.item-row[data-id="${id}"]`);
  if (!row) return;
  const status = curStatus()[id];
  for (const el of [row.querySelector('.material-field'), row.querySelector('.mat-underline-track')]) {
    if (!el) continue;
    el.classList.remove('status-passed', 'status-failed');
    if (status) el.classList.add(`status-${status}`);
  }
  row.querySelector('[data-status-btn="failed"]')?.classList.toggle('active', status === 'failed');
  updateRowGuide(id);
}

/**
 * Fails an answer that does not match View 360, and clears that fail once it matches. A match needs no mark,
 * because a filled field already counts as passed.
 * `final`: a mismatch may fail it now. `changed`: the agent just edited it, so an earlier fail no longer applies.
 */
function applyAutoStatus(id, final, changed) {
  const it = findItem(id);
  const ref = refFor(it);
  if (!it || !ref) return;
  // Editing an answer that View 360 can fully check starts over from any manual mark.
  if (changed && ref.complete && ref.values.length > 0) delete manualStatus[activeTypeId]?.[id];
  if (manualStatus[activeTypeId]?.[id]) return;
  const typed = String(curValues()[id] ?? '');
  let decided = verdict(it.v360, typed, ref, final);
  if (decided === 'passed' && it.group) {
    const t = curType();
    const repeated = [...t.required, ...t.optional].some(x => x.group === it.group && x.id !== id && sameNumber(typed, String(curValues()[x.id] ?? '')));
    if (repeated) {
      decided = final ? 'failed' : null;
      if (final && curStatus()[id] !== 'failed') showBanner('Same number given twice', null, null, 3000, 'warn');
    }
  }
  if (!decided && !changed) return;
  const result = decided === 'failed' ? 'failed' : null;
  const current = curStatus()[id] ?? null;
  if (current === result) return;
  curStatus()[id] = result;
  paintStatus(id);
  updateTiedGroupBrackets();
  updateSecondaryCounter();
  renderCallbackPanelOnly();
  syncForm();
}

/** The line a vetting is about, offered from View 360 while it is empty. Kept in the config, and always the current one. */
const LINE_OFFERS: Partial<Record<string, LineOffer>> = defaultConfig.lineOffers;
const lineField = (t: VettingType | undefined): VettingField | undefined => t?.required.find(it => LINE_OFFERS[it.id]);
/** The number that is open in View 360, or '' when it cannot be the line. It is only ever put in by the agent. */
function lineToOffer(it: VettingField): string {
  if (!view360?.msisdn || oldForms.has(activeTypeId) || isOwnLine(it)) return '';
  return `0${view360.msisdn}`;
}
/** The line in the form, or else the one that is open in View 360, is the number the customer is calling from. This vetting is never about that. */
function isOwnLine(it: VettingField): boolean {
  if (!LINE_OFFERS[it.id]?.notCaller || oldForms.has(activeTypeId)) return false;
  const line = String(curValues()[it.id] ?? '').trim() || view360?.msisdn;
  return !!line && !!callingNumber && sameNumber(line, callingNumber);
}
/** The type to go to instead, if there still is one. */
function ownLineType(it: VettingField): LineOffer['ownLine'] {
  const own = LINE_OFFERS[it.id]?.ownLine;
  return own && isOwnLine(it) && types.some(t => t.id === own.type) ? own : undefined;
}
/** Use, or SIM Upgrade when it is the calling number. */
function takeLineOffer(input) {
  const own = ownLineType(findItem(input.dataset.id));
  if (!own) return fillSaid(input);
  countEvent('toUpgrade');
  pickType(own.type);
}

/** The type whose passed note was copied without its line, and the number its reminder offers. */
let blankLineIn = '';
let blankLineOffer = '';
/** Which copy it is about, so that a reminder that was closed stays closed until the next one. */
let blankLineCopy = 0;
/** Asks for the line after such a copy, with the one in View 360 one click away. */
function remindOfLine(t: VettingType): boolean {
  const line = lineField(t);
  const isBlank = !!line && !String(curValues()[line.id] ?? '').trim() && noteResult(t, noteInput(t)).kind === 'passed';
  if (!isBlank) {
    blankLineIn = '';
    messages.clear('blankLine');
    paintLine();
    return false;
  }
  blankLineIn = t.id;
  blankLineCopy++;
  countEvent('lineReminder');
  showLineReminder(line);
  paintLine();
  return true;
}

/** Says how many required boxes are blank in a copied note. A note that ends the vetting early, or only gives advice, is meant to have some. */
function remindOfBlanks(t: VettingType) {
  const st = curStatus();
  if (activeDiyState[t.id]?.length || declinedBy(t, st) || noteResult(t, noteInput(t)).kind === 'failed') return;
  const blanks = t.required.filter(it => (it.itemType ?? 'input') === 'input' && !it.notRequired && !st[it.id] && !valueIn(it.id));
  if (blanks.length === 0) return;
  messages.show({
    title: blanks.length === 1 ? `${labelMain(blanks[0].label)} is blank` : `${blanks.length} boxes are blank`, text: '',
    look: 'you', tone: 'warn', ms: 6000, actions: [{ label: 'Go there', run: () => document.getElementById(`inp_${blanks[0].id}`)?.focus() }]
  });
}

function showLineReminder(line: VettingField) {
  const offer = blankLineOffer = answerHint(line);
  if (messages.isShowing('blankLine')) messages.clear('blankLine');
  messages.show({
    key: 'blankLine', title: 'Line is blank', text: '', look: 'you', tone: 'warn', ms: 0, reason: String(blankLineCopy),
    actions: offer ? [{ label: `Use ${offer}`, run: () => {
      if (!fillSaid(document.getElementById(`inp_${line.id}`))) return;
      countEvent('lineAdded');
      void doCopy(false, true);
    } }] : []
  });
}

/** Follows the calling number and what was copied: what is offered, and whether the line is missing in a copied note. */
function paintLine() {
  const line = lineField(curType());
  const row = line && mainForm.querySelector(`.item-row[data-id="${line.id}"]`);
  if (blankLineIn && (blankLineIn !== activeTypeId || !row || row.querySelector('.mat-input').value.trim() !== '' || copiedForms[blankLineIn] === undefined)) {
    blankLineIn = '';
    messages.clear('blankLine');
  }
  if (!row) return;
  updateRowGuide(line.id);
  row.querySelector('.material-field').classList.toggle('is-missing', blankLineIn === activeTypeId);
  // The button never says one number and puts in another.
  if (blankLineIn && answerHint(line) !== blankLineOffer) showLineReminder(line);
}

/** The grey View 360 value of an empty secondary question. A tied pair never offers the same number twice. */
function answerHint(it): string {
  if (LINE_OFFERS[it.id]) return String(curValues()[it.id] ?? '').trim() ? '' : lineToOffer(it);
  const ref = isPrimaryItem(it) ? null : refFor(it);
  const answerOf = x => String(curValues()[x.id] ?? '').trim();
  if (ref?.available !== true || answerOf(it)) return '';
  if (!it.group) return hintText(it.v360, ref);
  const pair = pairOf(it);
  const values = ref.values.filter(n => !pair.some(x => sameNumber(n, answerOf(x))));
  return hintText(it.v360, { ...ref, values }, pair.filter(x => !answerOf(x)).indexOf(it));
}

/** All fields tied together with this one, itself included. */
function pairOf(it): VettingField[] {
  const t = curType();
  return it?.group ? [...t.required, ...t.optional].filter(x => x.group === it.group) : [];
}

/** The customer said what View 360 shows: puts it in an empty secondary box. Returns whether it did. */
function fillSaid(input): boolean {
  const it = findItem(input.dataset.id);
  const hint = it && !input.value && curStatus()[it.id] !== 'failed' ? answerHint(it) : '';
  if (!hint) return false;
  stopAutoClear();
  disarmPaste();
  traceAnswer(it.id, LINE_OFFERS[it.id] ? 'used360' : 'said');
  setFieldValue(input, it.id, hint);
  glowFields([it.id]);
  return true;
}

/** The next empty question that can be asked, after this one. */
function nextToAsk(input): HTMLInputElement | undefined {
  const inputs = [...mainForm.querySelectorAll('.mat-input')];
  return inputs.slice(inputs.indexOf(input) + 1).find(x => {
    const it = findItem(x.dataset.id);
    return !x.value && !isPrimaryItem(it) && refFor(it)?.available === true && curStatus()[it.id] !== 'failed';
  });
}

/** Marks whether View 360 lets the agent ask this, with its value as a hint. A hint is never an answer. */
function updateView360Mark(it, row) {
  const mark = row.querySelector('.v360-mark');
  const box = row.querySelector('.material-field');
  const input = row.querySelector('.mat-input');
  if (!mark || !box || !input) return;
  if (it.caller) {
    const isOld = oldForms.has(activeTypeId) && input.value !== '';
    mark.textContent = isOld ? 'Previous caller' : '';
    mark.title = isOld ? 'This form belongs to the caller before. Clear it, or open an empty type, for the number of the caller on the line.' : '';
    mark.className = 'v360-mark unsure';
    box.classList.toggle('old-number', isOld);
    return;
  }
  const ref = isPrimaryItem(it) ? null : refFor(it);
  const typed = String(curValues()[it.id] ?? '').trim();
  const blocked = ref?.available === false;
  let text = '', title = '', hint = '', kind = '';
  if (blocked) {
    text = unavailableReason(it.v360, ref);
    title = 'View 360 shows this cannot be used for the customer. An answer here does not count.';
  } else if (LINE_OFFERS[it.id]) {
    hint = answerHint(it);
    if (!typed && isOwnLine(it)) text = 'Caller’s line';
  } else if (!typed && ref?.available) {
    hint = answerHint(it);
    if (!hint) {
      text = 'Can ask';
      title = 'View 360 has this for the customer';
    }
  } else if (typed && refFor(it)?.values.length && !row.contains(document.activeElement)
    && curStatus()[it.id] !== 'failed' && !manualStatus[activeTypeId]?.[it.id] && !verdict(it.v360, typed, refFor(it), true)) {
    text = unsureText(it.v360, typed, refFor(it));
    title = text === 'Search 360' ? 'Not on the pages opened so far in View 360. Search for the number there, or open the next page.'
      : text === 'Called once' ? 'View 360 shows this number with a count of 1. It has to be at least 2.'
        : 'Not confirmed by what is on screen in View 360. Check it yourself.';
    kind = 'unsure';
  }
  // An empty field has room for the words where the answer goes. Next to the label they would cover it.
  mark.textContent = typed ? text : '';
  mark.title = title;
  mark.className = `v360-mark ${kind}`;
  input.placeholder = hint || (typed ? '' : text);
  input.title = typed ? '' : title;
  const said = row.querySelector('.said-btn');
  const own = ownLineType(it);
  said.textContent = own ? own.label : hint && curStatus()[it.id] !== 'failed' ? (LINE_OFFERS[it.id] ? 'Use' : saidText(hint)) : '';
  if (own) said.dataset.tip = own.tip;
  else delete said.dataset.tip;
  box.classList.toggle('in-words', !!LINE_OFFERS[it.id] && !hint);
  box.classList.toggle('cannot-ask', blocked);
}

function recheckAnswers() {
  const t = curType();
  if (!t) return;
  for (const it of [...t.required, ...t.optional]) {
    if (!it.v360) continue;
    const typing = document.activeElement?.id === `inp_${it.id}`;
    applyAutoStatus(it.id, !typing, false);
    updateRowGuide(it.id);
  }
  updateSecondaryCounter();
  renderCallbackPanelOnly();
  syncForm();
}

/** `small`: the fields that had no room for an answer yet, which grow as they fill. */
function glowFields(ids: string[], small = new Set<string | undefined>()) {
  ids.forEach((id, i) => {
    const box = mainForm.querySelector<HTMLElement>(`.item-row[data-id="${id}"] .material-field`);
    if (!box) return;
    box.style.setProperty('--glow-delay', `${i * 90}ms`);
    box.classList.add('just-filled');
    box.classList.toggle('growing', small.has(id));
    setTimeout(() => box.classList.remove('just-filled', 'growing'), 1200 + i * 90);
  });
}

/** Takes back the last Send from View 360. It is offered there, in the tab that sent, for as long as nothing else changed. */
let sendUndo: { tab: number; restore: () => void; work: string } | null = null;
/** What the agent has done so far, and the call it is for. */
const workNow = () => JSON.stringify([types.map(formSignature), callAttempt, copiedForms, calls.id]);

function checkSendUndo() {
  if (!sendUndo || sendUndo.work === workNow()) return;
  const { tab } = sendUndo;
  sendUndo = null;
  chrome.tabs?.sendMessage(tab, { type: V360_UNDO_OVER }).catch(() => {});
}

/** For what View 360 changes in the form by itself, which is not the agent's work. */
function keepingSendUndo(change: () => void) {
  const undo = sendUndo;
  sendUndo = null;
  change();
  if (undo) sendUndo = { ...undo, work: workNow() };
}

function undoSend(tab: number): boolean {
  checkSendUndo();
  if (sendUndo?.tab !== tab) return false;
  const { restore } = sendUndo;
  sendUndo = null;
  stopAutoClear();
  disarmPaste();
  countUndo('send');
  restore();
  return true;
}

/** The agent pressed Send in View 360: its details win, and a new customer starts with an empty form. */
function receiveCustomer(snapshot: V360Snapshot, tab: number) {
  checkSendUndo();
  // Sending the same customer twice in a row is one Send, so Undo still goes back to before the first.
  let restore = sendUndo && view360?.msisdn === snapshot.msisdn ? sendUndo.restore : rememberCall();
  sendUndo = null;
  stopAutoClear();
  disarmPaste();
  const idNumber = snapshot.refs.idNumber?.values[0] ?? '';
  const isNew = isNewCall() || isOtherCustomer(idNumber);
  // An Undo from before would bring the last customer back over this one.
  messages.endPassing();
  if (isNew) {
    const uncount = countCleared(types.map(t => t.id), 'clearedNewCall');
    const putBack = restore;
    restore = () => { uncount(); putBack(); };
    resetCall();
  }
  view360 = snapshot;
  shownId = idNumber;
  filledTypes = new Set();
  const filled = types.filter(t => t === curType() || hasWork(t)).map(t => ({ t, ids: fillType(t, true) }));
  const small = new Set([...mainForm.querySelectorAll<HTMLElement>('.item-row:has(.material-field:not(.expanded))')].map(row => row.dataset.id));
  renderForm();
  recheckAnswers();
  // The filling itself says that it worked, so there is no message.
  glowFields(filled.find(f => f.t === curType())?.ids ?? [], small);
  sendUndo = { tab, restore, work: workNow() };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !isView360Url(sender.url)) return;
    if (isPageReport(message)) {
      if (message.type === V360_CALLER) onCaller(sender.tab?.id ?? -1, callerNumber(message.number), callHash(message.call));
      else {
        shownId = message.idNumber;
        updateCallerLine();
      }
      sendResponse({ ok: true });
      return;
    }
    if (isSwapPage(message)) {
      if (sender.tab?.id !== undefined) swapRun.report(sender.tab.id, message.page);
      sendResponse({ ok: true });
      return;
    }
    if (isMessageOf(message, V360_SWAP_HOME)) {
      count([{ group: 'swapRun', id: 'home360', action: 'result' }]);
      sendResponse({ ok: true });
      return;
    }
    if (isNumberQuestion(message)) {
      sendResponse({ number: numberForCustomer(message.idNumber) });
      return;
    }
    if (isMessageOf(message, V360_UNDO)) {
      sendResponse({ ok: undoSend(sender.tab?.id ?? -1) });
      return;
    }
    if (!isV360Message(message)) return;
    const { type, snapshot } = message;
    if (type !== V360_LINK) {
      const sameCustomer = view360?.msisdn === snapshot.msisdn;
      if (sameCustomer) {
        view360 = snapshot;
        keepingSendUndo(recheckAnswers);
      }
      sendResponse({ ok: sameCustomer });
      return;
    }
    receiveCustomer(snapshot, sender.tab?.id ?? -1);
    countUse('link');
    sendResponse({ ok: true });
  });
}

function renderItemList(items, kind, st) {
  let html = '';
  let i = 0;
  while (i < items.length) {
    const it = items[i];
    if (it.group) {
      const grpId = it.group;
      const grpItems = [];
      let j = i;
      while (j < items.length && items[j].group === grpId) {
        grpItems.push(items[j]);
        j++;
      }
      const grpStatus = getGroupStatus(grpItems, st);
      const statusClass = grpStatus ? ` status-${grpStatus}` : '';
      html += `<div class="tied-group-wrap${statusClass}" data-group="${escapeHtml(grpId)}">`;
      html += `<div class="tied-bracket" title="Tied group: counts as 1 secondary point"></div>`;
      html += `<div class="tied-items-col">`;
      grpItems.forEach((gIt, gIdx) => {
        html += createRowHtml(gIt, kind, i + gIdx);
      });
      html += `</div>`;
      html += `</div>`;
      i = j;
    } else {
      html += createRowHtml(it, kind, i);
      i++;
    }
  }
  return html;
}

function renderCallbackPanelHtml(t, st) {
  const cb = getCallbackInfo(t, st);
  if (!cb.show) return '';

  if (cb.primary) {
    return `<div class="saka-callback-panel primary-failed" title="Personal details failed. Stop vetting. Advise customer to visit Retail Centre / Care Desk with original ID. Do not probe further account details."><span class="saka-callback-body"><b class="saka-hl">Personal failed.</b> Stop. Refer to <strong>Retail/Care Desk</strong> with ID.</span></div>`;
  }

  const isAttempt2 = attemptIn(t.id) === 2;
  const bodyText = isAttempt2
    ? `<b class="saka-hl">Failed again.</b> No callback. Refer to <strong>Retail/Care Desk</strong> with ID.`
    : `Confirm <strong>account details</strong>, then call back.`;

  return `<div class="saka-callback-panel"><button type="button" class="saka-attempt-pill ${isAttempt2 ? 'active' : ''}" id="btnToggleAttempt" title="Toggle 1st vs 2nd failure">${isAttempt2 ? '2nd' : '1st'}</button><span class="saka-callback-body">${bodyText}</span></div>`;
}

function renderCallbackPanelOnly() {
  const t = curType();
  if (!t) return;
  const existing = mainForm.querySelector('.saka-callback-panel');
  const newHtml = renderCallbackPanelHtml(t, curStatus());
  if (existing) {
    if (newHtml) {
      existing.outerHTML = newHtml;
    } else {
      existing.remove();
    }
  } else if (newHtml) {
    mainForm.insertAdjacentHTML('beforeend', newHtml);
  }
  const btnAttempt = document.getElementById('btnToggleAttempt');
  if (btnAttempt) {
    btnAttempt.onclick = () => {
      setAttempt(attemptIn(activeTypeId) === 1 ? 2 : 1);
      renderCallbackPanelOnly();
      syncForm();
    };
  }
}

/* ==========================================================================
   Call-Wide Floating Key-Value Notepad (Call Companion)
   ========================================================================== */
const callPadPopover = document.getElementById('callPadPopover');
const callPadOverlay = document.getElementById('callPadOverlay');
let smartCallPadInstance = null;
const quickBook = document.getElementById('quickBook');

async function initCallPad() {
  const storedData = await Storage.getMultiple([
    'vpad.callpad_lines',
    'vpad.callpad_text',
    'vpad.callpad_freetext',
    'vpad.callpad_keys'
  ]);
  const migration = migrateCallpadStorage(storedData);
  const { pads, open } = readPads(await Storage.get('vpad.callpads', null), migration.lines);
  const old = Object.keys(storedData);
  if (old.length > 0) {
    await Storage.set('vpad.callpads', { pads, open });
    for (const key of old) await Storage.remove(key);
  }

  const savedWrap = await Storage.get('vpad.callpad_wrap', true) !== false;

  if (callPadPopover) {
    smartCallPadInstance = new SmartCallPad({
      container: callPadPopover,
      initialPads: pads,
      initialOpen: open,
      initialWrap: savedWrap,
      onSave: (all, at) => {
        Storage.set('vpad.callpads', { pads: all, open: at });
      },
      onClose: closeCallPad,
      onSaveWrap: (wrap) => {
        Storage.set('vpad.callpad_wrap', wrap);
      },
      onCopy: async (text) => {
        return writeToClipboard(text);
      }
    });
  }

  if (callPadOverlay) callPadOverlay.onclick = closeCallPad;
}

function openCallPad() {
  countUse('callpad');
  if (callPadPopover) {
    callPadPopover.classList.add('open');
    callPadPopover.style.display = 'flex';
  }
  if (callPadOverlay) callPadOverlay.style.display = 'block';
  if (smartCallPadInstance) {
    smartCallPadInstance.focusEnd();
  }
}

function closeCallPad() {
  if (callPadPopover) {
    callPadPopover.classList.remove('open');
    callPadPopover.style.display = 'none';
  }
  if (callPadOverlay) callPadOverlay.style.display = 'none';
}

function toggleCallPad() {
  if (callPadPopover && (callPadPopover.classList.contains('open') || callPadPopover.style.display !== 'none')) {
    closeCallPad();
  } else {
    openCallPad();
  }
}

async function initQuickNotes() {
  const main = document.getElementById('quickMain');
  const quickNotes = new QuickNotes(document.getElementById('quickNotes'), document.getElementById('quickNotesOverlay'), defaultConfig.quickNotes, {
    sms: (id, values) => {
      const template = quickSmsTemplates.find(s => s.id === id) ?? DEFAULT_QUICK_SMS.find(s => s.id === id);
      return resolveTemplateText(template?.text, values);
    },
    copy: writeToClipboard,
    shrinkTo: () => main.getBoundingClientRect(),
    count: (group, id, action) => {
      noteLast(group === 'diy' && action === 'sent' ? 'sms' : 'note');
      count([{ group, id, action }], true);
    },
    onBeside: () => countUse('beside'),
    saveChoices: choices => Storage.set('vpad.quick_notes', choices),
    onNoteCopied: note => messages.show(copiedMessage(note)),
    onOpen: isOpen => messages.hold(isOpen || !commentCard.hidden),
    onCopyFailed: () => showBanner('Could not copy. Try again', null, null, 3000, 'error')
  });
  quickNotes.setChoices(await Storage.get('vpad.quick_notes', null));
  quickNotes.showBeside(document.getElementById('quickNow'));

  const button = new QuickButton({
    dock: document.getElementById('quickDock'),
    main,
    area: document.getElementById('app'),
    topBar: document.querySelector('.top-nav'),
    bottomBars: [document.querySelector('.footer-bar'), document.getElementById('noteBar'), document.getElementById('ctSms')],
    onMoved: place => {
      void Storage.set('vpad.quick_button', place);
      setTimeout(() => messages.fit(), 200);
    }
  });
  button.setPlace(readPlace(await Storage.get('vpad.quick_button', null)));
  messages.fit();
  // The button moves up with the Paybill SMS, and the message makes room for it once it is there.
  new ResizeObserver(() => setTimeout(() => messages.fit(), 200)).observe(document.getElementById('ctSms'));
  main.onclick = () => {
    countUse('quick');
    quickNotes.open();
  };
  document.getElementById('quickPad').onclick = toggleCallPad;
  quickBook.onclick = toggleNotesView;
}

function switchToType(targetId) {
  activeTypeId = targetId;
  refreshTypeBar();
  Storage.set('vpad.active', targetId);
  renderForm();
  const emptyInp = mainForm.querySelector('.mat-input:not([value]), .mat-input[value=""]');
  if (emptyInp) emptyInp.focus();
}

/** Takes the answers of this customer along to the type that is opened next. Returns the fields it filled. */
function carryAnswers(toId: string): string[] {
  const { about, answers } = defaultConfig.typeMenu.same;
  const idsOf = (t: VettingType) => new Set([...t.required, ...(t.optional || [])].map(it => it.id));
  const left = curType();
  if (left && [...about, ...answers].some(list => list.some(id => idsOf(left).has(id)))) carryFrom = left.id;
  const from = types.find(t => t.id === carryFrom);
  const to = types.find(t => t.id === toId);
  if (left && to?.contacts && left !== to) {
    carryCodes(left, to);
    return [];
  }
  // A copied note is finished, and an earlier caller's form is about someone else.
  if (!from || !to || from === to || oldForms.has(from.id) || oldForms.has(to.id) || copiedForms[to.id] !== undefined) return [];
  const answersOf = (t: VettingType): FormAnswers => ({ ids: idsOf(t), values: formValues[t.id] ?? {}, status: itemStatus[t.id] ?? {} });
  const before = (carried[to.id] ??= {});
  const list = carryOver(answersOf(from), answersOf(to), { about, answers }, new Map(Object.entries(before)));
  const values = (formValues[to.id] ??= {});
  const status = (itemStatus[to.id] ??= {});
  const manual = (manualStatus[to.id] ??= {});
  const order = (fillingOrders[to.id] ??= []);
  const from360 = new Map(detailsFor(to).map(d => [d.it.id, d.value]));
  for (const { from: fromField, id, value, status: verdictThere } of list) {
    values[id] = value;
    status[id] = verdictThere;
    if (manualStatus[from.id]?.[fromField]) manual[id] = true;
    else delete manual[id];
    if (!order.includes(id)) order.push(id);
    before[id] = answerKey(value, verdictThere);
    if (value) vetTrace.fill(to.id, id, from360.get(id) === value ? 'from360' : 'carried');
  }
  return list.filter(c => c.value !== '').map(c => c.id);
}

/** The agent picked another type. */
function pickType(id: string) {
  const from = curType();
  if (from && from.id !== id) {
    noteNext('switch');
    if (!oldForms.has(from.id) && needsCopy(from)) count([{ group: 'switch', id: from.id, action: id }]);
  }
  let filled: string[] = [];
  keepingSendUndo(() => { filled = carryAnswers(id); });
  switchToType(id);
  mainForm.scrollTop = 0;
  mainForm.classList.remove('other-type');
  void mainForm.offsetWidth;
  mainForm.classList.add('other-type');
  glowFields(filled);
}

/* ==========================================================================
   Saved Contacts (types that only send an SMS)
   ========================================================================== */
const CONTACTS_KEY = 'vpad.contacts';
/** Where the boxes sit among the customer's details, so that Clear, Undo and the next caller cover them. */
const DRAFT_IDS = { codes: '_code', org: '_org', phones: '_phones', paybill: '_paybill', codeText: '_codeText', phoneText: '_phoneText', from: '_from' };
const contactsRoot = document.getElementById('contactsView');
const btnContactPaste = document.getElementById('btnContactPaste');
let shownContactsType = '';
/** The type whose contacts are in the view. Kept when another type is opened, because a save may still be running. */
let contactsOwner = '';
const partsIn = (typeId: string, id: string): string[] => String(formValues[typeId]?.[id] ?? '').split(' ').filter(Boolean);

function contactDraft(): Draft {
  const text = (id: string) => String(formValues[contactsOwner]?.[id] ?? '');
  return {
    ...emptyDraft(), codes: partsIn(contactsOwner, DRAFT_IDS.codes), phones: partsIn(contactsOwner, DRAFT_IDS.phones), org: text(DRAFT_IDS.org),
    paybill: text(DRAFT_IDS.paybill), codeText: text(DRAFT_IDS.codeText), phoneText: text(DRAFT_IDS.phoneText), from: text(DRAFT_IDS.from)
  };
}

/** Brings the codes of a reversal along, once for each customer. */
function carryCodes(from: VettingType, to: VettingType) {
  if (oldForms.has(from.id) || oldForms.has(to.id) || copiedForms[to.id] !== undefined || carried[to.id]?.[DRAFT_IDS.codes]) return;
  const codes = [...from.required, ...(from.optional || [])].filter(it => it.kind === 'txn').flatMap(it => codesIn(String(formValues[from.id]?.[it.id] ?? '')));
  if (codes.length === 0 || partsIn(to.id, DRAFT_IDS.codes).length > 0) return;
  const value = [...new Set(codes)].join(' ');
  (formValues[to.id] ??= {})[DRAFT_IDS.codes] = value;
  (carried[to.id] ??= {})[DRAFT_IDS.codes] = answerKey(value, null);
}

const contactsView = new ContactsView(contactsRoot, {
  about: () => curType()?.contacts?.about ?? '',
  load: async () => readBook((await Storage.get(CONTACTS_KEY, {}))?.[contactsOwner]),
  save: async book => Storage.set(CONTACTS_KEY, { ...await Storage.get(CONTACTS_KEY, {}), [contactsOwner]: savedBook(book) }),
  getDraft: contactDraft,
  setDraft: (draft, isPicked) => {
    const values = (formValues[contactsOwner] ??= {});
    const along = (carried[contactsOwner] ??= {});
    for (const [part, id] of Object.entries(DRAFT_IDS)) {
      const value = draft[part];
      values[id] = Array.isArray(value) ? value.join(' ') : value;
      if (id === DRAFT_IDS.codes) continue;
      // A saved organization alone is no work that would be lost.
      if (isPicked) along[id] = answerKey(values[id], null);
      else delete along[id];
    }
    stopAutoClear();
    syncForm();
  },
  smsText: (org, phones, codes, isMany, paybill) => {
    const names = types.find(t => t.id === contactsOwner)?.contacts;
    if (!names) return '';
    const id = codes ? names.sms : names.smsNoCode ?? names.sms;
    const text = (quickSmsTemplates.find(s => s.id === id) ?? DEFAULT_QUICK_SMS.find(s => s.id === id))?.text ?? '';
    const isBeforeCode = new RegExp(`\\b(transaction|code)(?=:?\\s*\\{${escapeRegExp(names.code)}\\})`, 'gi');
    const values: Record<string, string> = { [names.name]: org, [names.phone]: phones, [names.code]: codes };
    let body = isMany ? text.replace(isBeforeCode, '$1s') : text;
    if (names.paybill) {
      if (paybill) values[names.paybill] = paybill;
      // Not wanted, so its whole bracket goes: an unresolved {PAYBILL} would otherwise be sent as it stands,
      // and the message reads exactly as it did before the token existed.
      else body = dropVar(body, names.paybill);
    }
    // Whatever is left unfilled never goes to a customer as it stands.
    return dropUnknownVars(resolveTemplateText(body, values));
  },
  copy: async (text, draft) => {
    const t = types.find(x => x.id === contactsOwner);
    const isCopied = !!t && await writeToClipboard(text);
    showCopied(isCopied);
    if (!isCopied) return false;
    markCopied(t, draft.codes.join(' ') || draft.org);
    countUse('book');
    return true;
  },
  setReady: isReady => { document.body.classList.toggle('sms-ready', isReady); },
  focusCopy: () => btnCopy.focus(),
  countPaste: () => countUse('paste'),
  say: (text, action) => showBanner(text, action?.label, action?.run, action ? 8000 : 2500)
});

btnContactPaste.onclick = () => { void contactsView.pasteFrom(); };

/** Swaps the questions for the contacts, or back. */
function renderContacts(t: VettingType | undefined): boolean {
  const on = !!t?.contacts;
  document.body.classList.toggle('contacts-mode', on);
  contactsRoot.hidden = !on;
  btnContactPaste.hidden = !on;
  if (on) {
    contactsOwner = t.id;
    mainForm.innerHTML = '';
    const arrived = shownContactsType !== t.id;
    void contactsView.render(arrived);
    syncForm();
  }
  shownContactsType = on ? t.id : '';
  return on;
}

function renderForm() {
  // A pick may redraw the form, and still shows its tile.
  if (declineState !== 'ticking') removeDecline();
  closeInfoPopover();
  const t = curType();
  if (renderContacts(t)) return;
  if (!t) {
    mainForm.innerHTML = '<div style="padding:24px 16px;text-align:center;color:var(--text-muted);font-size:11px;">No vetting type selected</div>';
    syncForm();
    return;
  }
  disarmPaste();
  const callerId = callerField(t)?.id;
  if (callerId && curValues()[callerId] === undefined) curValues()[callerId] = callingNumber;
  fillFromView360();
  const st = curStatus();

  let html = '';

  html += renderItemList(t.required, 'mandatory', st);

  if (t.optional.length > 0) {
    const minSec = t.minSecondary || 0;
    const dividerTitle = 'Secondary';
    const pillHtml = minSec > 0 ? `<span class="sec-counter-pill" id="secCounterPill">0/${minSec}</span>` : '';
    html += `
      <div class="subtle-divider">
        <span class="subtle-divider-title">${dividerTitle}</span>
        ${pillHtml}
      </div>
    `;
    html += renderItemList(t.optional, 'optional', st);
  }

  html += renderCallbackPanelHtml(t, st);

  mainForm.innerHTML = html;
  bindFormEvents();
  syncAllGuides();
  updateTiedGroupBrackets();
  updateSecondaryCounter();
  setupInfoPopovers();
  renderOutcomeChips(t);
  renderDiyChips(t);
  syncForm();
}

function renderOutcomeChips(t: VettingType | undefined) {
  const outcomeRow = document.getElementById('outcomeChipsRow');
  if (!outcomeRow) return;
  if (!t || !Array.isArray(t.outcomes) || t.outcomes.length < 2) {
    outcomeRow.style.display = 'none';
    outcomeRow.innerHTML = '';
    return;
  }

  outcomeRow.style.display = 'flex';
  const defaultOutcome = t.outcomes.find(o => o.isDefault) || t.outcomes[0];
  const activeId = activeOutcomeState[t.id] || defaultOutcome?.id;

  let chipsHtml = `<span class="outcome-chips-label">Outcome:</span>`;
  chipsHtml += t.outcomes.map(out => {
    const isActive = activeId === out.id;
    return `
      <button type="button" class="outcome-chip ${isActive ? 'active' : ''}" data-outcome-id="${escapeHtml(out.id)}" title="${escapeHtml(out.line1Text)}">
        <span class="outcome-chip-icon">${isActive ? renderIcon('Check', { size: 10, strokeWidth: 2.5 }) : ''}</span>
        <span class="outcome-chip-text">${escapeHtml(out.label)}</span>
      </button>
    `;
  }).join('');

  outcomeRow.innerHTML = chipsHtml;

  outcomeRow.querySelectorAll<HTMLElement>('.outcome-chip').forEach(chipEl => {
    chipEl.onclick = (e) => {
      e.stopPropagation();
      const outcomeId = chipEl.dataset.outcomeId;
      if (!outcomeId) return;

      activeOutcomeState[t.id] = outcomeId;
      renderOutcomeChips(t);
      syncForm();
    };
  });
}

/** On as many rows as they need, unless the form would then have to scroll. */
function fitDiyChips() {
  const row = document.getElementById('diyChipsRow');
  row.classList.add('wraps');
  if (mainForm.scrollHeight > mainForm.clientHeight + 1) row.classList.remove('wraps');
}
window.addEventListener('resize', fitDiyChips);

function renderDiyChips(t) {
  const diyRow = document.getElementById('diyChipsRow');
  if (!diyRow) return;
  if (!t || !Array.isArray(t.diyActions) || t.diyActions.length === 0) {
    diyRow.style.display = 'none';
    diyRow.innerHTML = '';
    return;
  }

  diyRow.style.display = 'flex';
  const activeIds = activeDiyState[t.id] || [];

  diyRow.innerHTML = t.diyActions.map(diy => {
    const isActive = activeIds.includes(diy.id);
    const linkedTpl = diy.smsId ? quickSmsTemplates.find(s => s.id === diy.smsId) : null;
    return `
      <button type="button" class="diy-chip ${isActive ? 'active' : ''}" data-diy-id="${escapeHtml(diy.id)}" title="${escapeHtml(diy.adviceText || diy.label)}">
        <span class="diy-chip-icon">${isActive ? renderIcon('Check', { size: 10, strokeWidth: 2.5 }) : '+'}</span>
        <span class="diy-chip-text">${escapeHtml(diy.label)}</span>
        ${linkedTpl ? `<span class="diy-sms-badge">${renderIcon('MessageSquare', { size: 11 })}</span>` : ''}
      </button>
    `;
  }).join('');

  fitDiyChips();
  diyRow.querySelectorAll<HTMLElement>('.diy-chip').forEach(chipEl => {
    chipEl.onclick = async (e) => {
      e.stopPropagation();
      const diyId = chipEl.dataset.diyId;
      if (!diyId) return;

      if (!activeDiyState[t.id]) activeDiyState[t.id] = [];
      const idx = activeDiyState[t.id].indexOf(diyId);
      const isCurrentlyActive = idx !== -1;

      if (isCurrentlyActive) {
        // Deselect: remove from state, do not copy
        activeDiyState[t.id].splice(idx, 1);
        renderDiyChips(t);
        syncForm();
        return;
      }

      // Select: add to state
      activeDiyState[t.id].push(diyId);
      renderDiyChips(t);
      syncForm();

      countUse('diy');
      const diy = t.diyActions?.find(d => d.id === diyId);
      if (!diy || !diy.smsId) return;
      const countSms = () => {
        const key = JSON.stringify([t.id, diy.smsId]);
        if (countedSms.has(key)) return;
        countedSms.add(key);
        countDiy(diy.smsId);
      };

      const foundTpl = quickSmsTemplates.find(s => s.id === diy.smsId);
      if (!foundTpl || !foundTpl.text) return;

      let smsText = foundTpl.text;
      const v = curValues();
      const allItems = [...t.required, ...t.optional];
      const formPrefills: Record<string, string> = {};

      // 1. Config-driven DIY Action varMap mapping (polymorphic, schema-driven)
      if (diy.varMap && typeof diy.varMap === 'object') {
        for (const [varName, fieldTarget] of Object.entries(diy.varMap)) {
          if (!varName || typeof fieldTarget !== 'string') continue;
          const matchedItem = allItems.find(it => it.id === fieldTarget || it.label === fieldTarget);
          const val = (matchedItem ? v[matchedItem.id] : v[fieldTarget])?.trim();
          if (val) {
            formPrefills[varName] = val;
            smsText = smsText.replace(new RegExp(`\\{${escapeRegExp(varName)}\\}`, 'gi'), val);
          }
        }
      }

      // 2. Field-level templateVar and exact label matching
      for (const it of allItems) {
        const val = (v[it.id] || '').trim();
        if (val) {
          if (it.templateVar) {
            formPrefills[it.templateVar] = val;
            smsText = smsText.replace(new RegExp(`\\{${escapeRegExp(it.templateVar)}\\}`, 'gi'), val);
          }
          const { copy: copyLabel } = parseLabel(it.label);
          if (copyLabel) {
            formPrefills[copyLabel] = val;
            smsText = smsText.replace(new RegExp(`\\{${escapeRegExp(copyLabel)}\\}`, 'gi'), val);
          }
          formPrefills[it.label] = val;
          smsText = smsText.replace(new RegExp(`\\{${escapeRegExp(it.label)}\\}`, 'gi'), val);
        }
      }

      // 3. Fallback: Generic normalized matching for any remaining template variables
      // (e.g. {ORGANIZATION} gracefully matches field "Organization" or "Organization Name")
      const currentRemaining = parseTemplateVariables(smsText);
      if (currentRemaining.length > 0) {
        for (const remVar of currentRemaining) {
          const cleanVar = remVar.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!cleanVar) continue;
          const matchedItem = allItems.find(it => {
            const cleanL = parseLabel(it.label).copy.toLowerCase().replace(/[^a-z0-9]/g, '');
            return cleanL === cleanVar || cleanL.includes(cleanVar) || cleanVar.includes(cleanL);
          });
          if (matchedItem) {
            const val = (v[matchedItem.id] || '').trim();
            if (val) {
              formPrefills[remVar] = val;
              smsText = smsText.replace(new RegExp(`\\{${escapeRegExp(remVar)}\\}`, 'gi'), val);
            }
          }
        }
      }

      const remainingVars = parseTemplateVariables(smsText);
      if (remainingVars.length > 0) {
        openVarFillModal(foundTpl, 'sms', formPrefills, countSms);
      } else {
        if (await writeToClipboard(smsText)) countSms();
        const updatedChip = diyRow.querySelector<HTMLElement>(`.diy-chip[data-diy-id="${diyId}"]`);
        if (updatedChip) {
          const textEl = updatedChip.querySelector<HTMLElement>('.diy-chip-text');
          const originalLabel = textEl ? textEl.textContent : '';
          if (textEl) textEl.textContent = 'Copied! ✓';
          updatedChip.classList.remove('chip-copied');
          void updatedChip.offsetWidth;
          updatedChip.classList.add('chip-copied');
          setTimeout(() => {
            if (textEl && originalLabel) textEl.textContent = originalLabel;
            updatedChip.classList.remove('chip-copied');
          }, 1500);
        }
      }
    };
  });
}

/** Underline slots follow the phone format. Other fields keep their full length. */
function guideSlots(it, value: string): number {
  return it.phone ? expectedLength(it, value) : it.len;
}

const COUNT_OK_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" aria-label="Complete"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m7 12.5 3.5 3.5L17 9" fill="none" stroke="var(--bg-panel)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function createRowHtml(it, kind, _idx) {
  // Rules that stop the vetting are behind the Decline button.
  if (it.compactChip && it.itemType === 'policy') return '';

  let val = curValues()[it.id];
  const hasStatus = !!curStatus()[it.id];
  if (val === undefined || (val === '' && it.defaultValue && !hasStatus)) {
    val = it.defaultValue || '';
    curValues()[it.id] = val;
  }
  const isFilled = String(val ?? '').trim().length > 0;
  const isMandatory = kind === 'mandatory' && !it.notRequired;
  const st = curStatus()[it.id] || '';
  const isExpanded = isFilled || !!st;

  let underlineHtml = '';
  if (it.len > 0) {
    let slots = '';
    for (let i = 0; i < guideSlots(it, String(val ?? '')); i++) {
      slots += `<span class="slot" data-slot-idx="${i}"></span>`;
    }
    underlineHtml = `
      <div class="mat-underline-wrap">
        <div class="mat-underline-track ${st ? 'status-' + st : ''}" id="track_${it.id}">${slots}</div>
        <div class="mat-underline-rest"></div>
      </div>
    `;
  } else {
    underlineHtml = `<div class="mat-underline-continuous"></div>`;
  }

  const { main: lblMain, hint: lblHint } = parseLabel(it.label);
  const lblDisplay = lblHint
    ? `<span class="mat-label-main">${escapeHtml(lblMain)}</span> <span class="mat-label-hint">(${escapeHtml(lblHint)})</span>`
    : `<span class="mat-label-main">${escapeHtml(lblMain)}</span>`;
  const lblTitle = lblHint ? `${lblMain} (${lblHint})` : lblMain;

  const infoBtnHtml = it.info ? `
    <button type="button" class="mat-info-btn" data-info-id="${it.id}" aria-label="View guidelines for ${escapeHtml(lblMain)}">
      ${renderIcon('Info', { size: 10, strokeWidth: 2.6 })}
    </button>
  ` : '';

  const isVetted = isVettingItem(it);
  let statusButtonsHtml = '';
  if (isVetted) {
    statusButtonsHtml += `
      <button type="button" class="pf-btn fail ${st === 'failed' ? 'active' : ''}" data-status-btn="failed" data-id="${it.id}" title="Mark as Failed" aria-label="Mark ${escapeHtml(lblMain)} as Failed">
        ${renderIcon('Ban', { size: 12, strokeWidth: 2.2 })}
      </button>
    `;
  }
  const statusActionsHtml = `<div class="status-actions">${statusButtonsHtml}</div>`;

  if (it.itemType === 'policy') {
    const isViolated = st === 'failed';
    return `
      <div class="item-row policy-row ${isViolated ? 'is-violated' : ''}" data-id="${it.id}">
        <div class="policy-left">
          <span class="policy-label-text" title="${escapeHtml(lblTitle)}">${lblDisplay}</span>
          ${infoBtnHtml}
        </div>
        <button type="button" class="policy-flag-btn ${isViolated ? 'active' : ''}" data-policy-flag="${it.id}" title="Toggle Rule Violation">
          ${isViolated ? renderIcon('AlertTriangle', { size: 10, strokeWidth: 2.2 }) : renderIcon('Ban', { size: 10 })}
          <span>${isViolated ? 'Violated' : 'Flag Rule'}</span>
        </button>
      </div>
    `;
  }

  if (it.itemType === 'action') {
    const isDone = st === 'passed' || val === 'Done';
    return `
      <div class="item-row action-row ${isDone ? 'is-done' : ''}" data-id="${it.id}">
        <div class="action-left">
          <span class="action-label-text" title="${escapeHtml(lblTitle)}">${lblDisplay}</span>
          ${infoBtnHtml}
        </div>
        <button type="button" class="btn-action-done ${isDone ? 'active' : ''}" data-action-id="${it.id}" title="Mark SOP action as done">
          ${isDone ? renderIcon('Check', { size: 10, strokeWidth: 2.5 }) : ''}
          <span>Done</span>
        </button>
      </div>
    `;
  }

  return `
    <div class="item-row ${kind}${LINE_OFFERS[it.id] ? ' offers-line' : ''}" data-id="${it.id}">
      <div class="field-container">
        <div class="material-field ${isExpanded ? 'expanded' : ''} ${isFilled ? 'has-value' : ''} ${st ? 'status-' + st : ''}">
          <label class="mat-label" for="inp_${it.id}" title="${escapeHtml(lblTitle)}">
            <span class="mat-label-text">${lblDisplay}${isMandatory ? ' <span class="req-mark" title="Required">*</span>' : ''}</span>
            ${infoBtnHtml}
          </label>
          <div class="field-top-meta">
            <span class="paste-ask"></span>
            ${isVetted || LINE_OFFERS[it.id] ? '<button type="button" class="said-btn" tabindex="-1"></button><span class="v360-mark"></span>' : it.caller ? '<span class="v360-mark"></span>' : ''}
            ${it.len > 0 ? `<span class="field-counter" id="cnt_${it.id}"></span>` : ''}
          </div>
          ${it.multiline
            ? `<textarea class="mat-input vfield-textarea ${it.len > 0 ? 'has-len' : ''}" id="inp_${it.id}" data-id="${it.id}" data-max-lines="${it.maxLines || 4}" rows="1" autocomplete="off" spellcheck="false">${escapeHtml(val)}</textarea>`
            : `<input type="text" class="mat-input ${it.len > 0 ? 'has-len' : ''}" id="inp_${it.id}" data-id="${it.id}" value="${escapeHtml(val)}" autocomplete="off" spellcheck="false">`}
          ${underlineHtml}
        </div>
      </div>

      ${statusActionsHtml}

      <button type="button" class="paste-btn" data-paste-id="${it.id}" title="Paste from clipboard" aria-label="Paste ${escapeHtml(lblMain)}">
        ${renderIcon('ClipboardPaste', { size: 12 })}
      </button>
    </div>
  `;
}

function syncAllGuides() {
  const t = curType();
  if (!t) return;
  const allItems = [...t.required, ...t.optional];
  allItems.forEach(it => updateRowGuide(it.id));
}

function updateRowGuide(itemId) {
  const t = curType();
  if (!t) return;
  const it = [...t.required, ...t.optional].find(x => x.id === itemId);
  if (!it) return;
  if (it.itemType === 'policy' || it.itemType === 'action') return;

  const row = mainForm.querySelector(`.item-row[data-id="${itemId}"]`);
  if (!row) return;

  const input = row.querySelector<HTMLInputElement | HTMLTextAreaElement>('.mat-input');
  const fieldBox = row.querySelector('.material-field');
  if (!input || !fieldBox) return;

  const track = row.querySelector(`#track_${itemId}`);
  const counter = row.querySelector(`#cnt_${itemId}`);

  const val = input.value;
  const codes = it.kind === 'txn' ? partsOf(val) : [];
  const hasMany = codes.length > 1;
  input.classList.toggle('many', hasMany);
  if (input instanceof HTMLInputElement) fitText(input);
  // Of several codes, the last one is the one being typed.
  const n = hasMany ? codes.at(-1).length : val.length;
  const isFocused = document.activeElement === input;
  const hasStatus = !!curStatus()[itemId];

  fieldBox.classList.toggle('has-value', n > 0);
  updateView360Mark(it, row);
  fieldBox.classList.toggle('expanded', n > 0 || isFocused || hasStatus || !!input.placeholder);

  if (track && it.len > 0) {
    const slotCount = guideSlots(it, val);
    while (track.children.length > slotCount) track.lastElementChild?.remove();
    while (track.children.length < slotCount) {
      const slot = document.createElement('span');
      slot.className = 'slot';
      track.append(slot);
    }
    const slots = track.querySelectorAll('.slot');
    slots.forEach((slot, idx) => {
      slot.classList.toggle('filled', idx < n);
      // Only highlight cursor slot if focused and not full, NEVER when empty and blurred!
      slot.classList.toggle('current', isFocused && idx === n && n < slotCount);
    });

    if (counter) {
      if (n > 0) {
        counter.classList.add('visible');
        const state = lengthState(it, val);
        const failed = curStatus()[itemId] === 'failed';
        const icon = failed ? '' : state === 'ok' ? COUNT_OK_ICON
          : state === 'over' ? renderIcon('AlertTriangle', { size: 11, strokeWidth: 2.6 }) : '';
        counter.innerHTML = `<span>${hasMany && state === 'ok' ? `${codes.length} codes` : `${n}/${expectedLength(it, val)}`}</span>${icon}`;
        counter.classList.toggle('match', state === 'ok' && !failed);
        counter.classList.toggle('overflow', state === 'over' && !failed);
        counter.classList.toggle('failed', failed);
      } else {
        counter.classList.remove('visible');
        counter.textContent = '';
        counter.classList.remove('match', 'overflow', 'failed');
      }
    }
  }
}

/* ==========================================================================
   Events & Status Pass / Fail
   ========================================================================== */
function normalizePastedValue(item, rawText) {
  if (!item || !rawText) return null;
  const defVal = (item.defaultValue || '').trim().replace(/[\s-]+/g, '');
  const targetLen = item.len || 0;

  if (defVal && targetLen > defVal.length) {
    const cleaned = rawText.replace(/[\s-]+/g, '');
    const isDigitsOnly = /^\d+$/.test(defVal);

    if (isDigitsOnly && /^\d+$/.test(cleaned)) {
      const remainderLen = targetLen - defVal.length;
      if (cleaned.length === remainderLen) {
        return defVal + cleaned;
      }
      for (let k = 1; k < defVal.length; k++) {
        const subPrefix = defVal.slice(k);
        if (cleaned.length === targetLen - k && cleaned.startsWith(subPrefix)) {
          return defVal.slice(0, k) + cleaned;
        }
      }
    }
    if (cleaned.length === targetLen && cleaned.startsWith(defVal)) {
      return cleaned;
    }
  }
  return null;
}

const PASTE_CONFIRM_MS = 5000;
/** A paste that looked wrong and waits for a second click on the same field. */
let armedPaste: { id: string; raw: string; timer: ReturnType<typeof setTimeout> } | null = null;

function disarmPaste() {
  if (!armedPaste) return;
  clearTimeout(armedPaste.timer);
  const row = mainForm.querySelector(`.item-row[data-id="${armedPaste.id}"]`);
  armedPaste = null;
  row?.querySelector('.material-field')?.classList.remove('asking');
  const btn = row?.querySelector<HTMLElement>('.paste-btn');
  btn?.classList.remove('armed');
  btn?.querySelector('.ring')?.remove();
  if (btn) btn.title = 'Paste from clipboard';
  messages.clear('paste');
}

function armPaste(id: string, raw: string, reason: string) {
  disarmPaste();
  const row = mainForm.querySelector(`.item-row[data-id="${id}"]`);
  const btn = row?.querySelector<HTMLElement>('.paste-btn');
  if (!btn) return;
  row.querySelector('.paste-ask').textContent = reason;
  row.querySelector('.material-field').classList.add('asking');
  btn.classList.add('armed');
  btn.title = 'Click again to paste anyway';
  btn.insertAdjacentHTML('beforeend', '<svg class="ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg>');
  armedPaste = { id, raw, timer: setTimeout(disarmPaste, PASTE_CONFIRM_MS) };
  messages.show({ key: 'paste', text: 'Not pasted. Click again to paste anyway', ms: PASTE_CONFIRM_MS });
}

interface PasteRead {
  /** The new text of the box, and of any other box the copied text also has an answer for. */
  changes: Record<string, string>;
  /** Why it does not look right for the box, or ''. */
  problem: string;
  /** Sorted out rather than put in as it was, so Ctrl+V does the same as the button. */
  isSorted?: boolean;
  /** How many copied transactions were left out. */
  left?: number;
}

const valueIn = (id: string): string => String(curValues()[id] ?? '').trim();

/** What the clipboard would put in the form when it is pasted in this field. */
function readForField(item: VettingField | undefined, raw: string): PasteRead {
  if (!item) return { changes: {}, problem: '' };
  const { id } = item;
  const flat = raw.replace(/\s*[\r\n]+\s*/g, ' ').trim();
  if (item.multiline && !item.v360 && !item.mpesaTxn) {
    const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n');
    return { changes: { [id]: [valueIn(id), lines].filter(Boolean).join('\n') }, problem: '' };
  }
  const from360 = parseView360Text(raw);
  const fromMpesa = from360 ? null : parseMpesaTxnText(raw);
  let text = flat;
  if (from360) {
    text = (item.v360 && from360[item.v360]) || '';
    if (!text) return { changes: { [id]: flat }, problem: 'Copied 360 text' };
  } else if (fromMpesa) {
    const t = curType();
    const fields = [...(t?.required || []), ...(t?.optional || [])];
    const { changes, left } = fillFromMpesa(fields, curValues(), item, fromMpesa);
    for (const [other, value] of Object.entries(changes)) {
      const field = findItem(other);
      if (field?.phone) changes[other] = cleanPhone(value);
      if (field?.phone && pasteProblem(field, value)) delete changes[other];
    }
    const isThere = Object.keys(changes).length === 0 && valueIn(id) !== '' && !!resolveMpesaPastedFieldValue(item, fromMpesa);
    if (isThere || Object.keys(changes).length > 0) return { changes, problem: '', isSorted: true, left };
    return { changes: { [id]: flat }, problem: 'Copied M-PESA text' };
  }
  if (item.kind === 'txn') {
    const codes = codesIn(raw);
    // Another code is one more transaction, not a correction.
    if (codes.length) return { changes: { [id]: [...new Set([...codesIn(valueIn(id)), ...codes])].join(AND) }, problem: '', isSorted: true };
  }
  text = normalizePastedValue(item, text) ?? text;
  const problem = pasteProblem(item, text);
  if (item.phone) {
    if (!problem) return { changes: { [id]: cleanPhone(text) }, problem };
    const phones = phonesIn(raw);
    const pair = pairOf(item).filter(x => x.phone);
    if (phones.length === 1) return { changes: { [id]: phones[0] }, problem: '', isSorted: true };
    if (phones.length > 1 && phones.length === pair.length) {
      return { changes: Object.fromEntries(pair.map((x, i) => [x.id, phones[i]])), problem: '', isSorted: true };
    }
    if (phones.length > 1) return { changes: { [id]: text }, problem: `Has ${phones.length} numbers` };
  }
  if (item.kind === 'money' && !problem) text = text.replace(/^(ksh|kes)[.\s]*/i, '').replace(/\s*(\/[=-]|ksh|kes)\.?$/i, '');
  return { changes: { [id]: text }, problem };
}

function setFieldValue(input, id: string, value: string) {
  noteForUndo(input);
  input.value = value;
  noteForUndo(input);
  curValues()[id] = value;
  autoExpanders.get(input)?.adjustHeight();
  if (value.trim()) recordFillingOrder(id);
  applyAutoStatus(id, true, true);
  paintStatus(id);
  for (const x of pairOf(findItem(id))) updateRowGuide(x.id);
  updateTiedGroupBrackets();
  updateSecondaryCounter();
  renderCallbackPanelOnly();
  syncForm();
}

/** Says what a paste did when that is more than filling the empty box. Then it can be undone. */
function pasteSays(id: string, read: PasteRead, before: Record<string, string>): string {
  const ids = Object.keys(read.changes);
  const isAdded = (x: string) => before[x] !== '' && read.changes[x].startsWith(before[x]);
  if (read.problem) return `Pasted anyway into ${parseLabel(findItem(id).label).main}`;
  if (read.left) return `Took only the first of ${read.left + 1} transactions`;
  if (ids.length > 1) return `${ids.some(isAdded) ? 'Added to' : 'Filled'} ${ids.length} boxes`;
  const [only] = ids;
  if (!only || before[only] === '') return '';
  if (isAdded(only)) return `Added to ${parseLabel(findItem(only).label).main}`;
  return `Replaced ${before[only].length > 24 ? `${before[only].slice(0, 23)}…` : before[only]}`;
}

function putPasted(id: string, read: PasteRead) {
  countUse('paste');
  disarmPaste();
  stopAutoClear();
  const typeId = activeTypeId;
  const ids = Object.keys(read.changes).filter(x => read.changes[x] !== curValues()[x]);
  if (ids.length === 0) {
    if (read.isSorted) showBanner('Already there', null, null, 2000);
    return;
  }
  const olds = ids.map(x => ({
    id: x, value: String(curValues()[x] ?? ''), status: curStatus()[x] ?? null, manual: manualStatus[typeId]?.[x],
    restoreTrace: vetTrace.rememberField(typeId, x)
  }));
  // The part that every answer starts with is not something that was filled in.
  const before = Object.fromEntries(olds.map(o => [o.id, o.value.trim() === (findItem(o.id)?.defaultValue ?? '').trim() ? '' : o.value.trim()]));
  const says = pasteSays(id, { ...read, changes: Object.fromEntries(ids.map(x => [x, read.changes[x]])) }, before);
  for (const x of ids) {
    const field = mainForm.querySelector(`#inp_${x}`);
    if (!field) continue;
    traceAnswer(x, 'pasted');
    setFieldValue(field, x, read.changes[x]);
  }
  if (!says) return;
  showBanner(says, 'Undo', () => {
    if (activeTypeId !== typeId) return;
    countUndo('paste');
    for (const old of olds) {
      const field = mainForm.querySelector(`#inp_${old.id}`);
      if (!field) continue;
      old.restoreTrace();
      setFieldValue(field, old.id, old.value);
      curStatus()[old.id] = old.status;
      if (old.manual) markManual(old.id);
      paintStatus(old.id);
    }
    updateSecondaryCounter();
    syncForm();
  }, 6000);
}

/** Returns true once something was pasted. */
async function smartPasteField(input) {
  const id = input?.dataset.id;
  if (!id) return false;
  try {
    const raw = await navigator.clipboard.readText();
    if (!raw.trim()) {
      disarmPaste();
      showBanner('Nothing copied', null, null, 2000);
      return false;
    }
    const read = readForField(findItem(id), raw);
    const confirmed = armedPaste?.id === id && armedPaste.raw === raw;
    if (read.problem && !confirmed) {
      armPaste(id, raw, read.problem);
      count([{ group: 'field', id: `${activeTypeId}.${id}`, action: 'blocked' }]);
      return false;
    }
    putPasted(id, read);
    input.focus();
    return true;
  } catch (err) {
    logger.captureError('clipboard', err, { action: 'smartPasteField' });
    disarmPaste();
    showBanner('Clipboard access denied', null, null, 2500, 'warn');
    input.focus();
    return false;
  }
}

/** M-PESA codes are always in capitals. */
function keepCapitals(input: HTMLInputElement) {
  const text = input.value.toUpperCase();
  if (text === input.value) return;
  const [from, to] = [input.selectionStart, input.selectionEnd];
  input.value = text;
  if (document.activeElement === input) input.setSelectionRange(from, to);
}

/** Makes a long answer a little smaller, so that all of it can be read. What still does not fit is in the tooltip. */
function fitText(input: HTMLInputElement) {
  input.style.fontSize = '';
  delete input.dataset.tip;
  const isCut = () => input.scrollWidth > input.clientWidth + 1;
  if (input.value.length < 20 || !isCut()) return;
  for (const size of [11.5, 11, 10.5]) {
    input.style.fontSize = `${size}px`;
    if (!isCut()) return;
  }
  input.dataset.tip = input.value;
}

function keepPhoneDigits(input: HTMLInputElement) {
  const cleaned = cleanPhone(input.value);
  if (cleaned === input.value) return;
  const caret = cleanPhone(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
  input.value = cleaned;
  if (document.activeElement === input) input.setSelectionRange(caret, caret);
}

const noteForUndo = attachFieldUndo(mainForm, '.mat-input');

function bindFormEvents() {
  mainForm.querySelectorAll('.mat-input').forEach(input => {
    const box = input.closest('.material-field');
    const id = input.dataset.id;

    input.addEventListener('focus', () => {
      box.classList.add('is-focused', 'expanded');
      updateRowGuide(id);
      const t = curType();
      const allItems = t ? [...(t.required || []), ...(t.optional || [])] : [];
      const it = allItems.find(x => x.id === id);
      if (it?.defaultValue && input.value === it.defaultValue) {
        setTimeout(() => {
          if (document.activeElement === input) {
            input.setSelectionRange(input.value.length, input.value.length);
          }
        }, 0);
      }
    });

    input.addEventListener('paste', (e: ClipboardEvent) => {
      const pasteText = e.clipboardData?.getData('text');
      if (!pasteText) return;
      const t = curType();
      const allItems = t ? [...(t.required || []), ...(t.optional || [])] : [];
      const it = allItems.find(x => x.id === id);
      const read = readForField(it, pasteText);
      if (read.isSorted) {
        e.preventDefault();
        putPasted(id, read);
        return;
      }
      const normalized = normalizePastedValue(it, pasteText);
      if (normalized !== null) {
        e.preventDefault();
        input.value = normalized;
        curValues()[id] = normalized;
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      }
    });

    input.addEventListener('blur', () => {
      box.classList.remove('is-focused');
      const val = input.value;
      const hasStatus = !!curStatus()[id];
      if (val.length === 0 && !hasStatus) {
        box.classList.remove('expanded');
      }
      if (input.isConnected) {
        applyAutoStatus(id, true, false);
        if (val.trim() && lengthState(findItem(id) ?? {}, val) !== 'short') vetTrace.settle(activeTypeId, id);
      }
      updateRowGuide(id);
    });

    input.addEventListener('input', (e: Event) => {
      stopAutoClear();
      disarmPaste();
      noteNext('edit');
      traceAnswer(id, e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' ? 'pasted' : 'typed');
      const it = findItem(id);
      if (it?.phone) keepPhoneDigits(input);
      if (it?.kind === 'txn') keepCapitals(input);
      curValues()[id] = input.value;
      if (input.value.trim().length > 0) {
        recordFillingOrder(id);
      }
      // A complete number, ID or year can be judged at once. Amounts, dates and names wait until the field is left.
      applyAutoStatus(id, !!it && isFullLength(it, input.value), true);
      updateRowGuide(id);
      for (const x of pairOf(it)) if (x.id !== id) updateRowGuide(x.id);
      updateSecondaryCounter();
      renderCallbackPanelOnly();
      syncForm();
    });

    const saidBtn = box.querySelector('.said-btn');
    if (saidBtn) {
      saidBtn.addEventListener('mousedown', e => e.preventDefault());
      saidBtn.addEventListener('click', () => { takeLineOffer(input); });
      input.closest('.item-row').addEventListener('dblclick', e => {
        if (e.target.closest('button') || !fillSaid(input)) return;
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && fillSaid(input)) {
        e.preventDefault();
        nextToAsk(input)?.focus();
        return;
      }
      if (e.key === 'Enter') {
        if (input instanceof HTMLTextAreaElement) {
          if (e.shiftKey) {
            setTimeout(() => {
              const expander = autoExpanders.get(input);
              if (expander) expander.adjustHeight();
              else {
                input.style.height = 'auto';
                input.style.height = input.scrollHeight + 'px';
              }
            }, 0);
            return;
          }
        }
        e.preventDefault();
        const inputs = [...mainForm.querySelectorAll('.mat-input')];
        const nextIdx = inputs.indexOf(input) + 1;
        if (nextIdx < inputs.length) {
          inputs[nextIdx].focus();
        } else {
          btnCopy.focus();
        }
      }
    });
  });

  mainForm.querySelectorAll<HTMLTextAreaElement>('textarea.vfield-textarea').forEach(tx => {
    const expander = attachAutoExpand(tx, tx.dataset.maxLines ? parseInt(tx.dataset.maxLines, 10) : 4);
    autoExpanders.set(tx, expander);
  });

  mainForm.querySelectorAll<HTMLElement>('[data-policy-flag]').forEach(btn => {
    btn.onclick = () => {
      stopAutoClear();
      const id = btn.dataset.policyFlag;
      if (!id) return;
      vetTrace.begin(activeTypeId);
      const cur = curStatus()[id];
      const newStatus = cur === 'failed' ? null : 'failed';
      curStatus()[id] = newStatus;
      if (newStatus) recordFillingOrder(id);

      const row = btn.closest('.item-row.policy-row, .item-row.policy-only');
      if (row) {
        row.classList.toggle('is-violated', newStatus === 'failed');
        btn.classList.toggle('active', newStatus === 'failed');
        btn.innerHTML = newStatus === 'failed'
          ? `${renderIcon('AlertTriangle', { size: 10, strokeWidth: 2.2 })} <span>Violated</span>`
          : `${renderIcon('Ban', { size: 10 })} <span>Flag Rule</span>`;
      }

      renderCallbackPanelOnly();
      syncForm();
    };
  });

  mainForm.querySelectorAll<HTMLElement>('[data-action-id]').forEach(btn => {
    btn.onclick = () => {
      stopAutoClear();
      const id = btn.dataset.actionId;
      if (!id) return;
      vetTrace.begin(activeTypeId);
      const cur = curStatus()[id];
      const newStatus = cur === 'passed' ? null : 'passed';
      curStatus()[id] = newStatus;
      curValues()[id] = newStatus === 'passed' ? 'Done' : '';
      if (newStatus) recordFillingOrder(id);

      const row = btn.closest('.item-row.action-row');
      if (row) {
        row.classList.toggle('is-done', newStatus === 'passed');
        btn.classList.toggle('active', newStatus === 'passed');
        btn.innerHTML = newStatus === 'passed'
          ? `${renderIcon('Check', { size: 10, strokeWidth: 2.5 })} <span>Done</span>`
          : `<span>Done</span>`;
      }

      syncForm();
    };
  });

  mainForm.querySelectorAll('[data-status-btn]').forEach(btn => {
    btn.onclick = () => {
      stopAutoClear();
      const id = btn.dataset.id;
      markManual(id);
      vetTrace.begin(activeTypeId);
      const cur = curStatus()[id];

      const newStatus = cur === 'failed' ? null : 'failed';
      curStatus()[id] = newStatus;
      if (newStatus) recordFillingOrder(id);

      const row = btn.closest('.item-row');
      const box = row.querySelector('.material-field');
      const track = row.querySelector('.mat-underline-track');
      const input = row.querySelector('.mat-input');

      box.classList.remove('status-passed', 'status-failed');
      if (track) track.classList.remove('status-passed', 'status-failed');

      if (newStatus) {
        box.classList.add(`status-${newStatus}`, 'expanded');
        if (track) track.classList.add(`status-${newStatus}`);
      } else {
        if (input && input.value.trim().length === 0 && document.activeElement !== input) {
          box.classList.remove('expanded');
        }
      }

      btn.classList.toggle('active', newStatus === 'failed');

      updateRowGuide(id);
      updateTiedGroupBrackets();
      updateSecondaryCounter();
      renderCallbackPanelOnly();
      syncForm();
    };
  });

  const btnAttempt = document.getElementById('btnToggleAttempt');
  if (btnAttempt) {
    btnAttempt.onclick = () => {
      setAttempt(attemptIn(activeTypeId) === 1 ? 2 : 1);
      renderCallbackPanelOnly();
      syncForm();
    };
  }

  mainForm.querySelectorAll('.paste-btn').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.pasteId;
      const input = mainForm.querySelector(`.mat-input[data-id="${id}"]`);
      if (input) {
        const ok = await smartPasteField(input);
        if (ok) {
          btn.classList.add('copied-success');
          btn.innerHTML = renderIcon('Check', { size: 12, strokeWidth: 2.5 });
          setTimeout(() => {
            btn.classList.remove('copied-success');
            btn.innerHTML = renderIcon('ClipboardPaste', { size: 12 });
          }, 1000);
        }
      }
    };
  });
}

/* ==========================================================================
   Actions
   ========================================================================== */
function syncForm() {
  shareCallingNumber();
  updateMiddleActionButton();
  dropStaleDeclineReasons();
  updateDeclineButton();
  updateCallerLine();
  paintLine();
  swapRun.update();
  fitDiyChips();
}

/* ==========================================================================
   SIM Swap in View 360: the Swap button, and what View 360 said about each field
   ========================================================================== */
const btnSwap = document.getElementById('btnSwap');
const swapDone = document.getElementById('swapDone');
/** Which type, fields and reasons it is about. Kept in the config, and always the current one. */
const SWAP = defaultConfig.view360Swap;
let swapView: SwapView | null = null;
let shownSay = '';
const SWAP_MESSAGE = 'view360Swap';
const COMMENT_MESSAGE = 'keyComment';
const swapReasons = (ids: string[] = []) => declineReasons(curType()).filter(r => ids.includes(r.id))
  .map(r => ({ id: r.id, name: labelMain(r.label), notForAgents: SWAP.notForAgents.ids.includes(r.id) }));

/** The first thing that is still to be done in the notes. */
function swapTodo(): string {
  const v = curValues(), st = curStatus();
  for (const { id, name, min } of SWAP.needs) {
    const it = findItem(id);
    if (!it) continue;
    const value = String(v[id] ?? '').trim();
    if (it.phone ? !isFullLength(it, value) : value.length < min) return `finish the ${name}`;
    if (st[id] === 'failed') return `${name} didn’t pass`;
  }
  return '';
}

const swapRun = new SwapRun({
  notes() {
    const t = curType();
    if (!t || t.id !== SWAP.type || !findItem(SWAP.caller) || !findItem(SWAP.line) || !findItem(SWAP.serial)) return null;
    const v = curValues(), st = curStatus();
    const answers = {};
    for (const it of t.optional) {
      if (!it.v360 || it.itemType) continue;
      const text = String(v[it.id] ?? '').trim();
      // Half an answer is not one yet, so it counts once the field is left.
      const isTyping = document.activeElement?.id === `inp_${it.id}` && document.hasFocus();
      for (const key of it.v360.split('|')) answers[key] ??= { text, passed: text !== '' && st[it.id] !== 'failed' && !isTyping };
    }
    const number = (id: string) => (isFullLength(findItem(id), String(v[id] ?? '').trim()) ? nine(String(v[id])) : '');
    return {
      caller: number(SWAP.caller), line: number(SWAP.line), serial: String(v[SWAP.serial] ?? '').trim(),
      todo: swapTodo(), note: buildNote(t, noteInput(t)), answers,
      declined: declineReasons(t).find(r => st[r.id] === 'failed')?.id ?? ''
    };
  },
  rules() {
    const all = (side: Record<string, string[]>) => Object.fromEntries(Object.entries(side).map(([check, ids]) => [check, swapReasons(ids)]));
    return { caller: all(SWAP.reasons.caller), line: all(SWAP.reasons.line), fixable: SWAP.fixable };
  },
  send: (tab, command) => chrome.tabs.sendMessage(tab, command),
  show(view) {
    swapView = view;
    paintSwap();
  },
  fill(key, text) {
    const it = curType()?.optional.find(x => x.v360?.split('|').includes(key));
    const input = it && document.getElementById(`inp_${it.id}`);
    if (!input || input.value) return;
    stopAutoClear();
    vetTrace.fill(activeTypeId, it.id, 'from360');
    setFieldValue(input, it.id, text);
    glowFields([it.id]);
  },
  swapped(note) {
    const t = curType();
    // The note is in View 360 now, so there is nothing left to copy, unless it was changed since.
    if (!t || buildNote(t, noteInput(t)) !== note) return;
    markCopied(t);
    // Someone else called while View 360 was still at it.
    if (oldForms.has(t.id)) setTimeout(clearDoneForms);
  },
  decline: id => setDeclineReason(id),
  undecline: () => setDeclineReason(''),
  sendsByItself: () => settings.sendSwaps === true,
  isRoutine: comment => routineComments().some(c => isSameComment(c, comment)),
  markRoutine(comment) {
    // Only its words are kept. The numbers in it are the customer's.
    settings.routineComments = [...routineComments(), commentWords(comment)];
    saveSettings();
  },
  count: (what, step) => {
    if (what === 'started') noteLast('swapRun');
    count([{ group: 'swapRun', id: what, action: step }]);
  }
});

/** Key Comments that Swap does not stop at. The settings may come from a file. */
function routineComments(): string[] {
  return Array.isArray(settings.routineComments) ? settings.routineComments.filter(c => typeof c === 'string') : [];
}

const swapSideName = (side: 'caller' | 'line') => labelMain(findItem(SWAP[side])?.label ?? '');

let shownSilenced = '';
/** Key Comments that Swap does not ask about. They stay until the swap is sent, and give way to what the agent has to do. */
function showSilenced(silenced: SwapView['silenced']) {
  const text = silenced.length > 1 ? silenced.map(c => `${swapSideName(c.side)}: ${c.text}`).join('\n') : silenced[0]?.text ?? '';
  if (text === shownSilenced) return;
  shownSilenced = text;
  if (!text) return messages.clear(COMMENT_MESSAGE);
  messages.endPassing();
  const title = silenced.length > 1 ? 'Key Comments' : `Key Comment · ${swapSideName(silenced[0].side)}`;
  messages.show({ key: COMMENT_MESSAGE, title, text, look: 'calm', tone: 'warn', ms: 0, reason: text, behind: true, long: true });
}

/** It comes without being asked for, so a click that was on its way to something else must not answer it. */
const CARD_GUARD_MS = 400;
let cardReadyAt = 0;
function showComment(say: Say | null) {
  const { comment } = say ?? {};
  if (!comment) {
    if (commentCard.hidden) return;
    commentCard.hidden = true;
    document.body.classList.remove('commenting');
    document.getElementById('app').style.removeProperty('--ask');
    messages.hold(declineState !== 'closed');
    return;
  }
  removeDecline();
  document.getElementById('commentWho').textContent = `${swapSideName(comment.side)} · ${`0${comment.number}`.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')}`;
  commentQuiet.checked = false;
  commentCard.hidden = false;
  const text = document.getElementById('commentText');
  text.textContent = say.text;
  text.scrollTop = 0;
  markMore();
  cardReadyAt = performance.now() + CARD_GUARD_MS;
  document.body.classList.add('commenting');
  messages.hold(true);
  // The form ends where the card starts, so that every field can still be reached, and the one in use stays in sight.
  document.getElementById('app').style.setProperty('--ask', `${Math.max(0, commentCard.offsetHeight - document.querySelector<HTMLElement>('.footer-bar').offsetHeight)}px`);
  if (mainForm.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
}
/** Fades the last row of a comment that goes on below it. */
function markMore() {
  const text = document.getElementById('commentText');
  text.classList.toggle('more', text.scrollHeight - text.clientHeight - text.scrollTop > 2);
}
document.getElementById('commentText').addEventListener('scroll', markMore, { passive: true });
function answerComment(isDeclined: boolean) {
  if (performance.now() < cardReadyAt) return;
  if (!isDeclined) return swapRun.carryOn(commentQuiet.checked);
  swapRun.declineComment();
  openDecline(true);
}
document.getElementById('commentGo').onclick = () => answerComment(false);
document.getElementById('commentDecline').onclick = () => answerComment(true);

/** Picks a reason without copying the note, or takes it off. */
function setDeclineReason(id: string) {
  for (const r of declineReasons(curType())) curStatus()[r.id] = null;
  if (id) curStatus()[id] = 'failed';
  renderCallbackPanelOnly();
  syncForm();
}

/** The same as a click on its tile. */
function pickSwapReason(id: string) {
  stopAutoClear();
  setDeclineReason(id);
  countUse('decline');
  void doCopy(true);
}

const CHIP_ICONS = { ok: 'M2 6.5 5 9.5 10 3', warn: 'M6 2v5M6 9.8v.2', bad: 'M3 3l6 6M9 3l-6 6', load: 'M6 1.5A4.5 4.5 0 1 1 1.5 6' };
const smallIcon = (path: string, size: number, stroke: number) =>
  `<svg viewBox="0 0 12 12" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const SWAP_ICONS: Partial<Record<string, string>> = {
  Swapped: smallIcon(CHIP_ICONS.ok, 11, 2), Home: smallIcon('M1.3 6 6 1.9 10.7 6M2.8 5v5.1h6.4V5', 12, 1.3)
};

function paintSwap() {
  btnSwap.hidden = !swapView;
  const button: SwapView['button'] = swapView?.button ?? { label: 'Swap', look: '' };
  if (btnSwap.textContent !== button.label) btnSwap.innerHTML = (SWAP_ICONS[button.label] ?? '') + escapeHtml(button.label);
  swapDone.hidden = !button.done;
  if (swapDone.textContent !== (button.done ?? '')) swapDone.innerHTML = button.done ? (SWAP_ICONS[button.done] ?? '') + escapeHtml(button.done) : '';
  btnSwap.classList.toggle('go', button.look === 'go');
  btnSwap.classList.toggle('stop', button.look === 'stop');
  btnSwap.classList.toggle('done', button.look === 'done');
  btnSwap.setAttribute('aria-disabled', String(!button.look || button.look === 'done'));

  const chips = new Map(Object.entries(swapView?.chips ?? {}).map(([key, chip]) =>
    [key === 'caller' ? SWAP.caller : key === 'line' ? SWAP.line : curType()?.optional.find(it => it.v360?.split('|').includes(key))?.id, chip]));
  for (const meta of mainForm.querySelectorAll('.item-row .field-top-meta')) {
    const chip = chips.get(meta.closest('.item-row').dataset.id);
    let el = meta.querySelector('.chip360');
    if (!chip) { el?.remove(); continue; }
    if (!el) {
      el = document.createElement('span');
      el.setAttribute('role', 'img');
      meta.prepend(el);
    }
    const now = JSON.stringify(chip);
    if (el.dataset.chip === now) continue;
    el.dataset.chip = now;
    el.className = `chip360 ${chip.kind}`;
    el.dataset.tip = chip.tip;
    el.setAttribute('aria-label', chip.tip);
    el.innerHTML = smallIcon(CHIP_ICONS[chip.kind], 9, 2.2) + escapeHtml(chip.word || '360');
  }

  if (SWAP.notForAgents.ids.some(id => findItem(id) && curStatus()[id] === 'failed')) btnDecline.dataset.tip = SWAP.notForAgents.tip;
  else delete btnDecline.dataset.tip;
  showSilenced(swapView?.silenced ?? []);
  saySwap(swapView?.say ?? null, swapView?.asked ?? 0);
}

function saySwap(say: Say | null, asked: number) {
  const { text = '', ...rest } = say ?? {};
  // While only the words change, such as the number of digits, a message that was closed stays closed.
  const kind = say ? JSON.stringify([rest, asked]) : '';
  const now = kind + text;
  if (now === shownSay) return;
  if (!shownSay.startsWith(kind) || !say) messages.clear(SWAP_MESSAGE);
  // An answer to a click must not wait behind a short message. The one about a barred line comes unasked, so that one can.
  if (say && !shownSay.startsWith(kind) && !say.actions?.some(a => !a.reason)) messages.endPassing();
  shownSay = now;
  showComment(say);
  if (!say || say.comment) return;
  messages.show({
    key: SWAP_MESSAGE, title: say.title, text, look: say.look, tone: say.tone, ms: say.ms ?? 0, reason: kind,
    actions: say.actions?.map(({ label, reason }) => ({
      label, tip: reason?.notForAgents ? SWAP.notForAgents.tip : '',
      run: () => { shownSay = ''; if (reason) pickSwapReason(reason.id); else swapRun.carryOn(); }
    }))
  });
}
btnSwap.addEventListener('click', () => {
  stopAutoClear();
  swapRun.press();
});
// An answer counts once its field is left. By then another one has the focus.
mainForm.addEventListener('focusout', () => setTimeout(() => swapRun.update()));

/* Every tooltip is the notepad's own. A title is taken off while the mouse is on it, so that the browser never shows it. */
let tipOwner: HTMLElement | null = null;
let heldTitle = '';
function leaveTipOwner() {
  if (!tipOwner) return;
  if (heldTitle && !tipOwner.hasAttribute('title')) tipOwner.title = heldTitle;
  tipOwner = null;
  heldTitle = '';
  leaveTip();
}
document.addEventListener('pointerover', e => {
  const el = e.target instanceof Element ? e.target.closest('[title], [data-tip]') : null;
  if (tipOwner && (el === tipOwner || tipOwner.contains(e.target))) return;
  leaveTipOwner();
  if (!el) return;
  tipOwner = el;
  heldTitle = el.getAttribute('title') ?? '';
  el.removeAttribute('title');
  const isAllShown = el.matches('.msg-text') && el.scrollWidth <= el.clientWidth;
  const info = document.getElementById('activeSakaPopover');
  if (!isAllShown && !(info && !info.classList.contains('tile-tip'))) showTip(el, el.dataset.tip || heldTitle);
});
document.documentElement.addEventListener('pointerleave', leaveTipOwner);
document.addEventListener('pointerdown', () => { if (tipOwner) hideTip(); });
document.addEventListener('focusin', e => {
  if (e.target instanceof HTMLElement && e.target.dataset.tip && e.target.matches(':focus-visible')) showTip(e.target, e.target.dataset.tip);
});
document.addEventListener('focusout', e => {
  if (e.target instanceof HTMLElement && e.target.dataset.tip && tipOwner !== e.target) hideTip();
});

const btnCopy = document.getElementById('btnCopy');
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

function showCopied(on = true) {
  clearTimeout(copiedTimer);
  btnCopy.classList.toggle('done', on);
  btnCopy.setAttribute('aria-label', on ? 'Copied' : 'Copy');
  if (on) copiedTimer = setTimeout(showCopied, 1500, false);
}

/** Whether a type has something to copy. A number that was only filled in is not enough. */
function hasFormContent(t) {
  return !!t && (hasWork(t) || (!!callerField(t) && callingNumber !== '' && callingNumber !== autoNumber));
}

/** `isPrompted`: copied again from a reminder. */
async function doCopy(byDecline = false, isPrompted = false) {
  const t = curType();
  if (t?.contacts) {
    contactsView.submit();
    return;
  }
  const text = t && hasFormContent(t) ? buildCopyText(t) : '';
  if (!text) {
    showCopied(false);
    showBanner('Nothing to copy', null, null, 2000);
    return;
  }
  if (!await writeToClipboard(text)) {
    showCopied(false);
    showBanner('Could not copy. Press Copy to try again.', null, null, 5000, 'danger');
    return;
  }

  markCopied(t, '', isPrompted);
  if (byDecline) messages.show(copiedMessage(text));
  else countUse('copy');
  showCopied();

  // One reminder at a time, and the note is not finished, so it is not cleared either.
  if (t && !remindOfLine(t)) {
    const st = curStatus();
    const v = curValues();
    const allItems = [...(t.required || []), ...(t.optional || [])];
    const pendingActions = declinedBy(t, st) ? [] : allItems.filter(it => it.itemType === 'action' && st[it.id] !== 'passed' && v[it.id] !== 'Done');
    if (pendingActions.length > 0) {
      const act = pendingActions[0];
      const { copy: actLabel } = parseLabel(act.label);
      showToast(
        `Not done yet: ${actLabel}`,
        'Mark Done',
        async () => {
          st[act.id] = 'passed';
          v[act.id] = 'Done';
          recordFillingOrder(act.id);
          const actionBtn = mainForm.querySelector<HTMLElement>(`[data-action-id="${act.id}"]`);
          if (actionBtn) {
            actionBtn.classList.add('active');
            actionBtn.innerHTML = `${renderIcon('Check', { size: 10, strokeWidth: 2.5 })} <span>Done</span>`;
            const row = actionBtn.closest('.item-row.action-row');
            if (row) row.classList.add('is-done');
          }
          syncForm();
          const updatedText = buildCopyText(t);
          if (await writeToClipboard(updatedText)) {
            markCopied(t, '', true);
            showCopied();
          } else showToast('Could not copy. Press Copy to try again.', null, null, 5000, 'danger');
        },
        7000,
        'warn'
      );
    } else if (!isPrompted) remindOfBlanks(t);
    startAutoClear(t.id);
  }
}
if (btnCopy) btnCopy.onclick = () => doCopy();

const btnPaste = document.getElementById('btnPaste');
let pasteCooldown = false;
let pasteBtnTimer: ReturnType<typeof setTimeout> | null = null;

function resetPasteBtn() {
  if (pasteBtnTimer) {
    clearTimeout(pasteBtnTimer);
    pasteBtnTimer = null;
  }
  if (btnPaste) {
    btnPaste.classList.remove('copied-success', 'morph-success', 'morph-error');
    btnPaste.innerHTML = `${renderIcon('ClipboardPaste', { size: 12 })}<span id="pasteBtnText">Paste</span>`;
  }
}

let lastDetectedClipboardPasteable = false;

function updateMiddleActionButton(forceMode?: string) {
  if (!btnPaste || !btnClear) return;
  const hasSomething = canClear();

  // Types with saved contacts have a Paste button of their own, at the top.
  const canPaste = !curType()?.contacts && (forceMode === 'paste' || lastDetectedClipboardPasteable);
  // It looks off but can be pressed, and then says that there is nothing to clear.
  btnClear.classList.toggle('idle', !hasSomething);
  // Clear keeps its place when there is nothing to clear, so the buttons beside it never change size.
  if (hasSomething || !canPaste) {
    resetPasteBtn();
    btnPaste.style.display = 'none';
    btnPaste.classList.add('flip-hidden');
    btnPaste.classList.remove('flip-visible');
    btnClear.style.display = '';
    btnClear.classList.add('flip-visible');
    btnClear.classList.remove('flip-hidden');
    return;
  }

  resetPasteBtn();
  pasteCooldown = true;
  setTimeout(() => { pasteCooldown = false; }, 350);
  btnClear.style.display = 'none';
  btnClear.classList.add('flip-hidden');
  btnClear.classList.remove('flip-visible');
  btnPaste.style.display = '';
  btnPaste.classList.add('flip-visible');
  btnPaste.classList.remove('flip-hidden');
}

function setMiddleActionButton(mode) {
  if (mode === 'paste') {
    lastDetectedClipboardPasteable = true;
  } else if (mode === 'clear') {
    lastDetectedClipboardPasteable = false;
  }
  updateMiddleActionButton(mode);
}

async function doPasteWholeVetting(clipText = null) {
  let text = clipText;
  if (!text) {
    if (navigator.clipboard && navigator.clipboard.readText) {
      try {
        text = await navigator.clipboard.readText();
      } catch (err) {
        logger.captureError('clipboard', err, { action: 'doPasteWholeVetting' });
        morphButton(btnPaste, 'Denied', 'AlertCircle', 'error', 1500);
        return;
      }
    }
  }

  if (!text || !text.trim()) {
    morphButton(btnPaste, 'Empty', 'AlertCircle', 'error', 1200);
    return;
  }

  const isNote = !curType()?.contacts || isVettingClipboardText(text, types);
  if (!isNote) {
    contactsView.take(text);
    return;
  }
  countUse('paste');
  const parsed = parseVettingText(text, types, activeTypeId);
  if (parsed.typeId && parsed.typeId !== activeTypeId) {
    switchToType(parsed.typeId);
  }
  if (curType()?.contacts) {
    // Of a note only the code has a box here.
    contactsView.take(codesIn(text).join(' '));
    return;
  }

  const v = curValues();
  const st = curStatus();
  for (const id of Object.keys(parsed.values)) vetTrace.fill(activeTypeId, id, 'fromnote');
  Object.assign(v, parsed.values);
  Object.assign(st, parsed.status);
  Object.keys(parsed.status).forEach(markManual);
  if (parsed.diy) activeDiyState[activeTypeId] = parsed.diy;
  if (parsed.outcome) activeOutcomeState[activeTypeId] = parsed.outcome;
  if (parsed.attempt) setAttempt(parsed.attempt);

  renderForm();
  syncForm();

  const count = Object.keys(parsed.values).length;
  morphButton(btnPaste, `Pasted (${count})`, 'Check', 'success', 1400);
  setTimeout(() => {
    setMiddleActionButton('clear');
  }, 1400);
}

if (btnPaste) {
  btnPaste.onclick = () => {
    if (pasteCooldown) return;
    doPasteWholeVetting();
  };
}

let lastCheckedClip = null;

async function checkClipboardForVetting(showPromptBanner = false) {
  try {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      lastDetectedClipboardPasteable = false;
      updateMiddleActionButton();
      return;
    }
    const clip = await navigator.clipboard.readText();
    if (!clip || !clip.trim()) {
      lastDetectedClipboardPasteable = false;
      updateMiddleActionButton();
      return;
    }
    const isVetting = isVettingClipboardText(clip, types);
    if (isVetting) {
      lastDetectedClipboardPasteable = true;
      updateMiddleActionButton('paste');
      if (showPromptBanner && clip !== lastCheckedClip) {
        lastCheckedClip = clip;
        showBanner(
          'Vetting data copied',
          'Paste All',
          () => {
            doPasteWholeVetting(clip);
          },
          5000,
          'info'
        );
      } else if (!showPromptBanner) {
        lastCheckedClip = clip;
      }
    } else {
      lastDetectedClipboardPasteable = false;
      updateMiddleActionButton();
    }
  } catch (e) {
    logger.captureError('clipboard', e, { action: 'checkClipboardForVetting' });
    lastDetectedClipboardPasteable = false;
    updateMiddleActionButton();
  }
}

window.addEventListener('focus', () => checkClipboardForVetting(false));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkClipboardForVetting(false);
});

/* ==========================================================================
   Mount CreatableSelect for Vetting Types
   ========================================================================== */
/** How often each type was copied in the days that are kept. */
let typeUses: Record<string, number> = {};

function initTypeBar() {
  typeBar = new TypeBar(document.getElementById('typeBar'), {
    root: document.querySelector<HTMLElement>('.views-root'),
    title: document.getElementById('typeTitle'),
    menu: defaultConfig.typeMenu,
    defaults: defaultConfig.types,
    uses: () => typeUses,
    onPick: pickType
  });
  refreshTypeBar();
}

function refreshTypeBar() {
  typeBar?.show(types, activeTypeId);
  swapRun.update();
}

async function addType() {
  const name = (await AppDialog.prompt({ title: 'New vetting type', message: 'What is it called?', confirmText: 'Create' }))?.trim();
  if (!name) return;
  const id = uid();
  types.push({
    id, name,
    required: [
      { id: uid(), label: 'Full Name', len: 0 },
      { id: uid(), label: 'ID Number', len: 8 },
      { id: uid(), label: 'Line Number', len: 10 }
    ],
    optional: []
  });
  saveTypes();
  switchToType(id);
  openEditView();
}

/* ==========================================================================
   Edit Vetting Items Screen
   ========================================================================== */
const editView = document.getElementById('editView');
const btnEditType = document.getElementById('btnEditType');
const btnBackEdit = document.getElementById('btnBackEdit');
const editPane = document.getElementById('editPane');

if (btnEditType) {
  btnEditType.onclick = () => {
    openEditView();
  };
}
btnBackEdit.onclick = () => closeEditView();

function openEditView() {
  countUse('edit');
  editView.style.display = 'flex';
  renderEditView();
}
function closeEditView() {
  editView.style.display = 'none';
  saveTypes();
  refreshTypeBar();
  // Scrub '' entries for items that now have a defaultValue so renderForm re-applies defaults
  const t = curType();
  if (t) {
    const v = curValues();
    [...(t.required || []), ...(t.optional || [])].forEach(it => {
      if (it.defaultValue && (v[it.id] === '' || v[it.id] === undefined)) {
        delete v[it.id];
      }
    });
  }
  renderForm();
}

/** Removing is one click, so getting it back is one too. */
function offerItemBack(text: string, putBack: () => void) {
  messages.show({ key: 'removed', text, ms: 8000, actions: [{ label: 'Undo', run: () => {
    putBack();
    saveTypes();
    if (editView.style.display !== 'none') renderEditView();
    else renderForm();
  } }] });
}

function renderEditView() {
  const t = curType();
  let html = `
    <div class="section-head" style="margin-top:0;">Vetting Type Configuration</div>
    <div class="material-field has-value" style="margin-bottom:8px;">
      <input type="text" class="mat-input" id="editTypeName" value="${escapeHtml(t.name)}" placeholder="e.g. SIM Swap">
      <div class="mat-underline-continuous" style="height:2px;background:var(--saf-emerald)"></div>
    </div>

    <div class="edit-type-meta-row" style="margin-bottom:6px;">
      <span class="meta-label">Min Secondary Passes:</span>
      <input type="number" id="editMinSecondary" min="0" max="10" value="${t.minSecondary || 0}" class="el-min-sec" title="Minimum secondary questions required to pass (e.g. 2 for Enhanced Vetting)">
    </div>

    <div class="edit-type-meta-row" style="margin-bottom:6px;">
      <span class="meta-label">Copy Title (Note Header):</span>
      <input type="text" id="editCopyTitle" value="${escapeHtml(t.copyTitle || '')}" placeholder="e.g. ${escapeHtml(t.name)} – Vetting" class="mat-input" style="font-size:11px;padding:3px 6px;flex:1;" title="Header emitted on first line of copied Siebel notes">
    </div>

    <div class="edit-type-meta-row" style="margin-bottom:8px;">
      <span class="meta-label">SAKA Standard Article:</span>
      <input type="text" id="editTypeArticle" value="${escapeHtml(t.article || '')}" placeholder="e.g. SSCB-0006" class="mat-input" style="font-size:11px;padding:3px 6px;flex:1;" title="Reference SAKA procedure document code">
    </div>

    <div class="section-head" style="margin-top:14px;">
      <span>Primary Items</span>
      <span style="font-size:10px;color:var(--text-dim);">▲▼ to Move</span>
    </div>
    <div id="editReqList">
      ${t.required.map((it, i) => createEditRowHtml(it, 'required', i, t.required.length, t.required)).join('')}
    </div>
    <button class="btn-action" style="width:100%;margin-top:5px;" id="btnAddReq">+ Add Primary Item</button>

    <div class="section-head" style="margin-top:14px;">
      <span>Secondary Items</span>
      <span style="font-size:10px;color:var(--text-dim);">▲▼ or Alt+↑/↓ to Move</span>
    </div>
    <div id="editOptList">
      ${t.optional.map((it, i) => createEditRowHtml(it, 'optional', i, t.optional.length, t.optional)).join('')}
    </div>
    <button class="btn-action" style="width:100%;margin-top:5px;" id="btnAddOpt">+ Add Secondary Item</button>

    <div class="section-head" style="margin-top:14px;">
      <span>DIY & Advice Actions</span>
      <span style="font-size:10px;color:var(--text-dim);">Chips for Post-Vetting Guidance</span>
    </div>
    <div id="editDiyList">
      ${((t.diyActions) || []).map((diy, i) => `
        <div class="diy-editor-card" data-diy-idx="${i}">
          <div class="diy-card-header">
            <div class="diy-card-header-left">
              <span class="diy-card-pill">Action #${i + 1}</span>
              <span class="diy-card-header-title">${escapeHtml(diy.label || 'New Action')}</span>
            </div>
            <button type="button" class="ibtn btn-del-diy" data-diy-idx="${i}" title="Delete Action">
              ${renderIcon('Trash2', { size: 11 })}
            </button>
          </div>

          <div class="diy-form-field">
            <div class="diy-label-row">
              <span class="diy-label-tag">Chip Button Label</span>
            </div>
            <input type="text" class="diy-input diy-edit-label" data-diy-idx="${i}" value="${escapeHtml(diy.label)}" placeholder="e.g. Hakikisha, Lipa na M-PESA">
          </div>

          <div class="diy-form-field">
            <div class="diy-label-row">
              <span class="diy-label-tag">Siebel Advice Summary</span>
            </div>
            <input type="text" class="diy-input diy-edit-advice" data-diy-idx="${i}" value="${escapeHtml(diy.adviceText)}" placeholder="e.g. Educated customer on Hakikisha">
          </div>

          <div class="diy-form-field">
            <div class="diy-label-row">
              <span class="diy-label-tag">Linked Customer SMS</span>
            </div>
            <div class="diy-select-row">
              <div class="c-select diy-c-select-mount" data-diy-idx="${i}"></div>
              <button type="button" class="btn-edit-linked-sms" data-sms-id="${escapeHtml(diy.smsId || '')}" title="Open template in Quick SMS" ${!diy.smsId ? 'style="display:none;"' : ''}>
                ${renderIcon('ExternalLink', { size: 13 })}
              </button>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
    <button class="btn-action" style="width:100%;margin-top:5px;" id="btnAddDiy">+ Add DIY Action</button>

    <div style="display:flex;gap:6px;margin-top:20px;">
      <button class="btn-action" id="btnNewVettingType" style="flex:1;">
        + New Vetting Type
      </button>
      <button class="btn-action" id="btnDeleteType" style="flex:1;color:var(--color-danger);border-color:var(--border-line);">
        Delete Vetting Type
      </button>
    </div>
  `;

  editPane.innerHTML = html;
  bindEditEvents();
}

function createEditRowHtml(it, kind, idx, total, list) {
  const isTied = !!it.group;
  const hasRich = !!(
    it.article ||
    it.info ||
    it.v360 ||
    it.mpesaTxn ||
    it.defaultValue ||
    it.excludeFromCount ||
    it.multiline ||
    it.compactChip ||
    it.groupLabel ||
    (it.role && it.role !== 'primary' && it.role !== 'secondary')
  );
  let canMoveUp = idx > 0;
  let canMoveDown = idx < total - 1;

  if (isTied && list) {
    let startIdx = idx;
    while (startIdx > 0 && list[startIdx - 1].group === it.group) startIdx--;
    let endIdx = idx;
    while (endIdx < list.length - 1 && list[endIdx + 1].group === it.group) endIdx++;
    canMoveUp = startIdx > 0;
    canMoveDown = endIdx < list.length - 1;
  }

  const t = curType();
  const allFields = [...(t?.required || []), ...(t?.optional || [])];
  const candidateParents = allFields.filter(f => f.id !== it.id && !f.compactChip);

  return `
    <div class="edit-item-group ${isTied ? 'is-tied' : ''}" data-id="${it.id}" data-kind="${kind}">
      <div class="edit-row">
        <div class="arrows-col">
          <button type="button" class="arr-btn" data-move="-1" title="Move Up (Alt+↑)" aria-label="Move Up" ${canMoveUp ? '' : 'disabled'}>▲</button>
          <button type="button" class="arr-btn" data-move="1" title="Move Down (Alt+↓)" aria-label="Move Down" ${canMoveDown ? '' : 'disabled'}>▼</button>
        </div>
        <input type="text" class="el-label" value="${escapeHtml(it.label)}" placeholder="Label // hint" title="Label name (use // for uncopied hint, e.g. Name // If 3rd Party)">
        <input type="number" class="el-len" value="${it.len || ''}" placeholder="len" title="Guide length in characters">
        <button type="button" class="ibtn btn-toggle-drawer ${hasRich ? 'has-rich' : ''}" data-drawer-btn="${it.id}" title="Details, View 360 & M-PESA mapping" aria-label="Field details">
          ${renderIcon('ChevronDown', { size: 12, class: 'drawer-chevron-icon' })}
        </button>
        <button type="button" class="ibtn btn-tie-pair ${isTied ? 'is-tied' : ''}" data-tie-id="${it.id}" title="${isTied ? 'Tied pair (counts as 1 pass). Click to unlink.' : 'Click to tie with adjacent item as 1 pass count'}" aria-label="Tie pair">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M15 4h-4a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h4"/>
            <circle cx="8" cy="8" r="1.5" fill="currentColor"/>
            <circle cx="8" cy="16" r="1.5" fill="currentColor"/>
          </svg>
        </button>
        <button type="button" class="ibtn" data-del="true" title="Remove item" style="width:20px;height:20px;color:var(--color-danger);">
          ${renderIcon('X', { size: 11, strokeWidth: 2.5 })}
        </button>
      </div>
      <div class="edit-item-drawer" id="drawer_${it.id}" style="display:none;">
        <div class="drawer-field">
          <span class="drawer-label">Field Role:</span>
          <select class="el-role">
            <option value="primary" ${(!it.role || it.role === 'primary') ? 'selected' : ''}>Primary Vetting</option>
            <option value="secondary" ${it.role === 'secondary' ? 'selected' : ''}>Secondary Vetting</option>
            <option value="identifier" ${it.role === 'identifier' ? 'selected' : ''}>Identifier (Calling / Target MSISDN)</option>
            <option value="policy" ${it.role === 'policy' ? 'selected' : ''}>Policy Rule</option>
            <option value="action" ${it.role === 'action' ? 'selected' : ''}>SOP Action</option>
          </select>
        </div>
        <div class="drawer-field drawer-field-checkbox">
          <label class="drawer-check-label">
            <input type="checkbox" class="el-compact-chip" ${it.compactChip ? 'checked' : ''}>
            <span>Rule: show under the Decline button</span>
          </label>
        </div>
        <div class="drawer-field el-attach-row" id="attach_row_${it.id}" style="${it.compactChip ? '' : 'display:none;'}">
          <span class="drawer-label">About Field:</span>
          <select class="el-attach-to">
            <option value="">-- Standalone (No parent) --</option>
            ${candidateParents.map(f => `
              <option value="${f.id}" ${it.attachTo === f.id ? 'selected' : ''}>${escapeHtml(f.label.split('//')[0].trim())} (${f.id})</option>
            `).join('')}
          </select>
        </div>
        <div class="drawer-field el-group-label-row" id="group_label_row_${it.id}" style="${isTied ? '' : 'display:none;'}">
          <span class="drawer-label">Group Copy Label:</span>
          <input type="text" class="el-group-label" value="${escapeHtml(it.groupLabel || '')}" placeholder="e.g. FDN 1 & 2">
        </div>
        <div class="drawer-field">
          <span class="drawer-label">View 360 Auto-fill:</span>
          <select class="el-v360">
            <option value="" ${!it.v360 ? 'selected' : ''}>-- None (Manual) --</option>
            <option value="fullName" ${it.v360 === 'fullName' ? 'selected' : ''}>Full Name (First + Middle + Last)</option>
            <option value="firstName" ${it.v360 === 'firstName' ? 'selected' : ''}>First Name</option>
            <option value="middleName" ${it.v360 === 'middleName' ? 'selected' : ''}>Second / Middle Name</option>
            <option value="lastName" ${it.v360 === 'lastName' ? 'selected' : ''}>Third / Last Name</option>
            <option value="idNumber" ${it.v360 === 'idNumber' ? 'selected' : ''}>ID Number</option>
            <option value="yob" ${it.v360 === 'yob' ? 'selected' : ''}>Year of Birth (YOB)</option>
            <option value="dob" ${it.v360 === 'dob' ? 'selected' : ''}>Date of Birth (Full D.O.B)</option>
            <option value="gender" ${it.v360 === 'gender' ? 'selected' : ''}>Gender</option>
            <option value="docType" ${it.v360 === 'docType' ? 'selected' : ''}>Document Type</option>
            <option value="fdns" ${it.v360 === 'fdns' ? 'selected' : ''}>Frequently Dialled Number (check only)</option>
            <option value="airtimeBalance" ${it.v360 === 'airtimeBalance' ? 'selected' : ''}>Airtime Balance (check only)</option>
            <option value="mpesaBalance" ${it.v360 === 'mpesaBalance' ? 'selected' : ''}>M-PESA Balance (check only)</option>
            <option value="fulizaLimit" ${it.v360 === 'fulizaLimit' ? 'selected' : ''}>Fuliza Limit (check only)</option>
            <option value="mshwariLimit" ${it.v360 === 'mshwariLimit' ? 'selected' : ''}>M-Shwari Limit (check only)</option>
            <option value="kcbLimit" ${it.v360 === 'kcbLimit' ? 'selected' : ''}>KCB M-PESA Limit (check only)</option>
            <option value="lineRegDate|mpesaRegDate" ${it.v360 === 'lineRegDate|mpesaRegDate' ? 'selected' : ''}>Registration Date, line or M-PESA (check only)</option>
            <option value="bundles" ${it.v360 === 'bundles' ? 'selected' : ''}>Has Bundles (marker only)</option>
          </select>
        </div>
        <div class="drawer-field">
          <span class="drawer-label">M-PESA Statement Auto-fill:</span>
          <select class="el-mpesa-txn">
            <option value="" ${!it.mpesaTxn ? 'selected' : ''}>-- None (Manual) --</option>
            <option value="txn1" ${it.mpesaTxn === 'txn1' ? 'selected' : ''}>Self-Txn 1 (Compact Delimiter)</option>
            <option value="txn2" ${it.mpesaTxn === 'txn2' ? 'selected' : ''}>Self-Txn 2 (Compact Delimiter)</option>
            <option value="tid" ${it.mpesaTxn === 'tid' ? 'selected' : ''}>Transaction ID / Receipt</option>
            <option value="amount" ${it.mpesaTxn === 'amount' ? 'selected' : ''}>Amount</option>
            <option value="dateTime" ${it.mpesaTxn === 'dateTime' ? 'selected' : ''}>Date & Time</option>
            <option value="recipient" ${it.mpesaTxn === 'recipient' ? 'selected' : ''}>Recipient (Full Name & Till/Number)</option>
            <option value="recipientNumber" ${it.mpesaTxn === 'recipientNumber' ? 'selected' : ''}>Recipient Number / Till Only</option>
            <option value="recipientName" ${it.mpesaTxn === 'recipientName' ? 'selected' : ''}>Recipient Name Only</option>
            <option value="type" ${it.mpesaTxn === 'type' ? 'selected' : ''}>Transaction / Reversal Type</option>
            <option value="msisdn" ${it.mpesaTxn === 'msisdn' ? 'selected' : ''}>Calling Number / Sender MSISDN</option>
            <option value="customerName" ${it.mpesaTxn === 'customerName' ? 'selected' : ''}>Customer / Sender Name</option>
          </select>
        </div>
        <div class="drawer-field">
          <span class="drawer-label">Default Value (Pre-fill):</span>
          <input type="text" class="el-default" value="${escapeHtml(it.defaultValue || '')}" placeholder="Optional pre-filled value">
        </div>
        <div class="drawer-field drawer-field-checkbox">
          <label class="drawer-check-label">
            <input type="checkbox" class="el-omit-default" ${it.omitDefault ? 'checked' : ''}>
            <span>Omit from copy if unchanged from default</span>
          </label>
        </div>
        <div class="drawer-field">
          <span class="drawer-label">Item Type:</span>
          <select class="el-item-type">
            <option value="input" ${(!it.itemType || it.itemType === 'input') ? 'selected' : ''}>Standard Input (Text Field)</option>
            <option value="policy" ${it.itemType === 'policy' ? 'selected' : ''}>Policy Rule (Flag / Violated)</option>
            <option value="action" ${it.itemType === 'action' ? 'selected' : ''}>SOP Action (Checklist Done)</option>
          </select>
        </div>
        <div class="drawer-field el-violation-row" id="violation_row_${it.id}" style="${it.itemType === 'policy' ? '' : 'display:none;'}">
          <span class="drawer-label">Violation Directive (SAKA Referral):</span>
          <input type="text" class="el-violation-advice" value="${escapeHtml(it.violationAdvice || '')}" placeholder="e.g. Refer customer to Retail Center...">
        </div>
        <div class="drawer-field drawer-field-checkbox">
          <label class="drawer-check-label">
            <input type="checkbox" class="el-exclude-count" ${it.excludeFromCount ? 'checked' : ''}>
            <span>Exclude from Secondary Count</span>
          </label>
        </div>
        <div class="drawer-field drawer-field-checkbox">
          <label class="drawer-check-label">
            <input type="checkbox" class="el-multiline" ${it.multiline ? 'checked' : ''}>
            <span>Multiline field (expandable)</span>
          </label>
        </div>
        <div class="drawer-field el-maxlines-row" id="maxlines_row_${it.id}" style="${it.multiline ? '' : 'display:none;'}">
          <span class="drawer-label">Max Lines (auto-expand):</span>
          <input type="number" class="el-maxlines" min="2" max="10" value="${it.maxLines || 4}">
        </div>
        <div class="drawer-field">
          <span class="drawer-label">SAKA Article:</span>
          <input type="text" class="el-article" value="${escapeHtml(it.article || '')}" placeholder="e.g. VMDA-0001">
        </div>
        <div class="drawer-field">
          <span class="drawer-label">Guidelines / Popover Info:</span>
          <textarea class="el-info" rows="2" placeholder="SAKA instruction or verification rule">${escapeHtml(it.info || '')}</textarea>
        </div>
      </div>
    </div>
  `;
}

function moveItemInList(list, idx, step) {
  if (idx < 0 || idx >= list.length || !step) return false;
  const it = list[idx];
  if (it.group) {
    let startIdx = idx;
    while (startIdx > 0 && list[startIdx - 1].group === it.group) startIdx--;
    let endIdx = idx;
    while (endIdx < list.length - 1 && list[endIdx + 1].group === it.group) endIdx++;

    if (step < 0) {
      if (startIdx <= 0) return false;
      const prevItem = list.splice(startIdx - 1, 1)[0];
      list.splice(endIdx, 0, prevItem);
      return true;
    } else if (step > 0) {
      if (endIdx >= list.length - 1) return false;
      const nextItem = list.splice(endIdx + 1, 1)[0];
      list.splice(startIdx, 0, nextItem);
      return true;
    }
  } else {
    const targetIdx = idx + step;
    if (targetIdx >= 0 && targetIdx < list.length) {
      [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
      return true;
    }
  }
  return false;
}

function bindEditEvents() {
  const t = curType();
  const nameInput = document.getElementById('editTypeName');
  if (nameInput) {
    nameInput.oninput = () => {
      t.name = nameInput.value || 'Untitled';
      delete t.shortName;
      saveTypes();
      refreshTypeBar();
    };
  }

  const updateDrawerRich = (grp: Element, itm: VettingField) => {
    const btn = grp.querySelector('.btn-toggle-drawer');
    if (btn) {
      btn.classList.toggle('has-rich', !!(
        itm.article ||
        itm.info ||
        itm.v360 ||
        itm.mpesaTxn ||
        itm.defaultValue ||
        itm.excludeFromCount ||
        itm.multiline ||
        itm.compactChip ||
        itm.groupLabel ||
        (itm.role && itm.role !== 'primary' && itm.role !== 'secondary')
      ));
    }
  };

  const minSecInput = document.getElementById('editMinSecondary');
  if (minSecInput instanceof HTMLInputElement) {
    minSecInput.oninput = () => {
      t.minSecondary = Math.max(0, parseInt(minSecInput.value, 10) || 0);
      saveTypes();
    };
  }

  const copyTitleInput = document.getElementById('editCopyTitle');
  if (copyTitleInput instanceof HTMLInputElement) {
    copyTitleInput.oninput = () => {
      t.copyTitle = copyTitleInput.value.trim() || undefined;
      saveTypes();
    };
  }

  const articleInput = document.getElementById('editTypeArticle');
  if (articleInput instanceof HTMLInputElement) {
    articleInput.oninput = () => {
      t.article = articleInput.value.trim() || undefined;
      saveTypes();
    };
  }

  editPane.onclick = async (e) => {
    const targetEl = e.target;
    if (!(targetEl instanceof HTMLElement)) return;

    const drawerBtn = targetEl.closest('[data-drawer-btn]');
    if (drawerBtn instanceof HTMLElement) {
      const id = drawerBtn.dataset.drawerBtn;
      const drawer = document.getElementById(`drawer_${id}`);
      if (drawer) {
        const isHidden = drawer.style.display === 'none' || !drawer.style.display;
        drawer.style.display = isHidden ? 'block' : 'none';
        drawerBtn.classList.toggle('active', isHidden);
      }
      return;
    }

    const group = targetEl.closest('.edit-item-group');
    if (!(group instanceof HTMLElement)) {
      if (targetEl.id === 'btnAddReq') {
        t.required.push({ id: uid(), label: 'New Required', len: 0, role: 'primary' });
        renderEditView();
      } else if (targetEl.id === 'btnAddOpt') {
        t.optional.push({ id: uid(), label: 'New Optional', len: 0, role: 'secondary' });
        renderEditView();
      } else if (targetEl.id === 'btnAddDiy' || targetEl.closest('#btnAddDiy')) {
        if (!Array.isArray(t.diyActions)) t.diyActions = [];
        t.diyActions.push({
          id: 'diy_' + Date.now(),
          label: 'New Action',
          adviceText: 'Educated customer on DIY self-service',
          smsId: undefined
        });
        saveTypes();
        renderEditView();
      } else if (targetEl.closest('.btn-edit-linked-sms')) {
        const btn = targetEl.closest('.btn-edit-linked-sms');
        const smsId = btn instanceof HTMLElement ? btn.dataset.smsId : undefined;
        if (smsId) {
          const tpl = quickSmsTemplates.find(s => s.id === smsId);
          if (tpl) {
            if (quickSmsView) {
              quickSmsView.style.display = 'flex';
              renderQuickSmsList();
            }
            openTemplateEditModal(tpl, 'sms');
          }
        }
      } else if (targetEl.closest('.btn-del-diy')) {
        const delBtn = targetEl.closest('.btn-del-diy');
        const dIdx = parseInt((delBtn instanceof HTMLElement ? delBtn.dataset.diyIdx : '') || '-1', 10);
        if (t.diyActions && t.diyActions[dIdx]) {
          const { diyActions } = t;
          const [diy] = diyActions.splice(dIdx, 1);
          saveTypes();
          renderEditView();
          offerItemBack(`${diy.label || 'Action'} removed`, () => { diyActions.splice(Math.min(dIdx, diyActions.length), 0, diy); });
        }
      } else if (targetEl.id === 'btnNewVettingType' || targetEl.closest('#btnNewVettingType')) {
        const newId = 'type_' + uid();
        const newType: VettingType = {
          id: newId,
          name: 'New Vetting Type',
          required: [{ id: uid(), label: 'MSISDN', len: 12, role: 'identifier' }],
          optional: [{ id: uid(), label: 'Secondary Check', len: 0, role: 'secondary' }],
          minSecondary: 1,
          comments: []
        };
        types.push(newType);
        formValues[newId] = {};
        itemStatus[newId] = {};
        activeTypeId = newId;
        saveTypes();
        refreshTypeBar();
        renderEditView();
      } else if (targetEl.id === 'btnDeleteType') {
        if (types.length <= 1) {
          showToast('Cannot delete the last vetting type', null, null, 2500, 'warn');
          return;
        }
        const ok = await AppDialog.confirm({
          title: 'Delete Vetting Type',
          message: `Are you sure you want to delete "${t.name}"? This cannot be undone.`,
          confirmText: 'Delete',
          danger: true
        });
        if (ok) {
          types = types.filter(x => x.id !== t.id);
          delete formValues[t.id];
          delete itemStatus[t.id];
          activeTypeId = types[0].id;
          saveTypes();
          refreshTypeBar();
          closeEditView();
        }
      }
      return;
    }

    const kind = group.dataset.kind;
    const list = kind === 'required' ? t.required : t.optional;
    const itemId = group.dataset.id;
    const idx = list.findIndex(x => x.id === itemId);

    const tieBtn = targetEl.closest('[data-tie-id]');
    if (tieBtn) {
      const it = list[idx];
      if (!it) return;
      if (it.group) {
        const grpId = it.group;
        list.forEach(x => {
          if (x.group === grpId) {
            delete x.group;
            delete x.groupLabel;
          }
        });
      } else {
        let partner = null;
        if (idx < list.length - 1) {
          partner = list[idx + 1];
        } else if (idx > 0) {
          partner = list[idx - 1];
        }
        if (partner) {
          const newGrp = 'grp_' + uid();
          it.group = newGrp;
          partner.group = newGrp;
          const cleanIt = it.label.split('//')[0].trim();
          const cleanPart = partner.label.split('//')[0].trim();
          const autoLabel = (cleanIt && cleanPart) ? `${cleanIt} & ${cleanPart}` : undefined;
          it.groupLabel = autoLabel;
          partner.groupLabel = autoLabel;
        }
      }
      saveTypes();
      renderEditView();
      return;
    }

    if (targetEl.closest('[data-del]')) {
      const it = list[idx];
      list.splice(idx, 1);
      const alone = it?.group ? list.filter(x => x.group === it.group) : [];
      const untied = alone.length === 1 ? { ...alone[0] } : null;
      if (untied) {
        delete alone[0].group;
        delete alone[0].groupLabel;
      }
      saveTypes();
      renderEditView();
      offerItemBack(`${labelMain(it.label) || 'Item'} removed`, () => {
        list.splice(Math.min(idx, list.length), 0, it);
        if (untied) Object.assign(alone[0], { group: untied.group, groupLabel: untied.groupLabel });
      });
      return;
    } else if (targetEl.closest('[data-move]')) {
      const moveTarget = targetEl.closest('[data-move]');
      const step = parseInt((moveTarget instanceof HTMLElement ? moveTarget.dataset.move : '') || '0', 10);
      if (moveItemInList(list, idx, step)) {
        saveTypes();
        renderEditView();
        const newGroup = editPane.querySelector(`.edit-item-group[data-id="${itemId}"]`);
        if (newGroup instanceof HTMLElement) {
          const btn = newGroup.querySelector(`[data-move="${step}"]`) || newGroup.querySelector('.arr-btn');
          if (btn instanceof HTMLButtonElement && !btn.disabled) btn.focus();
        }
      }
      return;
    }
  };

  // Keyboard reordering: Alt+↑ / Alt+↓ anywhere on row, plain ↑ / ↓ on arr-btn
  editPane.onkeydown = (e) => {
    const targetEl = e.target;
    if (!(targetEl instanceof HTMLElement)) return;
    const group = targetEl.closest('.edit-item-group');
    if (!(group instanceof HTMLElement)) return;

    const isAltUp = e.altKey && e.key === 'ArrowUp';
    const isAltDown = e.altKey && e.key === 'ArrowDown';
    const isArrBtn = targetEl.classList.contains('arr-btn');
    const isPlainUp = isArrBtn && e.key === 'ArrowUp';
    const isPlainDown = isArrBtn && e.key === 'ArrowDown';

    if (isAltUp || isAltDown || isPlainUp || isPlainDown) {
      e.preventDefault();
      const step = (isAltUp || isPlainUp) ? -1 : 1;
      const kind = group.dataset.kind;
      const list = kind === 'required' ? t.required : t.optional;
      const itemId = group.dataset.id;
      const idx = list.findIndex(x => x.id === itemId);

      if (moveItemInList(list, idx, step)) {
        saveTypes();
        renderEditView();
        const newGroup = editPane.querySelector(`.edit-item-group[data-id="${itemId}"]`);
        if (newGroup instanceof HTMLElement) {
          if (isArrBtn) {
            const btn = newGroup.querySelector(`[data-move="${step}"]`) || newGroup.querySelector('.arr-btn');
            if (btn instanceof HTMLButtonElement && !btn.disabled) btn.focus();
          } else {
            const cls = targetEl.className.split(' ')[0];
            const el = cls ? newGroup.querySelector(`.${cls}`) : null;
            if (el instanceof HTMLElement) el.focus();
            else {
              const labelInput = newGroup.querySelector('.el-label');
              if (labelInput instanceof HTMLElement) labelInput.focus();
            }
          }
        }
      }
    }
  };

  editPane.oninput = (e: Event) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) return;
    if (target.classList.contains('diy-edit-label')) {
      const dIdx = parseInt(target.dataset.diyIdx || '0', 10);
      if (t.diyActions && t.diyActions[dIdx]) {
        t.diyActions[dIdx].label = target.value;
        saveTypes();
        const card = target.closest('.diy-editor-card');
        const titleEl = card?.querySelector('.diy-card-header-title');
        if (titleEl) {
          titleEl.textContent = target.value || 'New Action';
        }
      }
      return;
    }
    if (target.classList.contains('diy-edit-advice')) {
      const dIdx = parseInt(target.dataset.diyIdx || '0', 10);
      if (t.diyActions && t.diyActions[dIdx]) {
        t.diyActions[dIdx].adviceText = target.value;
        saveTypes();
      }
      return;
    }

    const group = target.closest('.edit-item-group');
    if (!(group instanceof HTMLElement)) return;
    const kind = group.dataset.kind;
    const list = kind === 'required' ? t.required : t.optional;
    const item = list.find(x => x.id === group.dataset.id);
    if (!item) return;

    if (target.classList.contains('el-label')) {
      if (labelMain(item.label) !== labelMain(target.value)) delete item.short;
      item.label = target.value;
    }
    else if (target.classList.contains('el-len')) item.len = Math.max(0, parseInt(target.value, 10) || 0);
    else if (target.classList.contains('el-group-label')) {
      const val = target.value.trim() || undefined;
      item.groupLabel = val;
      if (item.group) {
        list.forEach(x => {
          if (x.group === item.group) {
            x.groupLabel = val;
            const otherGroupEl = editPane.querySelector(`.edit-item-group[data-id="${x.id}"]`);
            const otherInput = otherGroupEl?.querySelector('.el-group-label');
            if (otherInput instanceof HTMLInputElement && otherInput !== target) {
              otherInput.value = target.value;
            }
          }
        });
      }
      updateDrawerRich(group, item);
    }
    else if (target.classList.contains('el-article')) {
      item.article = target.value.trim();
      updateDrawerRich(group, item);
    }
    else if (target.classList.contains('el-info')) {
      item.info = target.value;
      updateDrawerRich(group, item);
    }
    else if (target.classList.contains('el-v360')) {
      item.v360 = target.value || null;
      updateDrawerRich(group, item);
    }
    else if (target.classList.contains('el-mpesa-txn')) {
      item.mpesaTxn = target.value || undefined;
      updateDrawerRich(group, item);
    }
    else if (target.classList.contains('el-default')) {
      item.defaultValue = target.value.trim() || undefined;
      const liveVal = curValues()[item.id];
      if (liveVal === '' || liveVal === undefined) {
        if (item.defaultValue) curValues()[item.id] = item.defaultValue;
        else delete curValues()[item.id];
      }
      updateDrawerRich(group, item);
    }
    saveTypes();
  };

  editPane.onchange = (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const group = target.closest('.edit-item-group');
    if (!(group instanceof HTMLElement)) return;
    const kind = group.dataset.kind;
    const list = kind === 'required' ? t.required : t.optional;
    const item = list.find(x => x.id === group.dataset.id);
    if (!item) return;

    if (target instanceof HTMLSelectElement && target.classList.contains('el-role')) {
      const val = target.value;
      if (val === 'identifier' || val === 'primary' || val === 'secondary' || val === 'policy' || val === 'action') {
        item.role = val;
      }
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLInputElement && target.classList.contains('el-compact-chip')) {
      item.compactChip = target.checked || undefined;
      if (!item.compactChip) {
        delete item.attachTo;
      }
      const attachRow = group.querySelector(`#attach_row_${item.id}`);
      if (attachRow instanceof HTMLElement) attachRow.style.display = item.compactChip ? 'flex' : 'none';
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLSelectElement && target.classList.contains('el-attach-to')) {
      item.attachTo = target.value.trim() || undefined;
      saveTypes();
    } else if (target instanceof HTMLSelectElement && target.classList.contains('el-v360')) {
      item.v360 = target.value || null;
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLSelectElement && target.classList.contains('el-mpesa-txn')) {
      item.mpesaTxn = target.value || undefined;
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLInputElement && target.classList.contains('el-omit-default')) {
      item.omitDefault = target.checked || undefined;
      saveTypes();
    } else if (target instanceof HTMLInputElement && target.classList.contains('el-exclude-count')) {
      item.excludeFromCount = target.checked || undefined;
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLInputElement && target.classList.contains('el-multiline')) {
      item.multiline = target.checked || undefined;
      const maxRow = group.querySelector(`#maxlines_row_${item.id}`);
      if (maxRow instanceof HTMLElement) maxRow.style.display = item.multiline ? 'flex' : 'none';
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLInputElement && target.classList.contains('el-maxlines')) {
      const val = parseInt(target.value, 10);
      item.maxLines = Math.min(Math.max(isNaN(val) ? 4 : val, 2), 10);
      target.value = String(item.maxLines);
      saveTypes();
    } else if (target instanceof HTMLSelectElement && target.classList.contains('el-item-type')) {
      const val = target.value;
      item.itemType = val === 'policy' ? 'policy' : val === 'action' ? 'action' : undefined;
      if (item.itemType === 'policy' || item.itemType === 'action') {
        item.excludeFromCount = true;
      }
      const violRow = group.querySelector(`#violation_row_${item.id}`);
      if (violRow instanceof HTMLElement) violRow.style.display = item.itemType === 'policy' ? 'flex' : 'none';
      const exclCountBox = group.querySelector('.el-exclude-count');
      if (exclCountBox instanceof HTMLInputElement && item.excludeFromCount) exclCountBox.checked = true;
      updateDrawerRich(group, item);
      saveTypes();
    } else if (target instanceof HTMLInputElement && target.classList.contains('el-violation-advice')) {
      item.violationAdvice = target.value.trim() || undefined;
      delete item.noteText;
      saveTypes();
    }
  };

  // Mount custom searchable select for DIY Linked Customer SMS
  editPane.querySelectorAll<HTMLElement>('.diy-c-select-mount').forEach(mount => {
    const dIdx = parseInt(mount.dataset.diyIdx || '0', 10);
    const diy = t.diyActions?.[dIdx];
    if (!diy) return;

    const selectOptions = [
      { value: '', label: '-- No Linked SMS --' },
      ...quickSmsTemplates.map(s => ({ value: s.id, label: s.title }))
    ];

    new CreatableSelect(mount, {
      options: selectOptions,
      value: diy.smsId || '',
      placeholder: 'Search SMS template...',
      onChange: (val: string) => {
        const cleanVal = val ? val.trim() : '';
        diy.smsId = cleanVal || undefined;
        saveTypes();
        const extBtn = mount.parentElement?.querySelector<HTMLElement>('.btn-edit-linked-sms');
        if (extBtn) {
          extBtn.dataset.smsId = cleanVal || '';
          extBtn.style.display = cleanVal ? '' : 'none';
        }
      },
      onCreate: (opt: { value: string; label: string }) => {
        const newTpl: QuickSmsTemplate = {
          id: opt.value,
          title: opt.label,
          text: ''
        };
        quickSmsTemplates.push(newTpl);
        saveQuickSmsTemplates();
        diy.smsId = opt.value;
        saveTypes();
        const extBtn = mount.parentElement?.querySelector<HTMLElement>('.btn-edit-linked-sms');
        if (extBtn) {
          extBtn.dataset.smsId = opt.value;
          extBtn.style.display = '';
        }
      }
    });
  });
}

/* ==========================================================================
   Hamburger Menu, Quick SMS & Quick Interaction
   ========================================================================== */
const btnMenu = document.getElementById('btnMenu');
const menuDropdown = document.getElementById('menuDropdown');
const menuItemNotes = document.getElementById('menuItemNotes');
const menuItemEditType = document.getElementById('menuItemEditType');
const menuItemQuickSms = document.getElementById('menuItemQuickSms');
const menuItemQuickInteraction = document.getElementById('menuItemQuickInteraction');
const menuItemSettings = document.getElementById('menuItemSettings');

const quickSmsView = document.getElementById('quickSmsView');
const quickInteractionView = document.getElementById('quickInteractionView');

const btnBackQuickSms = document.getElementById('btnBackQuickSms');
const btnBackQuickInteraction = document.getElementById('btnBackQuickInteraction');

const settingsView = document.getElementById('settingsView');
const btnSettings = document.getElementById('btnSettings');
const btnBackSettings = document.getElementById('btnBackSettings');

function toggleMenu(show) {
  if (!menuDropdown) return;
  const isCurrentlyOpen = menuDropdown.style.display !== 'none';
  const shouldOpen = (typeof show === 'boolean') ? show : !isCurrentlyOpen;
  menuDropdown.style.display = shouldOpen ? 'flex' : 'none';
}

function closeMenu() {
  if (menuDropdown) menuDropdown.style.display = 'none';
}

function initMenu() {
  if (btnMenu) {
    btnMenu.onclick = (e) => {
      e.stopPropagation();
      toggleMenu();
    };
  }

  if (btnSettings) {
    btnSettings.onclick = () => {
      if (settingsView) settingsView.style.display = 'flex';
      renderSettingsView();
    };
  }

  document.addEventListener('click', (e) => {
    if (menuDropdown && menuDropdown.style.display !== 'none') {
      if (!menuDropdown.contains(e.target) && e.target !== btnMenu && !btnMenu?.contains(e.target)) {
        closeMenu();
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenu();
      closeVarFillModal();
      closeTemplateEditModal();
    }
  });

  if (menuItemNotes) {
    menuItemNotes.onclick = () => {
      closeMenu();
      openNotesView();
    };
  }

  document.getElementById('menuItemNewType').onclick = () => {
    closeMenu();
    void addType();
  };

  if (menuItemEditType) {
    menuItemEditType.onclick = () => {
      closeMenu();
      openEditView();
    };
  }

  if (menuItemQuickSms) {
    menuItemQuickSms.onclick = () => {
      closeMenu();
      if (quickSmsView) quickSmsView.style.display = 'flex';
      renderQuickSmsList();
      setTimeout(() => {
        const searchInp = document.getElementById('smsSearchInput');
        if (searchInp) searchInp.focus();
      }, 50);
    };
  }

  if (menuItemQuickInteraction) {
    menuItemQuickInteraction.onclick = () => {
      closeMenu();
      if (quickInteractionView) quickInteractionView.style.display = 'flex';
      renderQuickInteractionList();
    };
  }

  if (menuItemSettings) {
    menuItemSettings.onclick = () => {
      closeMenu();
      if (settingsView) settingsView.style.display = 'flex';
      renderSettingsView();
    };
  }


  const menuItemShortcuts = document.getElementById('menuItemShortcuts');
  if (menuItemShortcuts) {
    menuItemShortcuts.onclick = () => {
      closeMenu();
      showShortcutsDialog();
    };
  }

  if (btnBackSettings) {
    btnBackSettings.onclick = () => {
      if (settingsView) settingsView.style.display = 'none';
    };
  }

  if (btnBackQuickSms) {
    btnBackQuickSms.onclick = () => {
      if (quickSmsView) quickSmsView.style.display = 'none';
      clearQuickSmsSearch();
    };
  }

  if (btnBackQuickInteraction) {
    btnBackQuickInteraction.onclick = () => {
      if (quickInteractionView) quickInteractionView.style.display = 'none';
    };
  }

}

/* ==========================================================================
   Quick SMS & Quick Interaction Templates
   ========================================================================== */
/** 8: the Paybill Reversal messages gained {PAYBILL}, so the new wording reaches a saved copy. */
const CURRENT_SMS_VERSION = 8;

const DEFAULT_QUICK_SMS: QuickSmsTemplate[] = defaultConfig.quickSmsTemplates;

const _DEFAULT_QUICK_INTERACTION = [];

let quickSmsTemplates: QuickSmsTemplate[] = [];
let quickInteractionTemplates = [];
let varHistory = [];
let varPreferences = { remember: {}, usageValues: {}, ignoredWarnings: {} };

const quickSmsListEl = document.getElementById('quickSmsList');
const quickInteractionListEl = document.getElementById('quickInteractionList');
const btnNewSmsTemplate = document.getElementById('btnNewSmsTemplate');
const btnNewInteractionTemplate = document.getElementById('btnNewInteractionTemplate');

async function loadQuickTemplates() {
  const savedSms = await Storage.get('vpad.quick_sms', null);
  const savedSmsVer = await Storage.get('vpad.quick_sms_version', 0);
  if (Array.isArray(savedSms) && savedSms.length > 0) {
    quickSmsTemplates = savedSms;
    let modified = false;

    // Purge stale or inaccurate legacy SMS templates
    const staleIds = ['sms_hakikisha', 'sms_rev_334'];
    const originalLen = quickSmsTemplates.length;
    quickSmsTemplates = quickSmsTemplates.filter(s => !staleIds.includes(s.id));
    if (quickSmsTemplates.length !== originalLen) {
      modified = true;
    }

    // The oldest templates are replaced. Later versions get the new wording only where the text was not reworded.
    if (savedSmsVer < 2) {
      for (const defSms of DEFAULT_QUICK_SMS) {
        const existing = quickSmsTemplates.find(s => s.id === defSms.id);
        if (existing) {
          Object.assign(existing, freshTemplate(defSms), { unpinnedVars: defSms.unpinnedVars });
          modified = true;
        }
      }
    }
    if (savedSmsVer < CURRENT_SMS_VERSION && updateTemplates(quickSmsTemplates, DEFAULT_QUICK_SMS)) modified = true;
    if (savedSmsVer < CURRENT_SMS_VERSION) Storage.set('vpad.quick_sms_version', CURRENT_SMS_VERSION);

    for (const defSms of DEFAULT_QUICK_SMS) {
      if (!quickSmsTemplates.some(s => s.id === defSms.id)) {
        quickSmsTemplates.push(freshTemplate(defSms));
        modified = true;
      }
    }

    if (modified) {
      Storage.set('vpad.quick_sms', quickSmsTemplates);
    }
  } else {
    quickSmsTemplates = structuredClone(DEFAULT_QUICK_SMS.map(freshTemplate));
    Storage.set('vpad.quick_sms', quickSmsTemplates);
    Storage.set('vpad.quick_sms_version', CURRENT_SMS_VERSION);
  }

  const savedInteraction = await Storage.get('vpad.quick_interaction', null);
  if (Array.isArray(savedInteraction)) {
    // Purge old default dummy interactions if any were saved
    quickInteractionTemplates = savedInteraction.filter(item => item.id !== 'int_rev_followup' && item.id !== 'int_gen_query');
    Storage.set('vpad.quick_interaction', quickInteractionTemplates);
  } else {
    quickInteractionTemplates = [];
    Storage.set('vpad.quick_interaction', quickInteractionTemplates);
  }

  // Variable Store: Sunset legacy vpad.remembered_vars into vpad.var_history and vpad.var_prefs
  const legacyRemembered = await Storage.get('vpad.remembered_vars', null);
  varHistory = (await Storage.get('vpad.var_history', [])) || [];
  varPreferences = (await Storage.get('vpad.var_prefs', { remember: {}, usageValues: {}, ignoredWarnings: {} })) || { remember: {}, usageValues: {}, ignoredWarnings: {} };
  if (!varPreferences.ignoredWarnings) varPreferences.ignoredWarnings = {};
  if (!varPreferences.remember) varPreferences.remember = {};
  if (!varPreferences.usageValues || typeof varPreferences.usageValues !== 'object') {
    varPreferences.usageValues = {};
  } else {
    for (const [k, val] of Object.entries(varPreferences.usageValues)) {
      if (typeof val === 'string') {
        const trimmed = val.trim();
        varPreferences.usageValues[k] = trimmed ? [trimmed] : [];
      } else if (!Array.isArray(val)) {
        varPreferences.usageValues[k] = [];
      }
    }
  }

  if (legacyRemembered && typeof legacyRemembered === 'object' && Object.keys(legacyRemembered).length > 0) {
    if (varHistory.length === 0) {
      varHistory = migrateLegacyVars(legacyRemembered);
      Storage.set('vpad.var_history', varHistory);
    }
    for (const [k, v] of Object.entries(legacyRemembered)) {
      if (typeof v === 'string' && v) {
        varPreferences.remember[k] = true;
        if (!varPreferences.usageValues[k] || varPreferences.usageValues[k].length === 0) {
          varPreferences.usageValues[k] = [v];
        }
      }
    }
    persistVarHistory();
    await Storage.remove('vpad.remembered_vars');
  }
}

function saveQuickSmsTemplates() {
  Storage.set('vpad.quick_sms', quickSmsTemplates);
}

function saveQuickInteractionTemplates() {
  Storage.set('vpad.quick_interaction', quickInteractionTemplates);
}

function persistVarHistory() {
  Storage.set('vpad.var_history', varHistory);
  Storage.set('vpad.var_prefs', varPreferences);
}

function parseTemplateVariables(text) {
  if (!text) return [];
  const regex = /\{([^{}]+)\}/g;
  const vars = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    const v = match[1].trim();
    if (v && !vars.includes(v)) {
      vars.push(v);
    }
  }
  return vars;
}

function highlightVariables(text) {
  if (!text) return '';
  return escapeHtml(text).replace(/\{([^{}]+)\}/g, '<span class="template-var-badge">{$1}</span>');
}

let quickSmsFilter: 'all' | 'diy' | 'custom' = 'all';

/** A template copied from its own page. */
function countTemplate(id: string, type: string) {
  if (type !== 'sms') return countUse('interactions');
  countUse('sms');
  // The others are not self-service advice, and a vet of their own.
  if (diyIds.has(id)) countDiy(id);
}

function triggerSmsCardCopyFeedback(card: HTMLElement, textToCopy: string, onCopied = () => {}) {
  void writeToClipboard(textToCopy).then(ok => { if (ok) onCopied(); });

  // Remove existing pop badge if present
  card.querySelectorAll('.sms-copied-pop').forEach(el => el.remove());

  // Create visible floating pop badge
  const pop = document.createElement('div');
  pop.className = 'sms-copied-pop';
  pop.innerHTML = `${renderIcon('Check', { size: 12, strokeWidth: 2.5 })}<span>Copied to Clipboard!</span>`;
  card.appendChild(pop);

  // Pulse & glow card
  card.classList.remove('card-copied');
  void card.offsetWidth;
  card.classList.add('card-copied');

  // Morph copy button
  const btnCopy = card.querySelector<HTMLElement>('.copy-tpl-btn');
  if (btnCopy) {
    btnCopy.classList.add('copied');
    btnCopy.innerHTML = renderIcon('Check', { size: 11, strokeWidth: 2.5 });
  }

  // Clear existing timer if any
  const existingTimer = copyFeedbackTimers.get(card);
  if (existingTimer) clearTimeout(existingTimer);

  const timer = setTimeout(() => {
    pop.remove();
    card.classList.remove('card-copied');
    if (btnCopy) {
      btnCopy.classList.remove('copied');
      btnCopy.innerHTML = renderIcon('Copy', { size: 11 });
    }
    copyFeedbackTimers.delete(card);
  }, 1350);
  copyFeedbackTimers.set(card, timer);
}

function renderTemplateCards(container, list, type) {
  if (!container) return;
  if (!list || list.length === 0) {
    container.innerHTML = `<div style="text-align:center;padding:24px 10px;font-size:11px;color:var(--text-muted);">No templates yet. Click '+' above to create one.</div>`;
    return;
  }

  container.innerHTML = list.map(item => {
    const usages: { typeId: string; typeName: string; chipLabel: string }[] = [];
    if (type === 'sms') {
      for (const vt of types) {
        if (Array.isArray(vt.diyActions)) {
          for (const diy of vt.diyActions) {
            if (diy.smsId === item.id) {
              const cleanTypeName = (vt.name || '').replace(/\s*\([^)]*\)/g, '').trim();
              usages.push({
                typeId: vt.id,
                typeName: cleanTypeName || vt.name,
                chipLabel: diy.label || 'Action'
              });
            }
          }
        }
      }
    }

    const textLen = (item.text || '').length;
    const smsSegments = smsCount(item.text || '');
    const vars = parseTemplateVariables(item.text || '');
    const isDiy = usages.length > 0;

    return `
      <div class="template-card ${isDiy ? 'is-diy-linked' : ''}" data-template-id="${escapeHtml(item.id)}">
        <div class="template-card-header">
          <span class="template-card-title">${escapeHtml(item.title)}</span>
          ${smsSegments > 1 && type === 'sms' ? `<span class="sms-count" title="${textLen} characters">${smsSegments} SMS</span>` : ''}
          <div class="template-card-actions">
            <button type="button" class="ibtn copy-tpl-btn" data-template-id="${escapeHtml(item.id)}" title="${vars.length > 0 ? 'Fill variables & copy' : 'Copy SMS directly'}" aria-label="Copy template">
              ${renderIcon('Copy', { size: 11 })}
            </button>
            <button type="button" class="ibtn edit-tpl-btn" data-template-id="${escapeHtml(item.id)}" title="Edit template" aria-label="Edit template">
              ${renderIcon('Pencil', { size: 11 })}
            </button>
            <button type="button" class="ibtn del-tpl-btn" data-template-id="${escapeHtml(item.id)}" title="Delete template" aria-label="Delete template">
              ${renderIcon('Trash2', { size: 11 })}
            </button>
          </div>
        </div>
        <div class="template-card-body">${highlightVariables(item.text)}</div>
        ${usages.length > 0 ? `
          <div class="sms-diy-tag-row">
            ${usages.filter((u, i) => usages.findIndex(x => x.typeId === u.typeId) === i).map(u => `
              <button type="button" class="sms-diy-chip" data-type-id="${escapeHtml(u.typeId)}" title="Linked to DIY chip in '${escapeHtml(u.typeName)}'. Click to switch to this vetting type.">
                ${renderIcon('Zap', { size: 10, strokeWidth: 2.2 })}
                <span>${escapeHtml(u.typeName)}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  container.querySelectorAll<HTMLElement>('.template-card').forEach(card => {
    const id = card.dataset.templateId;
    const tpl = list.find(t => t.id === id);
    if (!tpl) return;

    const vars = parseTemplateVariables(tpl.text || '');

    // Card click: instant copy if no vars, else open fill modal
    card.onclick = (e) => {
      if (e.target instanceof HTMLElement) {
        if (e.target.closest('.copy-tpl-btn') || e.target.closest('.edit-tpl-btn') || e.target.closest('.del-tpl-btn') || e.target.closest('.sms-diy-chip')) return;
      }
      if (vars.length > 0) {
        openVarFillModal(tpl, type, undefined, () => countTemplate(tpl.id, type));
      } else {
        triggerSmsCardCopyFeedback(card, tpl.text || '', () => countTemplate(tpl.id, type));
      }
    };

    // Copy button click
    const btnCopy = card.querySelector<HTMLElement>('.copy-tpl-btn');
    if (btnCopy) {
      btnCopy.onclick = (e) => {
        e.stopPropagation();
        if (vars.length > 0) {
          openVarFillModal(tpl, type, undefined, () => countTemplate(tpl.id, type));
        } else {
          triggerSmsCardCopyFeedback(card, tpl.text || '', () => countTemplate(tpl.id, type));
        }
      };
    }

    // DIY Chip click: Switch directly to that vetting type
    card.querySelectorAll<HTMLElement>('.sms-diy-chip').forEach(diyBtn => {
      diyBtn.onclick = (e) => {
        e.stopPropagation();
        const typeId = diyBtn.dataset.typeId;
        if (typeId && types.some(t => t.id === typeId)) {
          activeTypeId = typeId;
          saveTypes();
          refreshTypeBar();
          renderForm();
          if (quickSmsView) quickSmsView.style.display = 'none';
        }
      };
    });

    const btnEdit = card.querySelector<HTMLElement>('.edit-tpl-btn');
    if (btnEdit) {
      btnEdit.onclick = (e) => {
        e.stopPropagation();
        openTemplateEditModal(tpl, type);
      };
    }

    const btnDel = card.querySelector<HTMLElement>('.del-tpl-btn');
    if (btnDel) {
      btnDel.onclick = async (e) => {
        e.stopPropagation();
        await deleteTemplate(id, type);
      };
    }
  });
}

function matchesTemplateSearch(t: QuickSmsTemplate | QuickInteractionTemplate, query: string): boolean {
  if (!query) return true;
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;

  // Build a rich search token corpus for this template
  const corpusParts: string[] = [
    t.title || '',
    t.text || '',
    t.id || ''
  ];

  // 1. Template Variables (raw and sanitized)
  const vars = parseTemplateVariables(t.text || '');
  for (const v of vars) {
    corpusParts.push(v);
    corpusParts.push(v.replace(/[{}]/g, ''));
  }

  // 2. DIY Actions, Advice summaries, Vetting Types, Field labels & Field Hints
  for (const vt of types) {
    let isLinked = false;
    if (Array.isArray(vt.diyActions)) {
      for (const diy of vt.diyActions) {
        if (diy.smsId === t.id) {
          isLinked = true;
          corpusParts.push(diy.label || '');
          corpusParts.push(diy.adviceText || '');
          if (diy.id) corpusParts.push(diy.id);
        }
      }
    }

    if (isLinked) {
      corpusParts.push(vt.name || '');
      if (vt.description) corpusParts.push(vt.description);

      // Collect all field hints, labels, articles, and info from this linked vetting type
      const fields = [...(vt.required || []), ...(vt.optional || [])];
      for (const f of fields) {
        if (f.label) {
          corpusParts.push(f.label);
          if (f.label.includes('//')) {
            const parts = f.label.split('//');
            corpusParts.push(parts[0].trim());
            corpusParts.push(parts[1].trim());
          }
        }
        if (f.info) corpusParts.push(f.info);
        if (f.article) corpusParts.push(f.article);
        if (f.v360) corpusParts.push(f.v360);
      }
    }
  }

  const corpus = corpusParts.join(' ').toLowerCase();

  // Every term in multi-word query must match somewhere in the corpus
  return terms.every(term => corpus.includes(term));
}

function renderQuickSmsList() {
  const query = (quickSmsSearchQuery || '').trim();

  // Evaluate matches across all templates with full corpus
  const allFiltered = quickSmsTemplates.filter(t => matchesTemplateSearch(t, query));
  const diyFiltered = allFiltered.filter(t =>
    types.some(vt => Array.isArray(vt.diyActions) && vt.diyActions.some(d => d.smsId === t.id))
  );
  const customFiltered = allFiltered.filter(t =>
    !types.some(vt => Array.isArray(vt.diyActions) && vt.diyActions.some(d => d.smsId === t.id))
  );

  // Update tab counters & active states
  const tabAll = document.querySelector('#smsFilterTabs [data-filter="all"]');
  const tabDiy = document.querySelector('#smsFilterTabs [data-filter="diy"]');
  const tabCustom = document.querySelector('#smsFilterTabs [data-filter="custom"]');
  if (tabAll) tabAll.textContent = `All (${allFiltered.length})`;
  if (tabDiy) tabDiy.innerHTML = `${renderIcon('Zap', { size: 10 })} <span>DIY Actions (${diyFiltered.length})</span>`;
  if (tabCustom) tabCustom.textContent = `Custom (${customFiltered.length})`;

  document.querySelectorAll<HTMLElement>('#smsFilterTabs .sms-filter-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.filter === quickSmsFilter);
  });

  let list = allFiltered;
  if (quickSmsFilter === 'diy') {
    list = diyFiltered;
  } else if (quickSmsFilter === 'custom') {
    list = customFiltered;
  }

  if (list.length === 0) {
    if (quickSmsListEl) {
      if (query) {
        if (allFiltered.length > 0) {
          quickSmsListEl.innerHTML = `
            <div style="text-align:center;padding:24px 10px;font-size:11px;color:var(--text-muted);">
              <p>No matches in <b>${quickSmsFilter === 'diy' ? 'DIY Actions' : 'Custom'}</b>, but found <b>${allFiltered.length}</b> in other tabs.</p>
              <button type="button" class="btn-action primary" id="btnShowAllSmsMatches" style="margin-top:8px;">Show All Matches</button>
            </div>
          `;
          const btnShowAll = quickSmsListEl.querySelector('#btnShowAllSmsMatches');
          if (btnShowAll) {
            btnShowAll.onclick = () => {
              quickSmsFilter = 'all';
              renderQuickSmsList();
            };
          }
        } else {
          quickSmsListEl.innerHTML = `
            <div style="text-align:center;padding:24px 10px;font-size:11px;color:var(--text-muted);">
              <p>No SMS templates matching "<b>${escapeHtml(query)}</b>"</p>
              <button type="button" class="btn-action" id="btnClearSmsSearch" style="margin-top:8px;">Clear Search</button>
            </div>
          `;
          const btnClearSearch = quickSmsListEl.querySelector('#btnClearSmsSearch');
          if (btnClearSearch) {
            btnClearSearch.onclick = () => {
              clearQuickSmsSearch();
            };
          }
        }
      } else if (quickSmsFilter === 'diy') {
        quickSmsListEl.innerHTML = `
          <div style="text-align:center;padding:24px 10px;font-size:11px;color:var(--text-muted);">
            <p>No templates currently linked to DIY actions.</p>
            <p style="font-size:10px;color:var(--text-dim);margin-top:4px;">Link SMS templates in Settings > Edit Vetting Types > DIY & Advice Actions.</p>
          </div>
        `;
      } else {
        quickSmsListEl.innerHTML = `<div style="text-align:center;padding:24px 10px;font-size:11px;color:var(--text-muted);">No templates found.</div>`;
      }
    }
    return;
  }

  renderTemplateCards(quickSmsListEl, list, 'sms');
}

function clearQuickSmsSearch() {
  quickSmsSearchQuery = '';
  const searchInput = document.getElementById('smsSearchInput');
  const searchClear = document.getElementById('smsSearchClear');
  if (searchInput) {
    searchInput.value = '';
    searchInput.focus();
  }
  if (searchClear) searchClear.style.display = 'none';
  renderQuickSmsList();
}

function initQuickSmsSearch() {
  const searchInput = document.getElementById('smsSearchInput');
  const searchClear = document.getElementById('smsSearchClear');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      quickSmsSearchQuery = searchInput.value;
      if (searchClear) searchClear.style.display = searchInput.value ? 'inline-flex' : 'none';
      renderQuickSmsList();
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (searchInput.value) {
          e.stopPropagation();
          clearQuickSmsSearch();
        }
      }
    });
  }

  if (searchClear) {
    searchClear.onclick = () => {
      clearQuickSmsSearch();
    };
  }

  const filterTabs = document.getElementById('smsFilterTabs');
  if (filterTabs) {
    filterTabs.onclick = (e) => {
      if (!(e.target instanceof HTMLElement)) return;
      const tab = e.target.closest<HTMLElement>('.sms-filter-tab');
      const filter = tab?.dataset.filter;
      if (filter === 'all' || filter === 'diy' || filter === 'custom') {
        quickSmsFilter = filter;
        renderQuickSmsList();
      }
    };
  }
}

function renderQuickInteractionList() {
  renderTemplateCards(quickInteractionListEl, quickInteractionTemplates, 'interaction');
}

async function deleteTemplate(id, type) {
  if (type === 'sms') {
    const linkedUsages: string[] = [];
    for (const vt of types) {
      if (Array.isArray(vt.diyActions)) {
        for (const diy of vt.diyActions) {
          if (diy.smsId === id) {
            linkedUsages.push(`${vt.name} (${diy.label || 'Action'})`);
          }
        }
      }
    }

    if (linkedUsages.length > 0) {
      const confirmed = await AppDialog.confirm({
        title: 'Delete Linked SMS Template?',
        message: 'This SMS template is currently linked to the following DIY checklist action(s):',
        items: linkedUsages,
        footer: 'Deleting it will remove the template and detach it from these actions. Do you want to proceed?',
        confirmText: 'Delete & Detach',
        danger: true
      });
      if (!confirmed) return;

      // Auto-detach from affected DIY actions
      let typesModified = false;
      for (const vt of types) {
        if (Array.isArray(vt.diyActions)) {
          for (const diy of vt.diyActions) {
            if (diy.smsId === id) {
              delete diy.smsId;
              delete diy.varMap;
              typesModified = true;
            }
          }
        }
      }
      if (typesModified) {
        saveTypes();
        const curType = types.find(t => t.id === activeTypeId);
        if (curType) renderDiyChips(curType);
      }
    }

    quickSmsTemplates = quickSmsTemplates.filter(t => t.id !== id);
    saveQuickSmsTemplates();
    renderQuickSmsList();
  } else {
    quickInteractionTemplates = quickInteractionTemplates.filter(t => t.id !== id);
    saveQuickInteractionTemplates();
    renderQuickInteractionList();
  }
}

/* ==========================================================================
   Variable Fill Modal Logic
   ========================================================================== */
const varFillOverlay = document.getElementById('varFillOverlay');
const varFillModal = document.getElementById('varFillModal');
const varFillTitle = document.getElementById('varFillTitle');
const varFillClose = document.getElementById('varFillClose');
const varInputsList = document.getElementById('varInputsList');
const varPreviewText = document.getElementById('varPreviewText');
const btnCopyResolved = document.getElementById('btnCopyResolved');

let _activeVarTemplate: unknown = null;
let isCopyingResolved = false;
let copyResolvedTimer = null;

function resetCopyResolvedBtn() {
  if (copyResolvedTimer) {
    clearTimeout(copyResolvedTimer);
    copyResolvedTimer = null;
  }
  isCopyingResolved = false;
  if (btnCopyResolved) {
    btnCopyResolved.classList.remove('copied-success');
    btnCopyResolved.innerHTML = `${renderIcon('Copy', { size: 12 })}<span>Copy Text</span>`;
  }
}

function resolveTemplateText(tplText, varValues) {
  if (!tplText) return '';
  return tplText.replace(/\{([^{}]+)\}/g, (match, p1) => {
    const key = p1.trim();
    return (varValues[key] !== undefined && varValues[key] !== '') ? varValues[key] : match;
  });
}

function highlightVarQuery(label, query) {
  const q = (query || '').trim();
  if (!q) return escapeHtml(label);
  const terms = q.split(/\s+/).filter(Boolean);
  if (!terms.length) return escapeHtml(label);
  let escaped = escapeHtml(label);
  terms.forEach(term => {
    const reg = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    escaped = escaped.replace(reg, '<mark>$1</mark>');
  });
  return escaped;
}

function openVarFillModal(tpl, _type, prefillValues?: Record<string, string>, onCopied = () => {}) {
  const vars = parseTemplateVariables(tpl.text);
  if (vars.length === 0) {
    const card = document.querySelector<HTMLElement>(`.template-card[data-template-id="${tpl.id}"]`);
    if (card) {
      triggerSmsCardCopyFeedback(card, tpl.text, onCopied);
    } else {
      void writeToClipboard(tpl.text).then(ok => { if (ok) onCopied(); });
    }
    return;
  }

  _activeVarTemplate = tpl;
  resetCopyResolvedBtn(); // Always start with a clean button
  if (varFillTitle) varFillTitle.textContent = tpl.title;
  if (varFillOverlay) varFillOverlay.style.display = 'block';
  if (varFillModal) varFillModal.style.display = 'flex';

  const currentValues: Record<string, string> = {};
  const manualEdits = new Set<string>();

  vars.forEach(v => {
    currentValues[v] = prefillValues?.[v]?.trim() || '';
  });

  if (prefillValues) {
    for (const [k, val] of Object.entries(prefillValues)) {
      if (val && val.trim()) manualEdits.add(k);
    }
  }

  const updatePreview = () => {
    if (varPreviewText) {
      varPreviewText.textContent = resolveTemplateText(tpl.text, currentValues);
    }
  };

  if (varInputsList) {
    varInputsList.innerHTML = vars.map(v => {
      const isRem = isVarRemembered(v, varPreferences, tpl?.unpinnedVars);
      const isChurn = isVarHighChurn(varHistory, v, varPreferences, tpl?.unpinnedVars);
      return `
        <div class="var-input-row ${isRem ? '' : 'transient'}" data-var-name="${escapeHtml(v)}">
          <div class="var-input-header">
            <div class="var-input-title-group">
              <label class="var-input-label" title="${escapeHtml(v)}">${escapeHtml(v)}</label>
              ${isChurn ? `
                <button type="button" class="var-churn-btn" data-var-name="${escapeHtml(v)}"
                  title="Frequently changing field detected (click to review)">
                  ${renderIcon('AlertCircle', { size: 12 })}
                </button>
              ` : ''}
            </div>
            <button type="button" class="var-pin-btn ${isRem ? 'active' : ''}" data-var-name="${escapeHtml(v)}"
              aria-pressed="${isRem}"
              title="${isRem ? 'Pinned to history (click to unpin)' : 'Unpinned — not saved to history (click to pin)'}">
              ${renderIcon('Pin', { size: 12 })}
            </button>
          </div>
          <div class="var-input-field-wrap">
            <input type="text" class="var-input" value="${escapeHtml(currentValues[v])}" placeholder="${escapeHtml(v)}..." autocomplete="off" spellcheck="false">
            <button type="button" class="var-paste-btn" title="Paste from clipboard">
              ${renderIcon('ClipboardPaste', { size: 11 })}
            </button>
            <ul class="var-suggestions-dropdown" style="display:none;" role="listbox"></ul>
          </div>
        </div>
      `;
    }).join('');

    varInputsList.querySelectorAll('.var-input-row').forEach(row => {
      const v = row.dataset.varName;
      const inp = row.querySelector('.var-input');
      const btnPaste = row.querySelector('.var-paste-btn');
      const btnPin = row.querySelector('.var-pin-btn');
      const btnChurn = row.querySelector('.var-churn-btn');
      const dropdown = row.querySelector('.var-suggestions-dropdown');


      let currentSuggestions = [];
      let activeIdx = -1;
      let preHoverValues = null;

      const hideDropdown = () => {
        if (dropdown) dropdown.style.display = 'none';
        row.classList.remove('open');
        activeIdx = -1;
        currentSuggestions = [];
        if (preHoverValues) restoreHover();
      };

      const restoreHover = () => {
        if (!preHoverValues) return;
        vars.forEach(k => {
          currentValues[k] = preHoverValues[k] || '';
          const targetRow = varInputsList.querySelector(`.var-input-row[data-var-name="${escapeHtml(k)}"]`);
          const targetInp = targetRow ? targetRow.querySelector('.var-input') : null;
          if (targetInp && document.activeElement !== targetInp) {
            targetInp.value = currentValues[k];
          }
        });
        preHoverValues = null;
        updatePreview();
      };

      const paintActive = () => {
        if (!dropdown) return;
        dropdown.querySelectorAll('.var-suggestion-item').forEach((li, idx) => {
          li.classList.toggle('active', idx === activeIdx);
        });
      };

      const applySuggestion = (sug, isCommit = false) => {
        if (!sug) return;
        if (!isCommit && !preHoverValues) {
          preHoverValues = { ...currentValues };
        }

        currentValues[v] = sug.primaryValue;
        if (isCommit) {
          inp.value = sug.primaryValue;
          manualEdits.add(v);
        }

        // Fill accompanying variables into companion inputs
        vars.forEach(otherVar => {
          if (otherVar !== v && sug.accompanying && sug.accompanying[otherVar] !== undefined) {
            const siblingRow = Array.from(varInputsList.querySelectorAll<HTMLElement>('.var-input-row')).find(
              r => r.dataset.varName === otherVar
            );
            const siblingInp = siblingRow ? siblingRow.querySelector<HTMLInputElement>('.var-input') : null;

            if (!manualEdits.has(otherVar) || !isCommit) {
              currentValues[otherVar] = sug.accompanying[otherVar];
              if (siblingInp && isCommit) {
                siblingInp.value = sug.accompanying[otherVar];
              }
            }
          }
        });

        updatePreview();

        if (isCommit) {
          preHoverValues = null;
          hideDropdown();
        }
      };

      const renderSuggestions = () => {
        if (!isVarRemembered(v, varPreferences, tpl?.unpinnedVars)) {
          hideDropdown();
          return;
        }
        currentSuggestions = getVarSuggestions(varHistory, v, inp.value, varPreferences, tpl?.unpinnedVars);
        if (currentSuggestions.length === 0) {
          hideDropdown();
          return;
        }

        dropdown.innerHTML = currentSuggestions.map((item, idx) => `
          <li class="var-suggestion-item" data-idx="${idx}" role="option">
            <div class="var-suggestion-main">
              <span class="var-suggestion-primary">${highlightVarQuery(item.primaryValue, inp.value)}</span>
              ${item.subtext ? `<span class="var-suggestion-subtext">${escapeHtml(item.subtext)}</span>` : ''}
            </div>
            <button type="button" class="var-suggestion-del" title="Delete this entry from history" data-record-id="${escapeHtml(item.recordId)}">
              ${renderIcon('X', { size: 10 })}
            </button>
          </li>
        `).join('');

        dropdown.querySelectorAll('.var-suggestion-item').forEach(itemEl => {
          const idx = parseInt(itemEl.dataset.idx, 10);
          const sug = currentSuggestions[idx];

          itemEl.onmouseenter = () => {
            activeIdx = idx;
            paintActive();
            applySuggestion(sug, false);
          };

          itemEl.onmousedown = (e) => {
            if (!e.target.closest('.var-suggestion-del')) {
              e.preventDefault();
            }
          };

          itemEl.onclick = (e) => {
            if (e.target.closest('.var-suggestion-del')) return;
            e.stopPropagation();
            applySuggestion(sug, true);
          };

          const btnDel = itemEl.querySelector('.var-suggestion-del');
          if (btnDel) {
            btnDel.onclick = (e) => {
              e.stopPropagation();
              e.preventDefault();
              const recId = btnDel.dataset.recordId;
              varHistory = deleteVarRecord(varHistory, recId);
              persistVarHistory();
              renderSuggestions();
              inp.focus();
            };
          }
        });

        dropdown.onmouseleave = () => {
          restoreHover();
          activeIdx = -1;
          paintActive();
        };

        dropdown.style.display = 'block';
        row.classList.add('open');
        paintActive();
      };

      if (btnPin) {
        // Tooltip hover for truncated labels
        const labelEl = row.querySelector('.var-input-label');
        if (labelEl) {
          labelEl.addEventListener('mouseenter', () => {
            if (labelEl.scrollWidth > labelEl.clientWidth) {
              const tip = document.createElement('div');
              tip.className = 'var-label-tooltip';
              tip.textContent = v;
              labelEl.parentElement.appendChild(tip);
            }
          });
          labelEl.addEventListener('mouseleave', () => {
            const tip = labelEl.parentElement.querySelector('.var-label-tooltip');
            if (tip) tip.remove();
          });
        }

        btnPin.onclick = (e) => {
          e.stopPropagation();
          const nowPinned = !isVarRemembered(v, varPreferences, tpl?.unpinnedVars);
          varPreferences.remember[v] = nowPinned;
          persistVarHistory();

          btnPin.classList.toggle('active', nowPinned);
          btnPin.setAttribute('aria-pressed', String(nowPinned));
          btnPin.title = nowPinned ? 'Pinned to history (click to unpin)' : 'Unpinned — not saved to history (click to pin)';
          row.classList.toggle('transient', !nowPinned);

          if (!nowPinned) {
            hideDropdown();
            btnChurn?.remove();
            varFillModal?.querySelector('.var-churn-fly')?.remove();
          } else {
            renderSuggestions();
          }
        };
      }

      if (btnChurn) {
        btnChurn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();

          // If this flyout is already open for this button, close it
          const existingFly = varFillModal?.querySelector<HTMLElement>('.var-churn-fly');
          if (existingFly) {
            existingFly.remove();
            if (existingFly.dataset.varName === v) return;
          }

          const fly = document.createElement('div');
          fly.className = 'var-churn-fly';
          fly.dataset.varName = v;
          fly.setAttribute('role', 'dialog');
          fly.setAttribute('aria-label', `Frequently changing field ${v}`);
          fly.innerHTML = `
            <div class="var-churn-caret"></div>
            <div class="var-churn-ft">
              <b>${escapeHtml(v)}</b>
              <span>is changing too often</span>
            </div>
            <button type="button" class="var-churn-b1" data-action="unpin" title="Stop remembering this field">
              ${renderIcon('PinOff', { size: 12 })}
              <span>Unpin</span>
            </button>
            <div class="var-churn-two">
              <button type="button" class="var-churn-b2" data-action="keep" title="Keep this field pinned">
                ${renderIcon('Pin', { size: 12 })}
                <span>Keep pinned</span>
              </button>
            </div>
          `;

          varFillModal?.appendChild(fly);

          // Position bubble relative to warning icon and modal card
          const btnRect = btnChurn.getBoundingClientRect();
          const modalRect = varFillModal?.getBoundingClientRect() || { top: 0, bottom: window.innerHeight, left: 0, width: 220, height: 300 };

          const flyHeight = 115;
          const spaceBelow = modalRect.bottom - btnRect.bottom;
          const isFlipped = spaceBelow < flyHeight + 15;

          let top = 0;
          if (isFlipped) {
            top = (btnRect.top - modalRect.top) - flyHeight - 6;
            fly.classList.add('flipped');
          } else {
            top = (btnRect.bottom - modalRect.top) + 6;
            fly.classList.remove('flipped');
          }

          const minTop = 38;
          const maxTop = (modalRect.height || 300) - flyHeight - 8;
          top = Math.max(minTop, Math.min(top, maxTop));
          fly.style.top = `${Math.round(top)}px`;

          // Position caret pointing at icon
          const caret = fly.querySelector<HTMLElement>('.var-churn-caret');
          if (caret) {
            const iconCenter = btnRect.left + (btnRect.width / 2);
            let caretLeft = iconCenter - (modalRect.left + 8) - 4;
            const maxCaret = (modalRect.width - 16) - 18;
            caretLeft = Math.max(12, Math.min(caretLeft, maxCaret));
            caret.style.left = `${Math.round(caretLeft)}px`;
          }

          requestAnimationFrame(() => {
            fly.classList.add('open');
          });

          let isClosing = false;
          const closeFly = () => {
            if (isClosing) return;
            isClosing = true;
            document.removeEventListener('click', onDocClick);
            fly.classList.remove('open');
            setTimeout(() => fly.remove(), 160);
          };

          const onDocClick = (ev: MouseEvent) => {
            if (ev.target instanceof Node && !fly.contains(ev.target) && ev.target !== btnChurn && !btnChurn.contains(ev.target)) {
              closeFly();
            }
          };

          setTimeout(() => {
            document.addEventListener('click', onDocClick);
          }, 10);

          const btnUnpin = fly.querySelector<HTMLElement>('.var-churn-b1');
          const btnKeep = fly.querySelector<HTMLElement>('.var-churn-b2');

          if (btnKeep) {
            btnKeep.onclick = (ev) => {
              ev.stopPropagation();
              closeFly();
            };
          }

          if (btnUnpin) {
            btnUnpin.onclick = (ev) => {
              ev.stopPropagation();

              varPreferences.remember[v] = false;
              varHistory = purgeVarFromHistory(varHistory, v);
              persistVarHistory();

              btnPin?.classList.remove('active');
              btnPin?.setAttribute('aria-pressed', 'false');
              if (btnPin) btnPin.title = 'Unpinned — not saved to history (click to pin)';
              row.classList.add('transient');

              hideDropdown();
              btnChurn.remove();
              closeFly();

            };
          }
        });
      }

      if (inp) {
        inp.oninput = () => {
          manualEdits.add(v);
          currentValues[v] = inp.value;
          updatePreview();
          renderSuggestions();
        };

        inp.onfocus = () => {
          renderSuggestions();
        };

        inp.onclick = () => {
          if (!dropdown || dropdown.style.display === 'none') {
            renderSuggestions();
          }
        };

        inp.onblur = () => {
          setTimeout(() => {
            if (document.activeElement !== inp && (!dropdown || !dropdown.contains(document.activeElement))) {
              if (currentSuggestions.length > 0) {
                const exact = currentSuggestions.find(s => s.primaryValue.toLowerCase() === inp.value.trim().toLowerCase());
                if (exact) {
                  applySuggestion(exact, true);
                }
              }
              hideDropdown();
            }
          }, 180);
        };

        inp.onkeydown = (e) => {
          if (dropdown && dropdown.style.display !== 'none' && currentSuggestions.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              activeIdx = (activeIdx + 1) % currentSuggestions.length;
              paintActive();
              applySuggestion(currentSuggestions[activeIdx], false);
              const activeLi = dropdown.querySelector(`.var-suggestion-item[data-idx="${activeIdx}"]`);
              if (activeLi) activeLi.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              activeIdx = (activeIdx - 1 + currentSuggestions.length) % currentSuggestions.length;
              paintActive();
              applySuggestion(currentSuggestions[activeIdx], false);
              const activeLi = dropdown.querySelector(`.var-suggestion-item[data-idx="${activeIdx}"]`);
              if (activeLi) activeLi.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
              if (activeIdx >= 0 && activeIdx < currentSuggestions.length) {
                e.preventDefault();
                applySuggestion(currentSuggestions[activeIdx], true);
              }
            } else if (e.key === 'Escape') {
              e.preventDefault();
              hideDropdown();
            } else if (e.key === 'Tab') {
              if (activeIdx >= 0 && activeIdx < currentSuggestions.length) {
                applySuggestion(currentSuggestions[activeIdx], true);
              } else {
                const exact = currentSuggestions.find(s => s.primaryValue.toLowerCase() === inp.value.trim().toLowerCase());
                if (exact) {
                  applySuggestion(exact, true);
                }
              }
              hideDropdown();
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            const activeFly = varFillModal?.querySelector('.var-churn-fly');
            if (activeFly) {
              activeFly.remove();
            } else {
              closeVarFillModal();
            }
          } else if (e.key === 'Enter') {
            // When dropdown is closed, Enter triggers Copy Text
            e.preventDefault();
            if (btnCopyResolved) btnCopyResolved.click();
          }
        };
      }

      if (btnPaste) {
        btnPaste.onclick = async () => {
          try {
            const clipText = await navigator.clipboard.readText();
            if (clipText && inp) {
              inp.value = clipText.trim();
              manualEdits.add(v);
              currentValues[v] = inp.value;
              updatePreview();
              renderSuggestions();

              const origHtml = btnPaste.innerHTML;
              btnPaste.classList.add('copied-success');
              btnPaste.innerHTML = renderIcon('Check', { size: 11, strokeWidth: 2.5 });
              setTimeout(() => {
                btnPaste.classList.remove('copied-success');
                btnPaste.innerHTML = origHtml;
              }, 1000);
            }
          } catch (err) {
            logger.captureError('templates', err, { action: 'pasteVariable' });
            showToast('Clipboard access denied', null, null, 2500, 'warn');
          }
        };
      }
    });

    const emptyInp = Array.from(varInputsList.querySelectorAll<HTMLInputElement>('.var-input')).find(i => !i.value.trim());
    const targetFocus = emptyInp || varInputsList.querySelector<HTMLInputElement>('.var-input');
    if (targetFocus) setTimeout(() => targetFocus.focus(), 50);
  }

  updatePreview();

  if (btnCopyResolved) {
    btnCopyResolved.onclick = async () => {
      if (isCopyingResolved) return; // prevent double-click during feedback
      isCopyingResolved = true;

      const resolved = resolveTemplateText(tpl.text, currentValues);
      if (await writeToClipboard(resolved)) onCopied();

      // Auto-save all pinned fields to history (no checkbox needed)
      const saveRes = saveVarRecord(varHistory, currentValues, varPreferences, 100, tpl?.unpinnedVars);
      varHistory = saveRes.updatedHistory;
      varPreferences = saveRes.updatedPrefs;
      persistVarHistory();

      if (saveRes.autoMutedVars.length > 0) {
        const mutedVar = saveRes.autoMutedVars[0];
        showBanner(
          `Excluded '${mutedVar}' from history`,
          'Keep Pinned',
          () => {
            varPreferences.remember[mutedVar] = true;
            persistVarHistory();
          },
          4500,
          'info'
        );
      }

      // Icon-morphing feedback — no duplicate ✓ symbol
      btnCopyResolved.classList.add('copied-success');
      btnCopyResolved.innerHTML = `${renderIcon('Check', { size: 12, strokeWidth: 2.5 })}<span>Copied</span>`;
      copyResolvedTimer = setTimeout(() => {
        resetCopyResolvedBtn();
        closeVarFillModal();
      }, 800);
    };
  }
}

function closeVarFillModal() {
  resetCopyResolvedBtn(); // Always reset button state when closing
  varFillModal?.querySelector('.var-churn-fly')?.remove();
  if (varFillOverlay) varFillOverlay.style.display = 'none';
  if (varFillModal) varFillModal.style.display = 'none';
  _activeVarTemplate = null;
}

if (varFillClose) varFillClose.onclick = closeVarFillModal;
if (varFillOverlay) varFillOverlay.onclick = closeVarFillModal;

/* ==========================================================================
   Template Create / Edit Modal Logic
   ========================================================================== */
const templateEditOverlay = document.getElementById('templateEditOverlay');
const templateEditModal = document.getElementById('templateEditModal');
const templateEditModalTitle = document.getElementById('templateEditModalTitle');
const templateEditClose = document.getElementById('templateEditClose');
const templateTitleInput = document.getElementById('templateTitleInput');
const templateBodyInput = document.getElementById('templateBodyInput');
const btnCancelTemplate = document.getElementById('btnCancelTemplate');
const btnSaveTemplate = document.getElementById('btnSaveTemplate');

let editingTemplateState: {
  tpl: QuickSmsTemplate | QuickInteractionTemplate | null;
  type: 'sms' | 'interaction';
  isNew: boolean;
  unpinnedVars: Set<string>;
} | null = null;

function openTemplateEditModal(tpl, type) {
  const unpinnedSet = new Set<string>((tpl?.unpinnedVars || []).map((s: string) => String(s).trim().toUpperCase()));
  editingTemplateState = {
    tpl: tpl || null,
    type: type,
    isNew: !tpl,
    unpinnedVars: unpinnedSet
  };

  if (templateEditModalTitle) {
    templateEditModalTitle.textContent = tpl ? `Edit ${type === 'sms' ? 'SMS' : 'Interaction'} Template` : `New ${type === 'sms' ? 'SMS' : 'Interaction'} Template`;
  }
  if (templateTitleInput) templateTitleInput.value = tpl ? tpl.title : '';
  if (templateBodyInput) templateBodyInput.value = tpl ? tpl.text : '';

  const templateCharCounter = document.getElementById('templateCharCounter');
  const templateDiyLinkNotice = document.getElementById('templateDiyLinkNotice');
  const templateVarsSection = document.getElementById('templateVarsSection');
  const templateVarsChips = document.getElementById('templateVarsChips');

  const updateCharCounter = () => {
    if (!templateCharCounter) return;
    const len = templateBodyInput?.value.length || 0;
    const segs = len === 0 ? 0 : len <= 160 ? 1 : Math.ceil(len / 153);
    templateCharCounter.textContent = `${len} / 160 chars (${segs} SMS segment${segs > 1 ? 's' : ''})`;
    if (len > 160) {
      templateCharCounter.style.color = '#fbbf24';
    } else {
      templateCharCounter.style.color = 'var(--text-dim)';
    }
  };

  const updateVarsSection = () => {
    if (!templateVarsSection || !templateVarsChips) return;
    const text = templateBodyInput?.value || '';
    const vars = parseTemplateVariables(text);
    if (vars.length === 0) {
      templateVarsSection.style.display = 'none';
      templateVarsChips.innerHTML = '';
      return;
    }
    templateVarsSection.style.display = 'block';
    templateVarsChips.innerHTML = vars.map(v => {
      const isUnpinned = editingTemplateState?.unpinnedVars.has(v.toUpperCase());
      return `
        <button type="button" class="template-var-chip ${isUnpinned ? 'unpinned' : ''}" data-var="${escapeHtml(v)}" title="${isUnpinned ? 'Unpinned: transient default, not remembered in history across calls' : 'Pinned: remembered in history across calls'}">
          <span class="chip-name">{${escapeHtml(v)}}</span>
          <span class="chip-status">${isUnpinned ? 'Transient' : 'Remembered'}</span>
        </button>
      `;
    }).join('');
  };

  if (templateVarsChips) {
    templateVarsChips.onclick = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const btn = target.closest('.template-var-chip');
      if (!(btn instanceof HTMLElement) || !editingTemplateState) return;
      const v = btn.dataset.var;
      if (!v) return;
      const key = v.toUpperCase();
      if (editingTemplateState.unpinnedVars.has(key)) {
        editingTemplateState.unpinnedVars.delete(key);
      } else {
        editingTemplateState.unpinnedVars.add(key);
      }
      updateVarsSection();
    };
  }

  if (templateBodyInput) {
    templateBodyInput.oninput = () => {
      updateCharCounter();
      updateVarsSection();
    };
  }
  updateCharCounter();
  updateVarsSection();

  if (templateDiyLinkNotice) {
    if (type === 'sms' && tpl) {
      const linkedTypes = types.filter(vt => vt.diyActions?.some(d => d.smsId === tpl.id));
      if (linkedTypes.length > 0) {
        templateDiyLinkNotice.style.display = 'inline-flex';
        templateDiyLinkNotice.innerHTML = `${renderIcon('Zap', { size: 10 })} <span>Linked to DIY in: ${escapeHtml(linkedTypes.map(t => t.name).join(', '))}</span>`;
      } else {
        templateDiyLinkNotice.style.display = 'none';
      }
    } else {
      templateDiyLinkNotice.style.display = 'none';
    }
  }

  if (templateEditOverlay) templateEditOverlay.style.display = 'block';
  if (templateEditModal) templateEditModal.style.display = 'flex';
  if (templateTitleInput) setTimeout(() => templateTitleInput.focus(), 50);
}

function closeTemplateEditModal() {
  if (templateBodyInput) templateBodyInput.oninput = null;
  const templateVarsChips = document.getElementById('templateVarsChips');
  if (templateVarsChips) templateVarsChips.onclick = null;
  if (templateEditOverlay) templateEditOverlay.style.display = 'none';
  if (templateEditModal) templateEditModal.style.display = 'none';
  editingTemplateState = null;
}

if (templateEditClose) templateEditClose.onclick = closeTemplateEditModal;
if (templateEditOverlay) templateEditOverlay.onclick = closeTemplateEditModal;
if (btnCancelTemplate) btnCancelTemplate.onclick = closeTemplateEditModal;

if (btnSaveTemplate) {
  btnSaveTemplate.onclick = () => {
    if (!editingTemplateState) return;
    const title = (templateTitleInput?.value || '').trim();
    const text = (templateBodyInput?.value || '').trim();
    if (!title || !text) {
      showBanner('Title and message text cannot be empty', null, null, 2500, 'warning');
      return;
    }

    const { tpl, type, isNew, unpinnedVars } = editingTemplateState;
    const parsed = parseTemplateVariables(text);
    const finalUnpinned = parsed.filter(v => unpinnedVars.has(v.toUpperCase()));

    if (isNew) {
      if (type === 'sms') {
        const newSms: QuickSmsTemplate = {
          id: 'sms_' + Date.now(),
          title,
          text,
          unpinnedVars: finalUnpinned.length > 0 ? finalUnpinned : undefined
        };
        quickSmsTemplates.push(newSms);
        saveQuickSmsTemplates();
        renderQuickSmsList();
      } else {
        const newInt: QuickInteractionTemplate = {
          id: 'int_' + Date.now(),
          title,
          text,
          unpinnedVars: finalUnpinned.length > 0 ? finalUnpinned : undefined
        };
        quickInteractionTemplates.push(newInt);
        saveQuickInteractionTemplates();
        renderQuickInteractionList();
      }
    } else if (tpl) {
      tpl.title = title;
      tpl.text = text;
      if (finalUnpinned.length > 0) {
        tpl.unpinnedVars = finalUnpinned;
      } else {
        delete tpl.unpinnedVars;
      }
      if (type === 'sms') {
        saveQuickSmsTemplates();
        renderQuickSmsList();
      } else {
        saveQuickInteractionTemplates();
        renderQuickInteractionList();
      }
    }

    closeTemplateEditModal();
  };
}

if (btnNewSmsTemplate) {
  btnNewSmsTemplate.onclick = () => openTemplateEditModal(null, 'sms');
}
if (btnNewInteractionTemplate) {
  btnNewInteractionTemplate.onclick = () => openTemplateEditModal(null, 'interaction');
}

/* ==========================================================================
   Settings Screen Handlers
   ========================================================================== */
function renderSettingsView() {
  const themeChips = document.getElementById('themeChips');
  themeChips.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('active', c.dataset.themeVal === settings.theme);
    c.onclick = () => {
      applyTheme(c.dataset.themeVal);
      renderSettingsView();
    };
  });

  const acChips = document.getElementById('autoClearChips');
  acChips.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('active', parseInt(c.dataset.ac, 10) === settings.autoClear);
    c.onclick = () => {
      settings.autoClear = parseInt(c.dataset.ac, 10);
      Storage.set('vpad.settings', settings);
      renderSettingsView();
    };
  });

  const chkClearCallpadOnClear = document.getElementById('chkClearCallpadOnClear');
  if (chkClearCallpadOnClear) {
    chkClearCallpadOnClear.checked = Boolean(clearCallpadOnClear);
    chkClearCallpadOnClear.onchange = () => {
      clearCallpadOnClear = chkClearCallpadOnClear.checked;
      void Storage.set('vpad.clear_callpad_on_clear', clearCallpadOnClear);
    };
  }

  const chkSendSwap = document.getElementById('chkSendSwap');
  if (chkSendSwap) {
    chkSendSwap.checked = settings.sendSwaps === true;
    chkSendSwap.onchange = () => {
      settings.sendSwaps = chkSendSwap.checked;
      saveSettings();
    };
  }

  const routine = routineComments();
  document.getElementById('routineBox').hidden = !routine.length;
  document.getElementById('routineList').replaceChildren(...routine.map(comment => {
    const row = document.createElement('div');
    row.className = 'routine-row';
    row.innerHTML = `<span>${escapeHtml(comment)}</span><button type="button" data-tip="Stop for it again" aria-label="Stop for it again">${renderIcon('X', { size: 12, strokeWidth: 2.4 })}</button>`;
    row.querySelector('button').onclick = () => {
      settings.routineComments = routineComments().filter(c => c !== comment);
      saveSettings();
      renderSettingsView();
    };
    return row;
  }));

  // Export Configuration & Data
  const btnExportData = document.getElementById('btnExportData');
  if (btnExportData) {
    btnExportData.onclick = async () => {
      try {
        const payload = buildExportPayload({
          configVersion: CURRENT_CONFIG_VERSION,
          types,
          settings,
          savedComments,
          activeTypeId,
          quickSmsTemplates,
          quickInteractionTemplates,
          contacts: await Storage.get(CONTACTS_KEY, {})
        });
        const result = await exportConfiguration(payload);
        if (result.success) {
          morphButton(btnExportData, 'Exported ✓', 'Check', 'success', 2000);
        } else {
          morphButton(btnExportData, 'Failed', 'AlertCircle', 'error', 2000);
        }
      } catch (err) {
        logger.captureError('export', err, { action: 'exportConfiguration' });
        morphButton(btnExportData, 'Error', 'AlertCircle', 'error', 2000);
      }
    };
  }

  // Import Configuration & Data
  const btnImportData = document.getElementById('btnImportData');
  const importFileInput = document.getElementById('importFileInput');
  if (btnImportData && importFileInput) {
    btnImportData.onclick = () => {
      importFileInput.click();
    };

    importFileInput.onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const confirmed = await AppDialog.confirm({
        title: 'Overwrite Configuration',
        message: 'Importing data will overwrite your current vetting types and configuration. Do you want to continue?',
        confirmText: 'Import & Overwrite',
        danger: true
      });
      if (!confirmed) {
        importFileInput.value = '';
        return;
      }

      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const raw = evt.target.result;
          let parsed;
          try {
            parsed = JSON.parse(raw);
          } catch (jsonErr) {
            logger.captureError('import', jsonErr, { action: 'parseJSON' });
            throw new Error('File does not contain valid JSON');
          }

          const validation = validateImportPayload(parsed);
          if (!validation.valid) {
            throw new Error(validation.error);
          }

          const data = validation.payload;
          let keptNumbers = 0;
          // Files from before this was recorded hold version 3 types or older.
          types = upToDate(data.types, data.configVersion ?? 3).types;
          if (data.settings && typeof data.settings === 'object') {
            settings = Object.assign(settings, data.settings);
          }
          if (Array.isArray(data.savedComments)) {
            savedComments = data.savedComments;
          }
          if (data.activeTypeId && types.some(t => t.id === data.activeTypeId)) {
            activeTypeId = data.activeTypeId;
          } else {
            activeTypeId = types[0].id;
          }

          if (Array.isArray(data.quickSmsTemplates) && data.quickSmsTemplates.length > 0) {
            quickSmsTemplates = data.quickSmsTemplates;
            updateTemplates(quickSmsTemplates, DEFAULT_QUICK_SMS);
            saveQuickSmsTemplates();
            renderQuickSmsList();
          }
          if (Array.isArray(data.quickInteractionTemplates) && data.quickInteractionTemplates.length > 0) {
            quickInteractionTemplates = data.quickInteractionTemplates;
            saveQuickInteractionTemplates();
            renderQuickInteractionList();
          }

          if (data.contacts) {
            const saved = await Storage.get(CONTACTS_KEY, {});
            for (const [typeId, incoming] of Object.entries(data.contacts)) {
              const book = readBook(saved[typeId]);
              keptNumbers += mergeBook(book, readBook(incoming)).length;
              saved[typeId] = savedBook(book);
            }
            await Storage.set(CONTACTS_KEY, saved);
          }

          formValues = {};
          callingNumber = autoNumber = ''; oldForms.clear();
          itemStatus = {};

          saveTypes();
          saveSettings();

          applyTheme(settings.theme || 'auto');
          refreshTypeBar();
          renderForm();
          renderSettingsView();

          showBanner(keptNumbers ? `Imported. ${keptNumbers} contacts kept your own number` : 'Configuration imported successfully', null, null, keptNumbers ? 6000 : 3000, 'info');
        } catch (err) {
          logger.captureError('import', err, { action: 'importConfiguration' });
          showBanner('Import failed: ' + (err.message || 'Invalid JSON file'), null, null, 3500, 'danger');
        } finally {
          importFileInput.value = '';
        }
      };
      reader.readAsText(file);
    };
  }

  // Export Debug Diagnostics (Safe JSON with PII Redaction)
  const btnExportDebugLogs = document.getElementById('btnExportDebugLogs');
  if (btnExportDebugLogs) {
    btnExportDebugLogs.onclick = async () => {
      try {
        let storageDump = {};
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          try {
            storageDump = await chrome.storage.local.get(null);
          } catch (e) {
            logger.captureError('export-diagnostics', e, { action: 'storage-dump' });
          }
        }

        const diagnostics = buildDebugDiagnostics({
          version: getAppVersion(),
          types,
          settings,
          activeTypeId,
          storageDump,
          currentValues: curValues(),
          errors: logger.getErrors(),
          logs: logger.getLogs()
        });

        const result = await exportDebugDiagnostics(diagnostics);
        if (result.success) {
          morphButton(btnExportDebugLogs, 'Copied ✓', 'Check', 'success', 2000);
        } else {
          logger.error('export-diagnostics', 'Export failed', { error: result.error });
          morphButton(btnExportDebugLogs, 'Failed', 'AlertCircle', 'error', 2000);
        }
      } catch (err) {
        logger.captureError('export-diagnostics', err);
        morphButton(btnExportDebugLogs, 'Error', 'AlertCircle', 'error', 2000);
      }
    };
  }

  const btnShowShortcuts = document.getElementById('btnShowShortcuts');
  if (btnShowShortcuts) {
    btnShowShortcuts.onclick = () => {
      showShortcutsDialog();
    };
  }

  document.getElementById('btnResetAll').onclick = async () => {
    const ok = await AppDialog.confirm({
      title: 'Factory Reset',
      message: 'Reset all vetting types and configuration to factory defaults? Your custom types will be removed.',
      confirmText: 'Reset to Defaults',
      danger: true
    });
    if (ok) {
      types = defaultVettingTypes();
      activeTypeId = types[0].id;
      formValues = {};
      callingNumber = autoNumber = ''; oldForms.clear();
      itemStatus = {};
      saveTypes();
      settingsView.style.display = 'none';
      refreshTypeBar();
      renderForm();
    }
  };
}

function toggleFieldStatus(targetStatus = 'failed') {
  let active = document.activeElement;
  let row = active ? active.closest('.item-row') : null;
  if (!row) {
    row = mainForm.querySelector('.item-row');
  }
  if (!row) return;

  const btn = row.querySelector('[data-status-btn="failed"]');
  const id = row.dataset.id;
  if (!id) return;

  if (targetStatus === 'failed') {
    if (btn) {
      btn.click();
    }
  } else if (targetStatus === 'passed') {
    if (curStatus()[id] === 'failed' && btn) {
      btn.click();
    } else {
      markManual(id);
      curStatus()[id] = curStatus()[id] === 'passed' ? null : 'passed';
      const box = row.querySelector('.material-field');
      const track = row.querySelector('.mat-underline-track');
      if (box) box.classList.remove('status-failed');
      if (track) track.classList.remove('status-failed');
      if (btn) btn.classList.remove('active');
      syncForm();
    }
  }
}

/* ==========================================================================
   Keyboard Shortcuts (Screen Switcher & Actions)
   ========================================================================== */
const notesView = document.getElementById('notesView');

function returnToVettingAndSearch() {
  if (AppDialog && AppDialog.closeActive) AppDialog.closeActive();
  const activeOverlay = document.querySelector('.app-dialog-overlay');
  if (activeOverlay && activeOverlay.parentNode) {
    activeOverlay.parentNode.removeChild(activeOverlay);
  }

  if (callPadPopover && callPadPopover.style.display !== 'none') {
    closeCallPad();
  }
  if (quickSmsView && quickSmsView.style.display !== 'none') {
    quickSmsView.style.display = 'none';
    clearQuickSmsSearch();
  }
  closeNotesView();
  closeStats();
  if (settingsView && settingsView.style.display !== 'none') {
    settingsView.style.display = 'none';
  }
  if (editView && editView.style.display !== 'none') {
    closeEditView();
  }
  if (menuDropdown && menuDropdown.style.display !== 'none') {
    menuDropdown.style.display = 'none';
  }
  if (typeof closeVarFillModal === 'function') closeVarFillModal();
  if (typeof closeTemplateEditModal === 'function') closeTemplateEditModal();
  closeInfoPopover();

  // Scroll back to top if far down
  if (mainForm) {
    mainForm.scrollTop = 0;
  }
  window.scrollTo({ top: 0, left: 0 });

  typeBar?.open();
}

function showShortcutsDialog() {
  AppDialog.shortcuts(DEFAULT_KEYBOARD_SHORTCUTS, action => {
    switch (action) {
      case 'toggleNotes':
        toggleNotesView();
        break;
      case 'toggleCallpad':
        toggleCallPad();
        break;
      case 'toggleQuickSms':
        if (quickSmsView && quickSmsView.style.display !== 'none') {
          quickSmsView.style.display = 'none';
          clearQuickSmsSearch();
        } else if (quickSmsView) {
          quickSmsView.style.display = 'flex';
          renderQuickSmsList();
          setTimeout(() => {
            const searchInp = document.getElementById('smsSearchInput');
            if (searchInp) searchInp.focus();
          }, 50);
        }
        break;
      case 'toggleSettings':
        if (settingsView && settingsView.style.display !== 'none') {
          settingsView.style.display = 'none';
        } else if (settingsView) {
          settingsView.style.display = 'flex';
          renderSettingsView();
        }
        break;
      case 'copyVetting':
        doCopy();
        break;
      case 'pasteVetting': {
        const active = document.activeElement;
        if (active && active.classList && active.classList.contains('mat-input') && active.dataset.id) {
          smartPasteField(active);
        } else {
          doPasteWholeVetting();
        }
        break;
      }
      case 'passField':
        toggleFieldStatus('passed');
        break;
      case 'failField':
        toggleFieldStatus('failed');
        break;
      case 'openTypeSearch':
        returnToVettingAndSearch();
        break;
      case 'handleEscape':
        break;
      case 'showShortcuts':
        setTimeout(showShortcutsDialog, 60);
        break;
    }
  });
}

/** Whether Esc has something else to close first. Read before any other listener closes it. */
let escHasPanel = false;
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  escHasPanel = declineState !== 'closed' || menuDropdown?.style.display !== 'none' || !!document.getElementById('activeSakaPopover')
    || !!document.querySelector('.c-select.open, .type-sheet.open, .modal-card:not([style*="none"])');
}, true);

const shortcutHandlers = {
  toggleNotes: () => {
    toggleNotesView();
  },
  toggleCallpad: () => {
    toggleCallPad();
  },
  toggleQuickSms: () => {
    if (quickSmsView && quickSmsView.style.display !== 'none') {
      quickSmsView.style.display = 'none';
      clearQuickSmsSearch();
    } else if (quickSmsView) {
      quickSmsView.style.display = 'flex';
      renderQuickSmsList();
      setTimeout(() => {
        const searchInp = document.getElementById('smsSearchInput');
        if (searchInp) searchInp.focus();
      }, 50);
    }
  },
  findOrSearch: () => {
    if (quickSmsView && quickSmsView.style.display !== 'none') {
      const searchInp = document.getElementById('smsSearchInput');
      if (searchInp) {
        searchInp.focus();
        searchInp.select();
        return true;
      }
    }
    return false;
  },
  toggleSettings: () => {
    if (settingsView && settingsView.style.display !== 'none') {
      settingsView.style.display = 'none';
    } else if (settingsView) {
      settingsView.style.display = 'flex';
      renderSettingsView();
    }
  },
  passField: () => {
    toggleFieldStatus('passed');
  },
  failField: () => {
    toggleFieldStatus('failed');
  },
  handleEscape: () => {
    if (AppDialog && AppDialog.closeActive && AppDialog.closeActive()) return;
    if (callPadPopover && callPadPopover.style.display !== 'none') {
      closeCallPad();
      return;
    }
    if (quickSmsView && quickSmsView.style.display !== 'none') {
      const searchInp = document.getElementById('smsSearchInput');
      if (searchInp && searchInp.value) {
        clearQuickSmsSearch();
        return;
      }
      quickSmsView.style.display = 'none';
      clearQuickSmsSearch();
      return;
    }
    if (notesView && notesView.style.display !== 'none') {
      if (notesBox?.isOpen) notesBox.close();
      else closeNotesView();
      return;
    }
    if (!statsView.hidden) {
      closeStats();
      return;
    }
    if (settingsView && settingsView.style.display !== 'none') {
      settingsView.style.display = 'none';
      return;
    }
    if (editView && editView.style.display !== 'none') {
      closeEditView();
      return;
    }
    if (typeof closeVarFillModal === 'function') closeVarFillModal();
    if (typeof closeTemplateEditModal === 'function') closeTemplateEditModal();
    closeInfoPopover();
    if (!escHasPanel) messages.close();
  },
  copyVetting: () => {
    doCopy();
  },
  pasteVetting: async () => {
    const active = document.activeElement;
    if (active && active.classList && active.classList.contains('mat-input') && active.dataset.id) {
      await smartPasteField(active);
    } else {
      doPasteWholeVetting();
    }
  },
  openTypeSearch: () => {
    if (notesView.style.display !== 'none') notesBox?.focus();
    else returnToVettingAndSearch();
  },
  showShortcuts: () => {
    showShortcutsDialog();
  }
};
// Esc and Ctrl+F are not counted: everyone presses those for other reasons.
initShortcuts(Object.fromEntries(Object.entries(shortcutHandlers).map(([name, run]) => [name, ['handleEscape', 'findOrSearch'].includes(name) ? run : () => {
  countUse('keys');
  return run();
}])));

// Clamp the window to its minimum width on resize
let resizeClampTimer = null;
window.addEventListener('resize', () => {
  if (typeof chrome !== 'undefined' && chrome.windows && chrome.windows.getCurrent) {
    if (window.outerWidth < MIN_WINDOW_WIDTH) {
      if (resizeClampTimer) clearTimeout(resizeClampTimer);
      resizeClampTimer = setTimeout(() => {
        chrome.windows.getCurrent((w) => {
          if (w && typeof w.width === 'number' && w.width < MIN_WINDOW_WIDTH) {
            chrome.windows.update(w.id, { width: MIN_WINDOW_WIDTH });
          }
        });
      }, 50);
    }
  }
});

document.addEventListener('pointerdown', (e) => {
  const pop = document.getElementById('activeSakaPopover');
  if (pop && e.target instanceof Node && !pop.contains(e.target)) {
    if (!(e.target instanceof Element && e.target.closest('.mat-info-btn'))) {
      closeInfoPopover();
    }
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeInfoPopover();
    closeDecline(true);
  }
});

/* ==========================================================================
   Full-Canvas Notepad
   ========================================================================== */
const btnCopyNote = document.getElementById('btnCopyNote');
const noteEdited = document.getElementById('noteEdited');
let richNotepad: RichNotepad | null = null;
let notesBox: NotesBox | null = null;
let noteCopiedTimer: ReturnType<typeof setTimeout> | undefined;

const activeNote = (): NoteItem => notes.find(n => n.id === activeNoteId) ?? notes[0];

async function loadNotes() {
  notes = readNotes(await Storage.get('vpad.notes', []), uid);
  activeNoteId = await Storage.get('vpad.active_note', notes[0].id);
  activeNoteId = activeNote().id;
}

async function saveNotes() {
  clearTimeout(saveNotesTimer);
  const isSaved = await Storage.set('vpad.notes', notes) && await Storage.set('vpad.active_note', activeNoteId);
  if (isSaved) messages.clear('notes');
  else messages.show({ key: 'notes', text: 'Notes could not be saved. Copy this note to keep it', ms: 0, tone: 'warn' });
}

function saveNotesSoon() {
  clearTimeout(saveNotesTimer);
  saveNotesTimer = setTimeout(saveNotes, 180);
}

function showNoteCopied(on = false) {
  clearTimeout(noteCopiedTimer);
  btnCopyNote.innerHTML = `${renderIcon(on ? 'Check' : 'Copy', { size: 13, strokeWidth: on ? 3 : 2.2 })}<span>${on ? 'Copied' : 'Copy'}</span>`;
  btnCopyNote.disabled = isEmptyNote(activeNote());
  if (on) noteCopiedTimer = setTimeout(showNoteCopied, 1500);
}

function showNote(note: NoteItem) {
  activeNoteId = note.id;
  richNotepad?.setContent(note.html, note.text);
  noteEdited.textContent = editedLong(note.updatedAt);
  showNoteCopied();
  notesBox?.refresh();
}

function openNote(note: NoteItem) {
  showNote(note);
  void saveNotes();
  richNotepad?.focus();
}

function newNote(title = '') {
  // One empty note without a name is enough.
  const unused = title ? undefined : notes.find(n => !n.title && isEmptyNote(n));
  if (unused) return openNote(unused);
  const note: NoteItem = { id: uid(), title, text: '', html: '', updatedAt: 0 };
  notes.unshift(note);
  openNote(note);
}

function deleteNote(note: NoteItem) {
  const at = notes.indexOf(note);
  const before = activeNoteId;
  const name = noteName(note);
  notes.splice(at, 1);
  const spare = notes.length ? null : readNotes([], uid)[0];
  if (spare) notes.push(spare);
  if (note.id === before) showNote(notes[Math.min(at, notes.length - 1)]);
  else notesBox?.refresh();
  void saveNotes();
  messages.show({
    text: `${name.length > 40 ? `${name.slice(0, 40)}…` : name} deleted`, ms: 6000,
    actions: [{
      label: 'Undo',
      run: () => {
        if (spare && isEmptyNote(spare)) notes = notes.filter(n => n !== spare);
        notes.splice(at, 0, note);
        notesBox?.close();
        showNote(notes.find(n => n.id === before) ?? note);
        void saveNotes();
      }
    }]
  });
}

async function copyNote() {
  const note = activeNote();
  if (isEmptyNote(note)) return;
  if (await writeDualClipboard(htmlForCopy(note.html), note.text)) showNoteCopied(true);
  else showBanner('Could not copy. Try again', null, null, 3000, 'error');
}

function initNotes() {
  notesBox = new NotesBox(document.getElementById('notesBox'), {
    notes: () => notes,
    current: activeNote,
    open: openNote,
    create: newNote,
    rename: (note, name) => {
      note.title = name;
      void saveNotes();
    },
    remove: deleteNote
  });
  document.getElementById('btnBackNotes').onclick = closeNotesView;
  document.getElementById('btnNewNote').onclick = () => {
    notesBox.close();
    newNote();
  };
  btnCopyNote.onclick = copyNote;
}

function openNotesView() {
  countUse('notepad');
  notesView.style.display = 'flex';
  document.body.classList.add('notes-open');
  quickBook.setAttribute('aria-pressed', 'true');
  richNotepad ??= new RichNotepad({
    mountElement: document.getElementById('noteQuillMount'),
    buttons: document.getElementById('noteFormats'),
    onChange: ({ html, text }) => {
      Object.assign(activeNote(), { html, text, updatedAt: Date.now() });
      noteEdited.textContent = editedLong(Date.now());
      showNoteCopied();
      notesBox?.showName();
      saveNotesSoon();
    }
  });
  showNote(activeNote());
  richNotepad.focus();
}

function closeNotesView() {
  notesBox?.close();
  notesView.style.display = 'none';
  document.body.classList.remove('notes-open');
  quickBook.setAttribute('aria-pressed', 'false');
}

function toggleNotesView() {
  if (notesView.style.display !== 'none') closeNotesView();
  else openNotesView();
}

/* ==========================================================================
   Initialization
   ========================================================================== */
/** 32: the Paybill Reversal type learns the PAYBILL variable its SMS template now uses. */
const CURRENT_CONFIG_VERSION = 32;

function syncVettingTypesWithDefaults(userTypes: VettingType[]): { types: VettingType[]; modified: boolean } {
  const defaults = defaultVettingTypes();
  let modified = false;

  const result = userTypes.map(uType => {
    const dType = defaults.find(d => d.id === uType.id);
    if (!dType) return uType;

    const allUserFields = [...(uType.required || []), ...(uType.optional || [])];
    const userFieldMap = new Map(allUserFields.map(f => [f.id, f]));

    for (const dField of [...(dType.required || []), ...(dType.optional || [])]) {
      const uField = userFieldMap.get(dField.id);
      if (uField) {
        if (dField.attachTo && uField.attachTo !== dField.attachTo) {
          uField.attachTo = dField.attachTo;
          modified = true;
        }
        if (dField.compactChip && !uField.compactChip) {
          uField.compactChip = dField.compactChip;
          modified = true;
        }
        if (dField.violationAdvice && !uField.violationAdvice) {
          uField.violationAdvice = dField.violationAdvice;
          modified = true;
        }
        if (dField.role && !uField.role) {
          uField.role = dField.role;
          modified = true;
        }
        if (dField.itemType && !uField.itemType) {
          uField.itemType = dField.itemType;
          modified = true;
        }
      } else if (dField.compactChip) {
        if (!Array.isArray(uType.optional)) uType.optional = [];
        uType.optional.push({ ...dField });
        userFieldMap.set(dField.id, dField);
        modified = true;
      }
    }

    return uType;
  });

  return { types: result, modified };
}

/** Upgrades first: it knows where new fields go, while the sync adds what is still missing at the end. */
function upToDate(saved: VettingType[], version: number): { types: VettingType[]; modified: boolean } {
  if (version < CURRENT_CONFIG_VERSION) upgradeTypes(saved, defaultVettingTypes(), version);
  if (version < defaultConfig.typeOrderSince) sortTypes(saved, defaultVettingTypes());
  return syncVettingTypesWithDefaults(saved);
}

async function init() {
  logger.initGlobalHandlers();
  initIcons();
  document.getElementById('appBuild')?.replaceChildren(`Version ${getBuildName()}`);

  const loadedTypes = await Storage.get('vpad.types', null);
  const savedConfigVer = await Storage.get('vpad.config_version', 0);

  if (Array.isArray(loadedTypes) && loadedTypes.length > 0) {
    const { types: synced, modified } = upToDate(loadedTypes, savedConfigVer);
    types = synced;
    if (modified || savedConfigVer < CURRENT_CONFIG_VERSION) {
      await Storage.set('vpad.types', types);
      await Storage.set('vpad.config_version', CURRENT_CONFIG_VERSION);
    }
  } else {
    types = defaultVettingTypes();
    await Storage.set('vpad.types', types);
    await Storage.set('vpad.config_version', CURRENT_CONFIG_VERSION);
  }

  const loadedSettings = await Storage.get('vpad.settings', null);
  if (loadedSettings) settings = Object.assign(settings, loadedSettings);

  await loadNotes();
  initNotes();

  activeTypeId = await Storage.get('vpad.active', null);
  if (!activeTypeId || activeTypeId === 'undecided' || !types.some(t => t.id === activeTypeId)) {
    activeTypeId = types[0] ? types[0].id : null;
  }

  applyTheme(settings.theme || 'auto');
  initTypeBar();
  renderForm();
  await initCallPad();
  await initQuickNotes();
  initStats();
  initMenu();
  await loadQuickTemplates();



  initQuickSmsSearch();
  document.querySelectorAll<HTMLElement>('.view-sub').forEach(v => {
    v.scrollLeft = 0;
    v.addEventListener('scroll', () => {
      if (v.scrollLeft !== 0) v.scrollLeft = 0;
    });
  });

  clearCallpadOnClear = Boolean(await Storage.get('vpad.clear_callpad_on_clear', false));
  await checkClipboardForVetting();
  await watchView360();
}

init();

