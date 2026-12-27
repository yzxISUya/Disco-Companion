import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type { SaveProgress } from './types';

const AREA_LABELS: Record<string, string> = {
  'Martinaise-ext': '马丁内斯室外',
  'Whirling-in-Rags': '褴褛飞旋旅社',
  'WhirlingF1': '褴褛飞旋一楼',
  'WhirlingF2': '褴褛飞旋二楼',
  'WhirlingF3': '褴褛飞旋三楼',
  'Bookstore': '犯罪、浪漫与奇幻书店',
  'Frittte': '弗利特小卖部',
  'Pawnshop': '当铺',
  'Harbour': '马丁内斯港口',
  'Doormaker': '诅咒商业区',
  'Capeside': '海角公寓',
  'FishingVillage': '渔村',
  'Church': '废弃教堂',
  'Feld': '菲尔德大楼',
};

const SKILL_LABELS: Record<string, string> = {
  logic: '逻辑思维',
  encyclopedia: '百科全书',
  rhetoric: '修辞学',
  drama: '故弄玄虚',
  conceptualization: '概念化',
  visualCalculus: '能工巧匠/视觉演算',
  volition: '意志力',
  inlandEmpire: '内陆帝国',
  empathy: '同理心',
  authority: '权威',
  espritDeCorps: '同舟共济',
  suggestion: '通情达理',
  endurance: '强身健体',
  painThreshold: '钢筋铁骨',
  physicalInstrument: '标新立异/强健体魄',
  electrochemistry: '食髓知味',
  shivers: '天人感应',
  halfLight: '平心静气',
  handEyeCoordination: '手眼协调',
  perception: '五感发达',
  reactionSpeed: '反应速度',
  savoirFaire: '鬼斧神工',
  interfacing: '能工巧匠/接口',
  composure: '见微知著',
};

function mapAreaLabel(areaId: string): string {
  if (!areaId) return '未知区域';
  if (AREA_LABELS[areaId]) return AREA_LABELS[areaId];
  for (const [prefix, label] of Object.entries(AREA_LABELS)) {
    if (areaId.toLowerCase().includes(prefix.toLowerCase())) {
      return `${label} (${areaId})`;
    }
  }
  return areaId;
}

function formatClock(dayMinutes: number): string {
  const safe = Math.max(0, Math.floor(dayMinutes || 0));
  const hh = Math.floor(safe / 60) % 24;
  const mm = safe % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseSaveZip(zipPath: string): SaveProgress | null {
  try {
    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries();
    const firstEntry = entries.find((e) => e.entryName.endsWith('.1st.ntwtf.json'));
    const secondEntry = entries.find((e) => e.entryName.endsWith('.2nd.ntwtf.json'));
    if (!firstEntry || !secondEntry) return null;

    const d1 = JSON.parse(firstEntry.getData().toString('utf-8')) as Record<string, any>;
    const d2 = JSON.parse(secondEntry.getData().toString('utf-8')) as Record<string, any>;

    const areaId = String(d1.areaId ?? '');
    const isKimInParty = Boolean(d1.partyState?.isKimInParty);

    const timeObj = d2.sunshineClockTimeHolder?.time ?? {};
    const day = Number(timeObj.dayCounter ?? 1);
    const dayMinutes = Number(timeObj.dayMinutes ?? 480);

    const jt = d2.aquiredJournalTasks ?? {};
    const acquisitions = (jt.TaskAquisitions ?? {}) as Record<string, unknown>;
    const resolutions = (jt.TaskResolutions ?? {}) as Record<string, unknown>;

    const activeTasks: string[] = [];
    let completedTaskCount = 0;
    for (const taskKey of Object.keys(acquisitions)) {
      if (resolutions[taskKey]) {
        completedTaskCount += 1;
      } else {
        activeTasks.push(taskKey.replace(/^TASK\./i, ''));
      }
    }

    const thoughtList = (d2.thoughtCabinetState?.thoughtListState ?? []) as Array<{
      name?: string;
      state?: string;
    }>;
    const activeThoughts = thoughtList
      .filter((t) => t.name && t.state && t.state !== 'UNKNOWN')
      .map((t) => `${t.name} (${t.state})`);

    const cs = (d2.characterSheet ?? {}) as Record<string, { value?: number }>;
    const topSkills = Object.entries(SKILL_LABELS)
      .map(([key, name]) => ({
        key,
        name,
        value: Number(cs[key]?.value ?? 0),
      }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    const stat = fs.statSync(zipPath);
    return {
      saveFileName: path.basename(zipPath),
      updatedAt: stat.mtimeMs,
      areaId,
      areaLabel: mapAreaLabel(areaId),
      day,
      timeFormatted: formatClock(dayMinutes),
      isKimInParty,
      lastActiveTask: jt.LastActiveTask ? String(jt.LastActiveTask) : null,
      activeTasks: activeTasks.slice(0, 20),
      completedTaskCount,
      activeThoughts: activeThoughts.slice(0, 12),
      topSkills,
    };
  } catch {
    return null;
  }
}

export class SaveWatcher {
  private saveDir: string;
  private watcher: fs.FSWatcher | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private latest: SaveProgress | null = null;
  private readonly onChange: (progress: SaveProgress | null) => void;

  constructor(saveDir: string, onChange: (progress: SaveProgress | null) => void) {
    this.saveDir = saveDir;
    this.onChange = onChange;
  }

  start(): void {
    this.stop();
    this.refreshNow();
    if (!this.saveDir || !fs.existsSync(this.saveDir)) return;
    try {
      this.watcher = fs.watch(this.saveDir, { persistent: false }, (_eventType, filename) => {
        if (filename && !filename.endsWith('.zip')) return;
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
          this.refreshNow();
        }, 1200);
      });
    } catch {
      // Directory watch unavailable
    }
  }

  updateDir(newDir: string): void {
    if (newDir === this.saveDir) return;
    this.saveDir = newDir;
    this.start();
  }

  refreshNow(): SaveProgress | null {
    if (!this.saveDir || !fs.existsSync(this.saveDir)) {
      this.latest = null;
      this.onChange(null);
      return null;
    }

    try {
      const files = fs
        .readdirSync(this.saveDir)
        .filter((f) => f.endsWith('.ntwtf.zip'))
        .map((f) => {
          const full = path.join(this.saveDir, f);
          return { full, mtime: fs.statSync(full).mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);

      if (files.length === 0) {
        this.latest = null;
        this.onChange(null);
        return null;
      }

      const parsed = parseSaveZip(files[0].full);
      if (parsed) {
        this.latest = parsed;
        this.onChange(parsed);
      }
      return this.latest;
    } catch {
      return this.latest;
    }
  }

  getLatest(): SaveProgress | null {
    return this.latest;
  }

  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }
}
