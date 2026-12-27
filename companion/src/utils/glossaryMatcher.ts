import type { GlossaryEntry } from '../../electron/types';

export interface GlossaryTextSegment {
  text: string;
  entry?: GlossaryEntry;
}

export interface CompiledGlossaryMatcher {
  regex: RegExp;
  lookup: Map<string, GlossaryEntry>;
}

const ASCII_WORD_RE = /^[A-Za-z0-9][A-Za-z0-9 _'-]*[A-Za-z0-9]$/;
const ASCII_CHAR_RE = /[A-Za-z0-9_]/;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts searchable aliases from a glossary term string.
 * Examples:
 *  - "道德国际（Moralintern）" -> ["道德国际（Moralintern）", "道德国际", "Moralintern"]
 *  - "灰域 / Pale" -> ["灰域 / Pale", "灰域", "Pale"]
 */
export function extractTermAliases(term: string): string[] {
  const raw = term.trim();
  if (!raw) return [];

  const candidates = new Set<string>();
  candidates.add(raw);

  // Extract parenthetical aliases (Chinese & ASCII parentheses)
  const parenRegex = /[（(]([^）)]+)[）)]/g;
  let m: RegExpExecArray | null;
  while ((m = parenRegex.exec(raw)) !== null) {
    const inner = m[1].trim();
    if (inner) candidates.add(inner);
  }

  // Also strip parenthetical notes to get base term
  const stripped = raw.replace(/[（(][^）)]*[）)]/g, ' ').trim();
  if (stripped) candidates.add(stripped);

  // Split by common alias delimiters (/ ／ | 、)
  for (const base of Array.from(candidates)) {
    const parts = base.split(/[/／|、]+/);
    for (const part of parts) {
      const cleaned = part.trim();
      if (cleaned) candidates.add(cleaned);
    }
  }

  // Require at least 2 characters to avoid noisy single-character false matches
  return Array.from(candidates).filter((c) => c.length >= 2);
}

/**
 * Compiles all glossary entries into a single longest-first RegExp matcher.
 */
export function compileGlossaryMatcher(entries: GlossaryEntry[]): CompiledGlossaryMatcher | null {
  if (!entries || entries.length === 0) return null;

  const lookup = new Map<string, GlossaryEntry>();
  const aliases: string[] = [];

  for (const entry of entries) {
    for (const alias of extractTermAliases(entry.term)) {
      const key = alias.toLowerCase();
      if (!lookup.has(key)) {
        lookup.set(key, entry);
        aliases.push(alias);
      }
    }
  }

  if (aliases.length === 0) return null;

  // Match longer terms first (e.g. "瑞瓦肖公社" before "瑞瓦肖")
  aliases.sort((a, b) => b.length - a.length);

  const pattern = aliases.map(escapeRegExp).join('|');
  return {
    regex: new RegExp(pattern, 'gi'),
    lookup,
  };
}

/**
 * Splits a plain text string into normal text and matched glossary segments.
 * Pure ASCII aliases require non-alphanumeric boundaries to avoid partial word false positives
 * (e.g. "Pale" will not match inside "impaled").
 */
export function segmentTextByGlossary(
  text: string,
  matcher: CompiledGlossaryMatcher | null,
): GlossaryTextSegment[] {
  if (!text || !matcher) {
    return text ? [{ text }] : [];
  }

  const { regex, lookup } = matcher;
  regex.lastIndex = 0;

  const segments: GlossaryTextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const matchedText = match[0];
    if (!matchedText) {
      regex.lastIndex += 1;
      continue;
    }

    const start = match.index;
    const end = start + matchedText.length;

    // Guard ASCII-only aliases with word boundaries so "Pale" doesn't hit "impaled"
    if (ASCII_WORD_RE.test(matchedText)) {
      const prevChar = start > 0 ? text[start - 1] : '';
      const nextChar = end < text.length ? text[end] : '';
      if (ASCII_CHAR_RE.test(prevChar) || ASCII_CHAR_RE.test(nextChar)) {
        continue;
      }
    }

    const entry = lookup.get(matchedText.toLowerCase());
    if (!entry) continue;

    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start) });
    }
    segments.push({ text: matchedText, entry });
    lastIndex = end;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ text }];
}

/**
 * Strips common Markdown syntax when pre-filling glossary notes from AI responses.
 */
export function stripMarkdownForNote(md: string, maxLen = 280): string {
  const cleaned = md
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ''))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '· ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}
