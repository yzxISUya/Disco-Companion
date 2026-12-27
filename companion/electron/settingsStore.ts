import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import type { AppSettings, GlossaryEntry } from './types';

function readEnvFallbackApiKey(): string {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY.trim();
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();

  // Check optional local .env files without requiring dotenv package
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
    model: 'deepseek-chat',
    hotkey: 'Alt+D',
    theme: 'tape',
    bgAlpha: 0.62,
    opacity: 1,
    port: 17890,
    spoilerMode: 'moderate',
    showEnglish: true,
    saveDir: getDefaultSaveDir(),
  };
}

export class SettingsStore {
  private readonly settingsPath: string;
  private readonly glossaryPath: string;
  private settings: AppSettings;
  private glossary: GlossaryEntry[];

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.settingsPath = path.join(userData, 'settings.json');
    this.glossaryPath = path.join(userData, 'glossary.json');
    this.settings = this.loadSettings();
    this.glossary = this.loadGlossary();
  }

  private loadSettings(): AppSettings {
    const defaults = getDefaultSettings();
    try {
      if (!fs.existsSync(this.settingsPath)) return defaults;
      const parsed = JSON.parse(fs.readFileSync(this.settingsPath, 'utf-8')) as Partial<AppSettings>;
      return {
        ...defaults,
        ...parsed,
        theme: parsed.theme === 'mono' || parsed.theme === 'casefile' || parsed.theme === 'tape' ? parsed.theme : defaults.theme,
        bgAlpha: typeof parsed.bgAlpha === 'number' ? Math.min(0.95, Math.max(0.08, parsed.bgAlpha)) : defaults.bgAlpha,
        apiKey: parsed.apiKey?.trim() || defaults.apiKey,
        saveDir: parsed.saveDir?.trim() || defaults.saveDir,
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

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.settings = {
      ...this.settings,
      ...patch,
    };
    this.persistJson(this.settingsPath, this.settings);
    return this.getSettings();
  }

  getGlossary(): GlossaryEntry[] {
    return [...this.glossary];
  }

  upsertGlossaryEntry(entry: Omit<GlossaryEntry, 'id' | 'updatedAt'> & { id?: string }): GlossaryEntry[] {
    const now = Date.now();
    const normalizedTerm = entry.term.trim();
    if (!normalizedTerm) return this.getGlossary();

    const existingIdx = this.glossary.findIndex(
      (g) => (entry.id && g.id === entry.id) || g.term.toLowerCase() === normalizedTerm.toLowerCase(),
    );

    const record: GlossaryEntry = {
      id: existingIdx >= 0 ? this.glossary[existingIdx].id : `term_${now}_${Math.random().toString(36).slice(2, 7)}`,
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

  private persistJson(filePath: string, data: unknown): void {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch {
      // Ignore transient write errors
    }
  }
}
