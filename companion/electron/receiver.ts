import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { DialogueLine, DialogueOption, ModStatus } from './types';

const MAX_LINES = 300;
const MOD_TIMEOUT_MS = 25_000;
const MAX_BODY_BYTES = 512 * 1024;
const HYDRATE_TAIL_BYTES = 128 * 1024;

export interface ReceiverCallbacks {
  onLine: (line: DialogueLine) => void;
  onOptions: (options: DialogueOption[]) => void;
  onStatusChange: (status: ModStatus) => void;
  onFallbackLogPath?: (filePath: string) => void;
}

function isCrossSiteBrowserRequest(req: http.IncomingMessage): boolean {
  if (req.headers.origin) return true;
  const fetchSite = req.headers['sec-fetch-site'];
  if (typeof fetchSite === 'string' && fetchSite.toLowerCase() !== 'none') {
    return true;
  }
  return false;
}

export class DialogueReceiver {
  private server: http.Server | null = null;
  private port: number;
  private lines: DialogueLine[] = [];
  private options: DialogueOption[] = [];
  private lastSeenAt: number | null = null;
  private modVersion: string | null = null;
  private activeConversation: string | null = null;
  private seq = 0;
  private statusTimer: NodeJS.Timeout | null = null;
  private lastReportedConnected = false;
  private readonly callbacks: ReceiverCallbacks;

  constructor(port: number, callbacks: ReceiverCallbacks) {
    this.port = port;
    this.callbacks = callbacks;
  }

