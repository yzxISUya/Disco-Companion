import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { detectDiscoGameDir, isValidDiscoGameDir } from './gameDiscovery';
import type {
  ArtAssetItem,
  ArtExportProgress,
  ArtExportResult,
  ArtIndexResult,
  ArtRenderResult,
} from './types';

interface PendingCommand {
  resolve: (data: any) => void;
  reject: (err: Error) => void;
  onProgress?: (ev: { done: number; total: number; currentName: string }) => void;
}

export class ArtExtractorService {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private procReadyPromise: Promise<void> | null = null;
  private stdoutBuf = '';
  private seq = 0;
  private readonly pending = new Map<string, PendingCommand>();
  private readonly inflightRenders = new Map<string, Promise<ArtRenderResult>>();
  private readonly cacheDir: string;
  private cachedIndex: { gameDir: string; items: ArtAssetItem[] } | null = null;

  constructor() {
    this.cacheDir = path.join(app.getPath('userData'), 'art-cache');
    try {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    } catch {
      // Created lazily when needed
    }
  }

  resolveExtractorExe(): string | null {
    const candidates: string[] = [];

    if (app.isPackaged) {
      candidates.push(path.join(process.resourcesPath, 'bin', 'DiscoArtExtractor.exe'));
    }

    // Local development / built-from-source paths
    const repoRoot = path.resolve(__dirname, '..', '..');
    candidates.push(
      path.join(repoRoot, 'tools', 'DiscoArtExtractor', 'bin', 'Release', 'net8.0', 'win-x64', 'publish', 'DiscoArtExtractor.exe'),
      path.join(repoRoot, 'tools', 'DiscoArtExtractor', 'bin', 'Release', 'net8.0', 'win-x64', 'DiscoArtExtractor.exe'),
      path.join(repoRoot, 'tools', 'DiscoArtExtractor', 'bin', 'Debug', 'net8.0', 'win-x64', 'DiscoArtExtractor.exe'),
      path.join(process.resourcesPath, 'bin', 'DiscoArtExtractor.exe'),
    );

    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) return p;
      } catch {
        // Ignore
      }
    }
    return null;
  }

  private ensureProcess(): Promise<void> {
    if (this.proc && !this.proc.killed && this.procReadyPromise) {
      return this.procReadyPromise;
    }

    const exePath = this.resolveExtractorExe();
    if (!exePath) {
      return Promise.reject(
        new Error('未找到资源提取引擎 DiscoArtExtractor.exe，请先编译 tools/DiscoArtExtractor。'),
      );
    }

    this.procReadyPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const child = spawn(exePath, ['serve'], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      this.proc = child;
      this.stdoutBuf = '';

      const failAll = (err: Error) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
        for (const [, p] of this.pending) {
          p.reject(err);
        }
        this.pending.clear();
        if (this.proc === child) {
          this.proc = null;
          this.procReadyPromise = null;
        }
      };

      child.on('error', (err) => {
        failAll(new Error(`启动提取引擎失败: ${err.message}`));
      });

      child.on('exit', (code, signal) => {
        failAll(new Error(`提取引擎进程已退出 (code=${code ?? 'null'}, signal=${signal ?? 'null'})`));
      });

      child.stdout.setEncoding('utf-8');
      child.stdout.on('data', (chunk: string) => {
        this.stdoutBuf += chunk;
        const lines = this.stdoutBuf.split(/\r?\n/);
        this.stdoutBuf = lines.pop() ?? '';

        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as Record<string, any>;
            if (msg.type === 'ready') {
              if (!settled) {
                settled = true;
                resolve();
              }
              continue;
            }
            if (msg.type === 'progress' && typeof msg.reqId === 'string') {
              const entry = this.pending.get(msg.reqId);
              entry?.onProgress?.({
                done: Number(msg.done ?? 0),
                total: Number(msg.total ?? 0),
                currentName: String(msg.currentName ?? ''),
              });
              continue;
            }
            if (typeof msg.reqId === 'string') {
              const entry = this.pending.get(msg.reqId);
              if (entry) {
                this.pending.delete(msg.reqId);
                entry.resolve(msg);
              }
            }
          } catch {
            // Ignore malformed line
          }
        }
      });

      child.stderr.setEncoding('utf-8');
      child.stderr.on('data', () => {
        // Suppress stderr noise in normal operation
      });
    });

    return this.procReadyPromise;
  }

  private async sendCommand(
    payload: Record<string, unknown>,
    onProgress?: PendingCommand['onProgress'],
  ): Promise<any> {
    await this.ensureProcess();
    if (!this.proc || this.proc.killed) {
      throw new Error('提取引擎不可用。');
    }

    const reqId = `art_${Date.now()}_${++this.seq}`;
    const line = JSON.stringify({ ...payload, reqId }) + '\n';

    return new Promise((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject, onProgress });
      this.proc!.stdin.write(line, 'utf-8', (err) => {
        if (err) {
          this.pending.delete(reqId);
          reject(err);
        }
      });
    });
  }

  async getIndex(preferredGameDir?: string, force = false): Promise<ArtIndexResult> {
    const gameDir = detectDiscoGameDir(preferredGameDir);
    if (!isValidDiscoGameDir(gameDir)) {
      return {
        ok: false,
        gameDir,
        items: [],
        error: '未找到《极乐迪斯科》安装目录（缺少 disco_Data），请在上方或设置页手动指定游戏目录。',
      };
    }

    if (!force && this.cachedIndex && this.cachedIndex.gameDir.toLowerCase() === gameDir.toLowerCase()) {
      return {
        ok: true,
        gameDir: this.cachedIndex.gameDir,
        items: this.cachedIndex.items,
      };
    }

    if (!this.resolveExtractorExe()) {
      return {
        ok: false,
        gameDir,
        items: [],
        extractorMissing: true,
        error: '未找到资源提取引擎 DiscoArtExtractor.exe，请先编译 tools/DiscoArtExtractor。',
      };
    }

    try {
      const resp = await this.sendCommand({ op: 'index', gameDir, force });
      if (!resp.ok) {
        return {
          ok: false,
          gameDir,
          items: [],
          error: String(resp.error ?? '索引游戏美术资源失败。'),
        };
      }
      const items = Array.isArray(resp.items) ? (resp.items as ArtAssetItem[]) : [];
      this.cachedIndex = { gameDir, items };
      return { ok: true, gameDir, items };
    } catch (err: any) {
      return {
        ok: false,
        gameDir,
        items: [],
        error: err?.message ?? String(err),
      };
    }
  }

  private getCacheFilePath(gameDir: string, id: string, maxSize: number): string {
    const key = crypto
      .createHash('sha1')
      .update(`${gameDir.toLowerCase()}|${id}|${maxSize}`)
      .digest('hex');
    return path.join(this.cacheDir, `${key}.png`);
  }

  async renderImageDataUrl(
    preferredGameDir: string | undefined,
    id: string,
    maxSize = 260,
  ): Promise<ArtRenderResult> {
    const gameDir = detectDiscoGameDir(preferredGameDir);
    if (!isValidDiscoGameDir(gameDir)) {
      return { ok: false, id, error: '游戏目录无效' };
    }

    const cacheKey = `${gameDir.toLowerCase()}|${id}|${maxSize}`;
    const inflight = this.inflightRenders.get(cacheKey);
    if (inflight) return inflight;

    const job = (async (): Promise<ArtRenderResult> => {
      try {
        fs.mkdirSync(this.cacheDir, { recursive: true });
        const cachePath = this.getCacheFilePath(gameDir, id, maxSize);

        if (fs.existsSync(cachePath)) {
          const buf = await fs.promises.readFile(cachePath);
          if (buf.length > 8) {
            return {
              ok: true,
              id,
              dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
            };
          }
        }

        const resp = await this.sendCommand({
          op: 'render',
          gameDir,
          id,
          outPath: cachePath,
          maxSize,
        });

        if (!resp.ok || !fs.existsSync(cachePath)) {
          return {
            ok: false,
            id,
            error: String(resp.error ?? '提取缩略图失败'),
          };
        }

        const buf = await fs.promises.readFile(cachePath);
        return {
          ok: true,
          id,
          width: Number(resp.width ?? 0),
          height: Number(resp.height ?? 0),
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
        };
      } catch (err: any) {
        return { ok: false, id, error: err?.message ?? String(err) };
      } finally {
        this.inflightRenders.delete(cacheKey);
      }
    })();

    this.inflightRenders.set(cacheKey, job);
    return job;
  }

  async exportAssets(
    preferredGameDir: string | undefined,
    ids: string[],
    outDir: string,
    groupByCategory: boolean,
    requestId: string,
    onProgress?: (ev: ArtExportProgress) => void,
  ): Promise<ArtExportResult> {
    const gameDir = detectDiscoGameDir(preferredGameDir);
    if (!isValidDiscoGameDir(gameDir)) {
      return { ok: false, exported: 0, failed: ids.length, error: '未找到有效的游戏目录。' };
    }
    if (ids.length === 0) {
      return { ok: false, exported: 0, failed: 0, error: '尚未勾选任何资源。' };
    }

    try {
      const resp = await this.sendCommand(
        {
          op: 'export',
          gameDir,
          ids,
          outDir,
          groupByCategory,
        },
        (p) => {
          onProgress?.({
            requestId,
            done: p.done,
            total: p.total,
            currentName: p.currentName,
          });
        },
      );

      if (!resp.ok) {
        return {
          ok: false,
          outDir,
          exported: 0,
          failed: ids.length,
          error: String(resp.error ?? '导出失败'),
        };
      }

      return {
        ok: true,
        outDir,
        exported: Number(resp.exported ?? 0),
        failed: Number(resp.failed ?? 0),
      };
    } catch (err: any) {
      return {
        ok: false,
        outDir,
        exported: 0,
        failed: ids.length,
        error: err?.message ?? String(err),
      };
    }
  }

  stop(): void {
    if (!this.proc) return;
    const child = this.proc;
    this.proc = null;
    this.procReadyPromise = null;
    try {
      child.stdin.write('{"op":"quit"}\n');
      child.stdin.end();
    } catch {
      // Ignore
    }
    setTimeout(() => {
      try {
        if (!child.killed) child.kill();
      } catch {
        // Ignore
      }
    }, 300);
  }
}
