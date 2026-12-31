/**
 * Core Shared Utilities
 * Centralized utility helpers to eliminate duplicate implementations across modules.
 * Direct npm DOMPurify import without vendoring.
 */

import DOMPurify from 'dompurify';
import { logger } from './logger.js';
import manifest from '../manifest.json';

/**
 * Retrieves the dynamic extension version from the Chrome manifest without hardcoding.
 */
export function getAppVersion(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    try {
      const runtimeManifest = chrome.runtime.getManifest();
      if (runtimeManifest?.version) return runtimeManifest.version;
    } catch (err) {
      logger.captureError('utils', err, { action: 'getAppVersion' });
    }
  }
  return manifest.version;
}

/** The version with its build number, such as "4.2.0 (build 1225.0840)". */
export function getBuildName(): string {
  return globalThis.chrome?.runtime?.getManifest?.().version_name ?? getAppVersion();
}

/**
 * Escapes HTML special characters to prevent XSS in text and attributes.
 */
export function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** How many SMS a text is sent as. */
export const smsCount = (text: string): number => (text.length <= 160 ? Number(text.length > 0) : Math.ceil(text.length / 153));

/**
 * Escapes characters that have special meaning in regular expressions.
 */
export function escapeRegExp(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Sanitizes rich HTML markup using direct npm DOMPurify.
 */
/** Takes one template variable out, with the bracket it sits in when it has one of its own. */
export function dropVar(text: string, name: string): string {
  const token = `\\{${escapeRegExp(name)}\\}`;
  return text
    .replace(new RegExp(`\\s*\\([^()]*${token}[^()]*\\)`, 'gi'), '')
    .replace(new RegExp(token, 'gi'), '');
}

/**
 * Takes out any variable nothing filled in. A message goes to a customer, so a leftover
 * {PAYBILL} must never be sent as it stands: a template can gain a variable that the saved
 * settings do not know yet, and the only safe reading of one is that it was not wanted.
 */
export function dropUnknownVars(text: string): string {
  return text
    .replace(/\s*\([^()]*\{[^{}]+\}[^()]*\)/g, '')
    .replace(/\{[^{}]+\}/g, '')
    .replace(/ {2,}/g, ' ');
}

export function sanitizeHtml(dirty: unknown): string {
  if (dirty === null || dirty === undefined) return '';
  if (DOMPurify?.sanitize) {
    return DOMPurify.sanitize(String(dirty));
  }
  return escapeHtml(dirty);
}

/**
 * Generates a random alphanumeric unique ID.
 */
export function uid(len = 6): string {
  let s = '';
  while (s.length < len) {
    s += Math.random().toString(36).slice(2);
  }
  return s.slice(0, len);
}

/**
 * Creates a debounced function that delays invoking fn until after wait milliseconds.
 */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait = 200): (...args: A) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  return function (...args: A): void {
    if (timeout !== null) clearTimeout(timeout);
    timeout = setTimeout(() => {
      fn(...args);
    }, wait);
  };
}

/**
 * Safely redacts sensitive customer PII for debug exports while preserving length info.
 */
export function sanitizeRedacted(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (s.length === 0) return '';
  return `[REDACTED len=${s.length}]`;
}