  start(): Promise<void> {
    this.stop();
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        // Block browser cross-site CSRF / prompt-injection attempts against localhost
        if (isCrossSiteBrowserRequest(req)) {
          res.writeHead(403);
          res.end('{"ok":false,"error":"Cross-origin requests are forbidden"}');
          req.resume();
          return;
        }

        if (req.method === 'GET' && req.url === '/health') {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              ok: true,
              status: this.getStatus(),
              lineCount: this.lines.length,
              optionCount: this.options.length,
            }),
          );
          return;
        }

        if (req.method === 'POST' && req.url === '/events') {
          const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
          if (!contentType.includes('application/json')) {
            res.writeHead(415);
            res.end('{"ok":false,"error":"Content-Type must be application/json"}');
            req.resume();
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          let tooLarge = false;

          req.on('data', (chunk: Buffer) => {
            if (tooLarge) return;
            totalBytes += chunk.length;
            if (totalBytes > MAX_BODY_BYTES) {
              tooLarge = true;
              chunks.length = 0;
              res.writeHead(413);
              res.end('{"ok":false,"error":"Payload too large"}');
              req.resume();
              return;
            }
            chunks.push(chunk);
          });

          req.on('end', () => {
            if (tooLarge) return;
            try {
              const body = Buffer.concat(chunks).toString('utf-8');
              const payload = JSON.parse(body) as Record<string, any>;
              this.handleEvent(payload, false);
              res.writeHead(200);
              res.end('{"ok":true}');
            } catch (err) {
              res.writeHead(400);
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
          return;
        }

        res.writeHead(404);
        res.end('{"ok":false,"error":"Not found"}');
      });

      server.on('error', (err) => {
        reject(err);
      });

      server.listen(this.port, '127.0.0.1', () => {
        this.server = server;
        this.statusTimer = setInterval(() => {
          const connected = this.isModConnected();
          if (connected !== this.lastReportedConnected) {
            this.lastReportedConnected = connected;
            this.callbacks.onStatusChange(this.getStatus());
          }
        }, 5000);
        resolve();
      });
    });
  }

  /**
   * Hydrate recent dialogue context from the tail of the Mod's fallback JSONL file
   * (bounded tail read to avoid loading multi-MB logs into memory).
   */
  hydrateFromJsonl(filePath: string, maxAgeMs = 2 * 60 * 60 * 1000): void {
    try {
      if (!filePath || !fs.existsSync(filePath)) return;
      const fd = fs.openSync(filePath, 'r');
      let content = '';
      try {
        const stat = fs.fstatSync(fd);
        if (stat.size <= 0) return;
        const readSize = Math.min(stat.size, HYDRATE_TAIL_BYTES);
        const startOffset = stat.size - readSize;
        const buf = Buffer.alloc(readSize);
        fs.readSync(fd, buf, 0, readSize, startOffset);
        content = buf.toString('utf-8');
        // Drop potentially partial first line when reading mid-file
        if (startOffset > 0) {
          const firstNl = content.indexOf('\n');
          content = firstNl >= 0 ? content.slice(firstNl + 1) : '';
        }
      } finally {
        fs.closeSync(fd);
      }

      const rawLines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const cutoff = Date.now() - maxAgeMs;
      const tail = rawLines.slice(-120);
      for (const raw of tail) {
        try {
          const parsed = JSON.parse(raw) as Record<string, any>;
          const ts = Number(parsed.timestamp ?? 0);
          if (ts < cutoff) continue;
          const type = String(parsed.type ?? '');
          if (type === 'conversation_start') {
            this.activeConversation = parsed.conversationTitle
              ? String(parsed.conversationTitle)
              : parsed.actorName
                ? String(parsed.actorName)
                : '对话进行中';
            this.options = [];
          } else if (type === 'conversation_end') {
            this.activeConversation = null;
            this.options = [];
          } else if (type === 'line') {
            this.pushLine(parsed, false);
          } else if (type === 'responses') {
            this.options = this.normalizeOptions(parsed.options);
          }
        } catch {
          // Ignore malformed line
        }
      }
    } catch {
      // Ignore missing/unreadable log file
    }
  }

  handleEvent(payload: Record<string, any>, isSynthetic = false): void {
    const now = Date.now();
    const type = String(payload.type ?? '');
    const synthetic = isSynthetic || type === 'mock' || payload._mock === true;

    if (!synthetic) {
      this.lastSeenAt = now;
      if (payload.modVersion) this.modVersion = String(payload.modVersion);
    }

    switch (type) {
      case 'mod_ready': {
        if (!synthetic && typeof payload.fallbackLogPath === 'string' && payload.fallbackLogPath.trim()) {
          this.callbacks.onFallbackLogPath?.(payload.fallbackLogPath.trim());
        }
        this.emitStatusIfChanged(true);
        break;
      }
      case 'heartbeat': {
        this.emitStatusIfChanged(true);
        break;
      }
      case 'conversation_start': {
        this.activeConversation = payload.conversationTitle
          ? String(payload.conversationTitle)
          : payload.actorName
            ? String(payload.actorName)
            : '对话进行中';
        this.options = [];
        this.callbacks.onOptions([]);
        this.emitStatusIfChanged(true);
        break;
      }
      case 'conversation_end': {
        this.activeConversation = null;
        this.options = [];
        this.callbacks.onOptions([]);
        this.emitStatusIfChanged(true);
        break;
      }
      case 'line': {
        this.pushLine(payload, true);
        this.emitStatusIfChanged(false);
        break;
      }
      case 'responses': {
        this.options = this.normalizeOptions(payload.options);
        this.callbacks.onOptions([...this.options]);
        this.emitStatusIfChanged(false);
        break;
      }
      default:
        break;
    }
  }

  private normalizeOptions(raw: unknown): DialogueOption[] {
    const rawOptions = Array.isArray(raw) ? raw : [];
    return rawOptions
      .filter((o: any) => o && typeof o.text === 'string' && o.text.trim())
      .map((o: any, i: number) => ({
        index: Number(o.index ?? i + 1),
        text: String(o.text).trim(),
        englishText: o.englishText ? String(o.englishText).trim() : null,
        enabled: o.enabled !== false,
      }));
  }

  private pushLine(payload: Record<string, any>, notify: boolean): void {
    const text = String(payload.text ?? '').trim();
    const checkText = payload.checkText ? String(payload.checkText).trim() : null;
    if (!text && !checkText) return;

    const kind = payload.kind === 'annotation' ? 'annotation' : 'dialogue';
    const rawConvTitle = payload.conversationTitle ? String(payload.conversationTitle).trim() : '';

    const line: DialogueLine = {
      id: `line_${Date.now()}_${++this.seq}`,
      kind,
      conversationId: typeof payload.conversationId === 'number' ? payload.conversationId : null,
      entryId: typeof payload.entryId === 'number' ? payload.entryId : null,
      conversationTitle: rawConvTitle || this.activeConversation,
      speaker: String(payload.speaker ?? '旁白').trim() || '旁白',
      speakerColor: payload.speakerColor ? String(payload.speakerColor) : null,
      text,
      englishText: payload.englishText ? String(payload.englishText).trim() : null,
      comments: payload.comments ? String(payload.comments).trim() : null,
      checkText,
      checkSuccess: typeof payload.checkSuccess === 'boolean' ? payload.checkSuccess : null,
      checkSkill: payload.checkSkill ? String(payload.checkSkill) : null,
      language: payload.language ? String(payload.language) : null,
      timestamp: Number(payload.timestamp ?? Date.now()),
    };

    // Only dialogue lines with an explicit title should update activeConversation
    if (kind === 'dialogue' && rawConvTitle) {
      this.activeConversation = rawConvTitle;
    }

    this.lines.push(line);
    if (this.lines.length > MAX_LINES) {
      this.lines = this.lines.slice(-MAX_LINES);
    }

    // New dialogue line supersedes old response menu choices
    if (line.kind === 'dialogue' && this.options.length > 0 && notify) {
      this.options = [];
      this.callbacks.onOptions([]);
    }

    if (notify) {
      this.callbacks.onLine(line);
    }
  }

  private isModConnected(): boolean {
    if (!this.lastSeenAt) return false;
    return Date.now() - this.lastSeenAt < MOD_TIMEOUT_MS;
  }

  private emitStatusIfChanged(force: boolean): void {
    const connected = this.isModConnected();
    if (force || connected !== this.lastReportedConnected) {
      this.lastReportedConnected = connected;
      this.callbacks.onStatusChange(this.getStatus());
    }
  }

  getStatus(): ModStatus {
    return {
      connected: this.isModConnected(),
      lastSeenAt: this.lastSeenAt,
      modVersion: this.modVersion,
      port: this.port,
      activeConversation: this.activeConversation,
    };
  }

  getLines(): DialogueLine[] {
    return [...this.lines];
  }

  getOptions(): DialogueOption[] {
    return [...this.options];
  }

  clearLines(): void {
    this.lines = [];
    this.options = [];
    this.callbacks.onOptions([]);
  }

  injectDemoSample(): void {
    const now = Date.now();
    this.handleEvent(
      {
        type: 'conversation_start',
        conversationTitle: '演示对话 · 马丁内斯广场',
        timestamp: now - 4000,
      },
      true,
    );
    this.handleEvent(
      {
        type: 'line',
        kind: 'dialogue',
        speaker: '能说会道',
        speakerColor: '#5B9BD5',
        text: '听听这个词：“道德国际”。听起来多么体面、多么理性，仿佛把炮舰涂成浅蓝色，炮弹就会带着渐进主义的温柔落下来。',
        englishText:
          'Listen to that word: "Moralintern". So polite, so reasonable — as if painting the aerostatics pale blue makes the shells land with incrementalist tenderness.',
        checkText: '[能说会道：中等 - 成功]',
        checkSuccess: true,
        checkSkill: '能说会道',
        timestamp: now - 3000,
      },
      true,
    );
    this.handleEvent(
      {
        type: 'line',
        kind: 'dialogue',
        speaker: '博学多闻',
        speakerColor: '#5B9BD5',
        text: '在瑞瓦肖公社被联盟联军镇压之后，道德国际成为统治这座城市的宗主政治体系，主张在经济上维持自由市场，在政治上“稳步推进、避免激进”。',
        englishText:
          'Following the crushing of the Revachol Commune by the Coalition, the Moralintern became the governing suzerain — advocating free markets and cautious incrementalism.',
        timestamp: now - 2000,
      },
      true,
    );
    this.handleEvent(
      {
        type: 'responses',
        options: [
          {
            index: 1,
            text: '“所以所谓‘中间派’，其实就是靠联盟的飞艇维持现状？”',
            englishText: '"So \'centrism\' just means maintaining the status quo with Coalition airships?"',
            enabled: true,
          },
          {
            index: 2,
            text: '“激进革命从来只会带来流血，渐进改革至少让港口还在运转。”',
            englishText: '"Radical revolution only brings bloodshed; incremental reform keeps the harbour running."',
            enabled: true,
          },
          {
            index: 3,
            text: '（沉默，假装自己记得公社那段历史。）',
            englishText: '(Stay silent and pretend you remember the Commune.)',
            enabled: true,
          },
        ],
        timestamp: now - 1000,
      },
      true,
    );
  }

  stop(): void {
    if (this.statusTimer) {
      clearInterval(this.statusTimer);
      this.statusTimer = null;
    }
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }
}

