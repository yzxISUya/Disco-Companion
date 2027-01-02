import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { detectDiscoGameDir } from './gameDiscovery';
import type { AppSettings, ChatSession, GlossaryEntry, ReasoningEffort } from './types';

const VALID_REASONING_EFFORTS = new Set<ReasoningEffort>(['', 'none', 'low', 'medium', 'high']);

function parseOptionalNumber(
  value: unknown,
  min: number,
  max: number,
  roundInt = false,
): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  const clamped = Math.min(max, Math.max(min, num));
  return roundInt ? Math.round(clamped) : Math.round(clamped * 1000) / 1000;
}

function parseReasoningEffort(value: unknown): ReasoningEffort {
  if (typeof value === 'string' && VALID_REASONING_EFFORTS.has(value as ReasoningEffort)) {
    return value as ReasoningEffort;
  }
  return '';
}

function readEnvFallbackApiKey(): string {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY.trim();
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();

  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '..', '.env'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, 'utf-8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        if ((key === 'DEEPSEEK_API_KEY' || key === 'OPENAI_API_KEY') && val) {
          return val;
        }
      }
    } catch {
      // Ignore unreadable env file
    }
  }
  return '';
}

export function getDefaultSaveDir(): string {
  return path.join(os.homedir(), 'AppData', 'LocalLow', 'ZAUM Studio', 'Disco Elysium', 'SaveGames');
}

export function getDefaultSettings(): AppSettings {
  return {
    apiBaseUrl: 'https://api.deepseek.com/v1',
    apiKey: readEnvFallbackApiKey(),
    model: 'deepseek-flash',
    temperature: null,
    topP: null,
    frequencyPenalty: null,
    presencePenalty: null,
    maxTokens: null,
    reasoningEffort: '',
    hotkey: 'Alt+D',
    theme: 'disco',
    chatMode: 'history',
    bgAlpha: 0.72,
    fontSize: 14,
    windowSizeMode: 'default',
    customWindowWidth: 450,
    customWindowHeight: 760,
    port: 17890,
    spoilerMode: 'moderate',
    customSystemPrompt: '',
    showEnglish: true,
    glossaryHighlight: false,
    saveDir: getDefaultSaveDir(),
    gameDir: detectDiscoGameDir(),
  };
}

