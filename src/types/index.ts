export type VettingFieldRole = 'identifier' | 'primary' | 'secondary' | 'action' | 'policy';

export interface VettingField {
  id: string;
  label: string;
  len?: number;
  info?: string;
  v360?: string;
  mpesaTxn?: string;
  article?: string;
  defaultValue?: string;
  omitDefault?: boolean;
  excludeFromCount?: boolean;
  multiline?: boolean;
  maxLines?: number;
  group?: string;
  groupMin?: number;
  violationAdvice?: string;
  itemType?: 'input' | 'policy' | 'action';
  role?: VettingFieldRole;
  isVetting?: boolean;
  compactChip?: boolean;
  attachTo?: string;
  groupLabel?: string;
  templateVar?: string;
  actionText?: string;
  negationText?: string;
  /** Other accepted lengths, such as a 7 digit ID number. */
  lenAlt?: number[];
  /** A phone number: the length guide follows its first characters, and only digits are kept. */
  phone?: boolean;
  /** What the field holds, used to stop a wrong paste. */
  kind?: 'id' | 'year' | 'serial' | 'money' | 'name' | 'txn';
  /** The number the customer is calling from. It is the same in every vetting type. */
  caller?: boolean;
  /** Listed with the required fields, but may be left empty. */
  notRequired?: boolean;
  /** Belongs to someone other than the customer open in View 360, so it is never filled or checked from there. */
  v360PasteOnly?: boolean;
  /** Config version that added or last corrected this entry. */
  since?: number;
  /** Label used in copied notes. */
  short?: string;
  /** Policy only: the top line of the copied note when this rule stops the vetting. */
  noteText?: string;
  /** Policy only: a few words shown when the pointer rests on this reason. Without it, `info` is shown. */
  tip?: string;
  /**
   * Policy only: the rule is about a call from a line other than the one being vetted, so it is not offered
   * while `attachTo` holds the same number as the field named here.
   */
  onlyWhenDifferent?: string;
  /** Earlier wordings of `noteText`. They are updated in saved settings, and still read in old notes. */
  noteWas?: string[];
  /** Earlier wordings of `info`. They are updated in saved settings, but never when the user wrote their own. */
  infoWas?: string[];
  /** Earlier labels. They are renamed in saved settings, and still read in old notes. */
  was?: string[];
}

export interface VettingOutcome {
  id: string;
  label: string;
  line1Text: string;
  isDefault?: boolean;
}

export interface VettingDiyAction {
  id: string;
  label: string;
  adviceText: string;
  smsId?: string;
  /** The version that linked the SMS, so that saved buttons get it once. */
  smsSince?: number;
  /** SMS that were linked before. Saved buttons that still link one get the SMS of now. */
  smsWas?: string[];
  /** Earlier wordings of the label and the note. Saved ones that still say this get the new wording. */
  was?: string[];
  varMap?: Record<string, string>;
  since?: number;
}

/** Shows saved contacts and an SMS in place of the questions. The names are those of the SMS template's blanks. */
export interface ContactSmsSettings {
  sms: string;
  /** The SMS without a transaction code: only who to contact. */
  smsNoCode?: string;
  /** Says what the saved list is for while it is empty. */
  about?: string;
  name: string;
  phone: string;
  code: string;
  /** The paybill number. Its bracket in the template disappears when the SMS is not to carry it. */
  paybill?: string;
}

export interface VettingType {
  id: string;
  name: string;
  copyTitle?: string;
  contacts?: ContactSmsSettings;
  /** Name used in copied notes. */
  shortName?: string;
  /** What was done after the customer passed, for the copied note. */
  passedNote?: string;
  article?: string;
  minSecondary?: number;
  /** Failed secondary questions after which vetting stops (default 5). */
  maxSecondary?: number;
  required: VettingField[];
  optional: VettingField[];
  comments?: string[];
  diyActions?: VettingDiyAction[];
  outcomes?: VettingOutcome[];
  isCustom?: boolean;
  since?: number;
  /** Config version that last changed the order of the secondary questions. */
  orderSince?: number;
  /** The same for the self-service buttons. */
  diyOrderSince?: number;
  /** The same for the reasons to decline. */
  reasonOrderSince?: number;
  /** Ready-made comments that were reworded. The user's own comments are not touched. */
  commentEdits?: { from: string; to: string }[];
  /** Fields, outcomes and self-service actions taken out of this type, with the config version that did so. */
  retired?: { id: string; since: number }[];
}

export interface AppSettings {
  theme: string;
  autoClear: number;
}

export interface NoteItem {
  id: string;
  title: string;
  text: string;
  html: string;
  updatedAt: number;
}

export interface ShortcutItem {
  keys: string[];
  desc: string;
  action?: string;
}

export interface ShortcutGroup {
  category: string;
  items: ShortcutItem[];
}

export interface ShortcutHandlers {
  toggleNotes?: () => void;
  toggleCallpad?: () => void;
  toggleQuickSms?: () => void;
  toggleSettings?: () => void;
  handleEscape?: () => void;
  copyVetting?: () => void;
  pasteVetting?: () => void;
  openTypeSearch?: () => void;
  findOrSearch?: () => boolean | void;
  showShortcuts?: () => void;
  passField?: () => void;
  failField?: () => void;
}

export interface QuickSmsTemplate {
  id: string;
  title: string;
  text: string;
  unpinnedVars?: string[];
  version?: number;
  /** Earlier texts and titles. Saved templates that still say this get the new one. */
  was?: string[];
  titleWas?: string[];
  /** A default that this one took the place of, with its text. */
  replaces?: { id: string; text: string };
}

/** A DIY guide in the Quick notes window: its SMS template, and the note for each way it was given. */
export interface QuickGuide {
  title: string;
  sms: string;
  educated: string;
  sent: string;
  /** Details typed for the SMS, by the names they have in the template. Never saved. */
  ask?: { number: string; code: string; codeLength: number };
}

/** The line of a vetting, which is offered from View 360 while it is empty. By field id, in the config. */
export interface LineOffer {
  /** The calling number is never the line this is about. */
  notCaller?: boolean;
  /** The type to offer when the calling number is typed here, or is the one that is open in View 360. */
  ownLine?: { type: string; label: string; tip: string };
}

export interface QuickNotesConfig {
  /** The notes with this id are also right beside the button, one click away. */
  beside?: string;
  /** The choices at the top, which are added to every note. `start` is 'sent', 'educated' or ''. */
  extras: { id: string; name: string; start: string }[];
  /** `label` is what the button says when the whole note is too long for it. */
  /** `without` names the choices at the top that this note never mentions, by their ids. */
  /** `id` and `name` are for My stats, where notes with the same id are told apart by their `sla`. */
  notes: { id: string; name: string; text: string; label?: string; sla?: string; without?: string[] }[];
  /** The guides under their headings. */
  groups: { title: string; guides: QuickGuide[] }[];
}

export interface QuickInteractionTemplate {
  id: string;
  title: string;
  text: string;
  unpinnedVars?: string[];
}

export interface ExportPayload {
  /** Version of the saved types. Missing in older files. */
  configVersion?: number;
  app: string;
  version: number;
  appVersion: string;
  exportedAt: string;
  types: VettingType[];
  settings: AppSettings;
  savedComments: string[];
  activeTypeId: string | null;
  quickSmsTemplates?: QuickSmsTemplate[];
  quickInteractionTemplates?: QuickInteractionTemplate[];
  /** Saved contacts by type id. */
  contacts?: Record<string, unknown>;
}