function discoverSteamLibraryRoots(): string[] {
  const roots = new Set<string>();
  const steamDirs = [
    process.env['PROGRAMFILES(X86)'] ? path.join(process.env['PROGRAMFILES(X86)'], 'Steam') : '',
    process.env.PROGRAMFILES ? path.join(process.env.PROGRAMFILES, 'Steam') : '',
    'C:\\Steam',
    'D:\\Steam',
    'D:\\steam',
    'E:\\Steam',
    'F:\\Steam',
    'G:\\Steam',
  ].filter(Boolean);

  for (const dir of steamDirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      roots.add(dir);
      const vdfPath = path.join(dir, 'steamapps', 'libraryfolders.vdf');
      if (!fs.existsSync(vdfPath)) continue;
      const vdf = fs.readFileSync(vdfPath, 'utf-8');
      const matches = vdf.matchAll(/"path"\s+"([^"]+)"/gi);
      for (const m of matches) {
        const libPath = m[1].replace(/\\\\/g, '\\').trim();
        if (libPath) roots.add(libPath);
      }
    } catch {
      // Ignore inaccessible drives or unreadable vdf
    }
  }

  return Array.from(roots);
}

export function getDefaultFallbackJsonlPath(preferredPath?: string): string {
  if (preferredPath && preferredPath.trim() && fs.existsSync(preferredPath.trim())) {
    return preferredPath.trim();
  }

  const relativePluginLog = path.join(
    'steamapps',
    'common',
    'Disco Elysium',
    'BepInEx',
    'plugins',
    'DiscoCompanion',
    'dialogue_stream.jsonl',
  );

  let firstGameCandidate: string | null = null;
  for (const libRoot of discoverSteamLibraryRoots()) {
    const candidate = path.join(libRoot, relativePluginLog);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const gameDir = path.join(libRoot, 'steamapps', 'common', 'Disco Elysium');
    if (!firstGameCandidate && fs.existsSync(gameDir)) {
      firstGameCandidate = candidate;
    }
  }

  return (
    preferredPath?.trim() ||
    firstGameCandidate ||
    path.join('D:', 'steam', relativePluginLog)
  );
}
