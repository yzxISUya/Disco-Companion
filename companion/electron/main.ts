import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
} from 'electron';
import { ArtExtractorService } from './artExtractor';
import { isValidDiscoGameDir } from './gameDiscovery';
import { LlmClient } from './llmClient';
import { DialogueReceiver, getDefaultFallbackJsonlPath } from './receiver';
import { SaveWatcher } from './saveWatcher';
import { SettingsStore } from './settingsStore';
import type {
  AppSettings,
  ArtExportResult,
  AskRequest,
  ChatSession,
  CompanionSnapshot,
  GlossaryEntry,
  PickGameDirResult,
  UpdateSettingsResult,
} from './types';

let mainWindow: BrowserWindow | null = null;
let orbWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: SettingsStore;
let receiver: DialogueReceiver;
let saveWatcher: SaveWatcher;
let llmClient: LlmClient;
let artExtractor: ArtExtractorService;
let registeredHotkey: string | null = null;
let isQuitting = false;

function createTrayIcon(): Electron.NativeImage {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="13" fill="#141311" stroke="#c9b8a0" stroke-width="2"/>
    <circle cx="16" cy="16" r="4.5" fill="#9b2b15"/>
  </svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

function broadcast(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
  if (orbWindow && !orbWindow.isDestroyed()) {
    orbWindow.webContents.send(channel, payload);
  }
}

function sendToMain(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function showMainOverlay(): void {
  if (orbWindow && !orbWindow.isDestroyed()) {
    orbWindow.hide();
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.show();
    mainWindow.focus();
    sendToMain('companion:shown');
  }
}

function hideToOrb(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
  if (orbWindow && !orbWindow.isDestroyed()) {
    orbWindow.setAlwaysOnTop(true, 'screen-saver');
    // showInactive avoids stealing keyboard/mouse focus back from the game
    orbWindow.showInactive();
  }
}

function toggleOverlay(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) {
    hideToOrb();
  } else {
    showMainOverlay();
  }
}

function registerGlobalHotkey(hotkey: string): { ok: boolean; normalized: string } {
  const normalized = hotkey.trim() || 'Alt+D';
  if (registeredHotkey && registeredHotkey.toLowerCase() === normalized.toLowerCase()) {
    return { ok: true, normalized: registeredHotkey };
  }

  const prevHotkey = registeredHotkey;
  let ok = false;
  try {
    // Register the new accelerator first so a failure leaves the previous hotkey intact
    ok = globalShortcut.register(normalized, () => {
      toggleOverlay();
    });
  } catch {
    ok = false;
  }

  if (!ok) {
    return { ok: false, normalized };
  }

  registeredHotkey = normalized;
  if (prevHotkey) {
    try {
      globalShortcut.unregister(prevHotkey);
    } catch {
      // Ignore
    }
  }
  rebuildTrayMenu();
  return { ok: true, normalized };
}

function getDefaultWindowSize(): { width: number; height: number } {
  const display = screen.getPrimaryDisplay().workArea;
  return {
    width: 450,
    height: Math.min(760, display.height - 80),
  };
}

function resolveTargetWindowSize(settings: AppSettings): { width: number; height: number } {
  const display = screen.getPrimaryDisplay().workArea;
  if (settings.windowSizeMode === 'custom') {
    const width = Math.min(display.width, Math.max(360, Math.round(settings.customWindowWidth || 450)));
    const height = Math.min(display.height, Math.max(460, Math.round(settings.customWindowHeight || 760)));
    return { width, height };
  }
  return getDefaultWindowSize();
}

function createOverlayWindow(): BrowserWindow {
  const settings = store.getSettings();
  const display = screen.getPrimaryDisplay().workArea;
  const targetSize = resolveTargetWindowSize(settings);
  const bounds = {
    x: settings.windowBounds?.x ?? display.x + display.width - targetSize.width - 24,
    y: settings.windowBounds?.y ?? display.y + 40,
    width: targetSize.width,
    height: targetSize.height,
  };

  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 360,
    minHeight: 460,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setOpacity(1);

  let saveBoundsTimer: NodeJS.Timeout | null = null;
  const persistBounds = () => {
    if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
    saveBoundsTimer = setTimeout(() => {
      if (!win.isDestroyed()) {
        store.updateSettings({ windowBounds: win.getBounds() });
      }
    }, 500);
  };

  win.on('move', persistBounds);
  win.on('resize', persistBounds);

  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideToOrb();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return win;
}

function createOrbWindow(): BrowserWindow {
  const settings = store.getSettings();
  const display = screen.getPrimaryDisplay().workArea;
  const orbSize = 48;
  const pos = settings.orbPosition ?? {
    x: display.x + display.width - orbSize - 20,
    y: display.y + 72,
  };

  const win = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: orbSize,
    height: orbSize,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(`${devUrl}#orb`);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { hash: 'orb' });
  }

  return win;
}