export class SettingsStore {
  private readonly settingsPath: string;
  private readonly glossaryPath: string;
  private readonly sessionsPath: string;
  private settings: AppSettings;
  private glossary: GlossaryEntry[];
  private sessions: ChatSession[];

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.settingsPath = path.join(userData, 'settings.json');
    this.glossaryPath = path.join(userData, 'glossary.json');
    this.sessionsPath = path.join(userData, 'sessions.json');
    this.settings = this.loadSettings();
    this.glossary = this.loadGlossary();
    this.sessions = this.loadSessions();
  }

  private loadSettings(): AppSettings {
    const defaults = getDefaultSettings();
    try {
      if (!fs.existsSync(this.settingsPath)) return defaults;
      const parsed = JSON.parse(fs.readFileSync(this.settingsPath, 'utf-8')) as Partial<AppSettings>;
      return {
        ...defaults,
        ...parsed,
        theme: parsed.theme === 'mono' ? 'mono' : 'disco',
        chatMode: parsed.chatMode === 'minimal' ? 'minimal' : 'history',
        bgAlpha:
          typeof parsed.bgAlpha === 'number'
            ? Math.min(1, Math.max(0, parsed.bgAlpha))
            : defaults.bgAlpha,
        fontSize:
          typeof parsed.fontSize === 'number'
            ? Math.min(22, Math.max(11, Math.round(parsed.fontSize)))
            : defaults.fontSize,
        windowSizeMode: parsed.windowSizeMode === 'custom' ? 'custom' : 'default',
        customWindowWidth:
          typeof parsed.customWindowWidth === 'number'
            ? Math.min(1400, Math.max(360, Math.round(parsed.customWindowWidth)))
            : defaults.customWindowWidth,
        customWindowHeight:
          typeof parsed.customWindowHeight === 'number'
            ? Math.min(1400, Math.max(460, Math.round(parsed.customWindowHeight)))
            : defaults.customWindowHeight,
        spoilerMode:
          parsed.spoilerMode === 'strict' || parsed.spoilerMode === 'custom'
            ? parsed.spoilerMode
            : 'moderate',
        customSystemPrompt:
          typeof parsed.customSystemPrompt === 'string' ? parsed.customSystemPrompt : '',
        glossaryHighlight:
          typeof parsed.glossaryHighlight === 'boolean'
            ? parsed.glossaryHighlight
            : defaults.glossaryHighlight,
        temperature: parseOptionalNumber(parsed.temperature, 0, 2),
        topP: parseOptionalNumber(parsed.topP, 0, 1),
        frequencyPenalty: parseOptionalNumber(parsed.frequencyPenalty, -2, 2),
        presencePenalty: parseOptionalNumber(parsed.presencePenalty, -2, 2),
        maxTokens: parseOptionalNumber(parsed.maxTokens, 64, 131072, true),
        reasoningEffort: parseReasoningEffort(parsed.reasoningEffort),
        apiKey: parsed.apiKey?.trim() || defaults.apiKey,
        saveDir: parsed.saveDir?.trim() || defaults.saveDir,
        gameDir: parsed.gameDir?.trim() || defaults.gameDir,
      };
    } catch {
      return defaults;
    }
  }

  private loadGlossary(): GlossaryEntry[] {
    try {
      if (!fs.existsSync(this.glossaryPath)) return [];
      const parsed = JSON.parse(fs.readFileSync(this.glossaryPath, 'utf-8'));
      return Array.isArray(parsed) ? (parsed as GlossaryEntry[]) : [];
    } catch {
      return [];
    }
  }

  private loadSessions(): ChatSession[] {
    try {
      if (!fs.existsSync(this.sessionsPath)) return [];
      const parsed = JSON.parse(fs.readFileSync(this.sessionsPath, 'utf-8'));
      if (!Array.isArray(parsed)) return [];
      // Normalize any interrupted streaming flags from previous app exit
      return (parsed as ChatSession[])
        .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages))
        .map((s) => ({
          ...s,
          messages: s.messages.map((m) => ({ ...m, isStreaming: false })),
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = {
      ...this.settings,
      ...patch,
    };
    this.settings = {
      ...merged,
      temperature: parseOptionalNumber(merged.temperature, 0, 2),
      topP: parseOptionalNumber(merged.topP, 0, 1),
      frequencyPenalty: parseOptionalNumber(merged.frequencyPenalty, -2, 2),
      presencePenalty: parseOptionalNumber(merged.presencePenalty, -2, 2),
      maxTokens: parseOptionalNumber(merged.maxTokens, 64, 131072, true),
      reasoningEffort: parseReasoningEffort(merged.reasoningEffort),
    };
    this.persistJson(this.settingsPath, this.settings);
    return this.getSettings();
  }

  getGlossary(): GlossaryEntry[] {
    return [...this.glossary];
  }

  upsertGlossaryEntry(
    entry: Omit<GlossaryEntry, 'id' | 'updatedAt'> & { id?: string },
  ): GlossaryEntry[] {
    const now = Date.now();
    const normalizedTerm = entry.term.trim();
    if (!normalizedTerm) return this.getGlossary();

    const existingIdx = this.glossary.findIndex(
      (g) => (entry.id && g.id === entry.id) || g.term.toLowerCase() === normalizedTerm.toLowerCase(),
    );

    const record: GlossaryEntry = {
      id:
        existingIdx >= 0
          ? this.glossary[existingIdx].id
          : `term_${now}_${Math.random().toString(36).slice(2, 7)}`,
      term: normalizedTerm,
      category: entry.category,
      summary: entry.summary.trim(),
      sourceLine: entry.sourceLine,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      this.glossary[existingIdx] = record;
    } else {
      this.glossary.unshift(record);
    }
    this.persistJson(this.glossaryPath, this.glossary);
    return this.getGlossary();
  }

  deleteGlossaryEntry(id: string): GlossaryEntry[] {
    this.glossary = this.glossary.filter((g) => g.id !== id);
    this.persistJson(this.glossaryPath, this.glossary);
    return this.getGlossary();
  }

  getSessions(): ChatSession[] {
    return this.sessions.map((s) => ({ ...s, messages: [...s.messages] }));
  }

  saveSession(session: ChatSession): ChatSession[] {
    const clean: ChatSession = {
      ...session,
      messages: session.messages.map((m) => ({ ...m, isStreaming: false })),
    };
    const idx = this.sessions.findIndex((s) => s.id === clean.id);
    if (idx >= 0) {
      this.sessions[idx] = clean;
    } else {
      this.sessions.unshift(clean);
    }
    this.sessions.sort((a, b) => b.updatedAt - a.updatedAt);
    if (this.sessions.length > 100) {
      this.sessions = this.sessions.slice(0, 100);
    }
    this.persistJson(this.sessionsPath, this.sessions);
    return this.getSessions();
  }

  deleteSession(id: string): ChatSession[] {
    this.sessions = this.sessions.filter((s) => s.id !== id);
    this.persistJson(this.sessionsPath, this.sessions);
    return this.getSessions();
  }

  private persistJson(filePath: string, data: unknown): void {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch {
      // Ignore transient write errors
    }
  }
}
