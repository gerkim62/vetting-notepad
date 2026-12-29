import type { QuickSmsTemplate } from '../types/index.js';

const ENDING = /\s*(?:Thank you for choosing Safaricom|Safaricom|Thank you)\.?\s*$/;
const withoutEnding = (text: string): string => text.replace(ENDING, '');

/** A default template as it is saved: without its earlier wordings. */
export function freshTemplate({ was: _was, titleWas: _titleWas, replaces: _replaces, ...template }: QuickSmsTemplate): QuickSmsTemplate {
  return template;
}

/**
 * Gives saved templates the wording their default has now, and drops the ones that another took the place of.
 * A template the user has reworded is left alone.
 * Returns whether anything was changed.
 */
export function updateTemplates(saved: QuickSmsTemplate[], defaults: QuickSmsTemplate[]): boolean {
  let changed = false;
  for (const template of saved) {
    const now = defaults.find(d => d.id === template.id);
    if (!now) continue;
    const known = [now.text, ...(now.was ?? [])].map(withoutEnding);
    if (template.text !== now.text && ENDING.test(template.text) && known.includes(withoutEnding(template.text))) {
      template.text = now.text;
      changed = true;
    }
    if (now.titleWas?.includes(template.title)) {
      template.title = now.title;
      changed = true;
    }
  }
  for (const { replaces } of defaults) {
    const at = replaces ? saved.findIndex(s => s.id === replaces.id && withoutEnding(s.text) === withoutEnding(replaces.text)) : -1;
    if (at < 0) continue;
    saved.splice(at, 1);
    changed = true;
  }
  return changed;
}