function rebuildTrayMenu(): void {
  if (!tray || !store) return;
  const settings = store.getSettings();
  const menu = Menu.buildFromTemplate([
    {
      label: `显示 / 收起小窗 (${registeredHotkey ?? settings.hotkey})`,
      click: () => toggleOverlay(),
    },
    { type: 'separator' },
    {
      label: '退出 Disco Companion',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function setupTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Disco Companion — 极乐迪斯科 AI 伴侣');
  rebuildTrayMenu();
  tray.on('click', () => toggleOverlay());
}

function registerIpcHandlers(): void {
  ipcMain.handle('companion:getSnapshot', (): CompanionSnapshot => {
    return {
      lines: receiver.getLines(),
      options: receiver.getOptions(),
      modStatus: receiver.getStatus(),
      saveProgress: saveWatcher.getLatest(),
      settings: store.getSettings(),
      glossary: store.getGlossary(),
      sessions: store.getSessions(),
    };
  });

  ipcMain.handle(
    'companion:updateSettings',
    async (_event, patch: Partial<AppSettings>): Promise<UpdateSettingsResult> => {
      const prev = store.getSettings();
      const safePatch: Partial<AppSettings> = { ...patch };
      let hotkeyError: string | undefined;

      if (patch.hotkey !== undefined) {
        const candidate = patch.hotkey.trim() || 'Alt+D';
        if (candidate.toLowerCase() !== prev.hotkey.toLowerCase() || !registeredHotkey) {
          const result = registerGlobalHotkey(candidate);
          if (result.ok) {
            safePatch.hotkey = result.normalized;
          } else {
            delete safePatch.hotkey;
            hotkeyError = `热键 "${candidate}" 注册失败（格式无效或已被其他应用占用），已保留原热键 ${prev.hotkey}。`;
          }
        } else {
          safePatch.hotkey = prev.hotkey;
        }
      }

      const updated = store.updateSettings(safePatch);

      if (safePatch.saveDir && safePatch.saveDir !== prev.saveDir) {
        saveWatcher.updateDir(updated.saveDir);
      }
      if (
        mainWindow &&
        !mainWindow.isDestroyed() &&
        (safePatch.windowSizeMode !== undefined ||
          safePatch.customWindowWidth !== undefined ||
          safePatch.customWindowHeight !== undefined)
      ) {
        const target = resolveTargetWindowSize(updated);
        const cur = mainWindow.getBounds();
        if (cur.width !== target.width || cur.height !== target.height) {
          mainWindow.setSize(target.width, target.height);
          store.updateSettings({ windowBounds: mainWindow.getBounds() });
        }
      }
      broadcast('companion:settingsChanged', updated);
      return { settings: updated, hotkeyError };
    },
  );

  ipcMain.handle('companion:hideWindow', () => {
    hideToOrb();
  });

  ipcMain.handle('companion:showMainWindow', () => {
    showMainOverlay();
  });

  ipcMain.on('companion:orbDrag', (_event, dx: number, dy: number) => {
    if (!orbWindow || orbWindow.isDestroyed()) return;
    const [x, y] = orbWindow.getPosition();
    orbWindow.setPosition(Math.round(x + dx), Math.round(y + dy), false);
  });

  ipcMain.on('companion:orbDragEnd', () => {
    if (!orbWindow || orbWindow.isDestroyed()) return;
    const [x, y] = orbWindow.getPosition();
    store.updateSettings({ orbPosition: { x, y } });
  });

  ipcMain.handle('companion:clearLines', () => {
    receiver.clearLines();
  });

  ipcMain.handle('companion:injectDemo', () => {
    receiver.injectDemoSample();
  });

  ipcMain.handle('companion:refreshSave', () => {
    return saveWatcher.refreshNow();
  });

  ipcMain.handle('companion:ask', async (_event, req: AskRequest) => {
    await llmClient.streamAsk(
      req,
      store.getSettings(),
      receiver.getLines(),
      receiver.getOptions(),
      saveWatcher.getLatest(),
      (chunk) => sendToMain('companion:streamChunk', chunk),
    );
  });

  ipcMain.handle('companion:abortAsk', (_event, requestId: string) => {
    llmClient.abort(requestId);
  });

  ipcMain.handle(
    'companion:upsertGlossary',
    (_event, entry: Omit<GlossaryEntry, 'id' | 'updatedAt'> & { id?: string }) => {
      return store.upsertGlossaryEntry(entry);
    },
  );

  ipcMain.handle('companion:deleteGlossary', (_event, id: string) => {
    return store.deleteGlossaryEntry(id);
  });

  ipcMain.handle('companion:saveSession', (_event, session: ChatSession) => {
    return store.saveSession(session);
  });

  ipcMain.handle('companion:deleteSession', (_event, id: string) => {
    return store.deleteSession(id);
  });

  ipcMain.handle('companion:artIndex', async (_event, force = false) => {
    return artExtractor.getIndex(store.getSettings().gameDir, Boolean(force));
  });

  ipcMain.handle('companion:artThumb', async (_event, id: string, maxSize = 260) => {
    return artExtractor.renderImageDataUrl(store.getSettings().gameDir, id, maxSize);
  });

  ipcMain.handle(
    'companion:artExport',
    async (
      _event,
      ids: string[],
      groupByCategory = true,
      requestId = `exp_${Date.now()}`,
    ): Promise<ArtExportResult> => {
      if (!Array.isArray(ids) || ids.length === 0) {
        return { ok: false, exported: 0, failed: 0, error: '请先勾选要导出的图片。' };
      }

      const picker = mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showOpenDialog(mainWindow, {
            title: `选择导出目录（共 ${ids.length} 张原图）`,
            buttonLabel: '导出到此文件夹',
            properties: ['openDirectory', 'createDirectory'],
          })
        : await dialog.showOpenDialog({
            title: `选择导出目录（共 ${ids.length} 张原图）`,
            buttonLabel: '导出到此文件夹',
            properties: ['openDirectory', 'createDirectory'],
          });

      if (picker.canceled || picker.filePaths.length === 0) {
        return { ok: false, canceled: true, exported: 0, failed: 0 };
      }

      const outDir = picker.filePaths[0];
      return artExtractor.exportAssets(
        store.getSettings().gameDir,
        ids,
        outDir,
        Boolean(groupByCategory),
        requestId,
        (progress) => sendToMain('companion:artExportProgress', progress),
      );
    },
  );

  ipcMain.handle('companion:artPickGameDir', async (): Promise<PickGameDirResult> => {
    const picker = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showOpenDialog(mainWindow, {
          title: '选择《极乐迪斯科》游戏安装根目录（包含 disco_Data）',
          buttonLabel: '选择此目录',
          properties: ['openDirectory'],
        })
      : await dialog.showOpenDialog({
          title: '选择《极乐迪斯科》游戏安装根目录（包含 disco_Data）',
          buttonLabel: '选择此目录',
          properties: ['openDirectory'],
        });

    if (picker.canceled || picker.filePaths.length === 0) {
      return { canceled: true };
    }

    const picked = picker.filePaths[0];
    if (!isValidDiscoGameDir(picked)) {
      return { error: `所选目录中未找到 disco_Data 文件夹：${picked}` };
    }

    const updated = store.updateSettings({ gameDir: picked });
    broadcast('companion:settingsChanged', updated);
    return { gameDir: picked };
  });

  ipcMain.handle('companion:openPath', async (_event, targetPath: string) => {
    if (!targetPath) return;
    await shell.openPath(targetPath);
  });
}

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainOverlay();
  });

  app.whenReady().then(async () => {
    store = new SettingsStore();
    llmClient = new LlmClient();
    artExtractor = new ArtExtractorService();
    const settings = store.getSettings();

    receiver = new DialogueReceiver(settings.port, {
      onLine: (line) => sendToMain('companion:line', line),
      onOptions: (options) => sendToMain('companion:options', options),
      onStatusChange: (status) => broadcast('companion:modStatus', status),
      onFallbackLogPath: (filePath) => {
        if (store.getSettings().fallbackLogPath !== filePath) {
          store.updateSettings({ fallbackLogPath: filePath });
        }
      },
    });

    receiver.hydrateFromJsonl(
      getDefaultFallbackJsonlPath(settings.fallbackLogPath, settings.gameDir),
    );
    try {
      await receiver.start();
    } catch (err) {
      console.error('Failed to start local HTTP receiver:', err);
    }

    saveWatcher = new SaveWatcher(settings.saveDir, (progress) => {
      sendToMain('companion:saveProgress', progress);
    });
    saveWatcher.start();

    registerIpcHandlers();
    mainWindow = createOverlayWindow();
    orbWindow = createOrbWindow();
    setupTray();
    registerGlobalHotkey(settings.hotkey);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    receiver?.stop();
    saveWatcher?.stop();
    artExtractor?.stop();
  });
}
