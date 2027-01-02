import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ArtExportProgress,
  ArtExportResult,
  ArtIndexResult,
  ArtRenderResult,
  AskRequest,
  ChatSession,
  CompanionSnapshot,
  DialogueLine,
  DialogueOption,
  GlossaryEntry,
  ModStatus,
  PickGameDirResult,
  SaveProgress,
  StreamChunkEvent,
  UpdateSettingsResult,
} from './types';

export interface DiscoApi {
  getSnapshot: () => Promise<CompanionSnapshot>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<UpdateSettingsResult>;
  hideWindow: () => Promise<void>;
  showMainWindow: () => Promise<void>;
  dragOrbBy: (dx: number, dy: number) => void;
  endOrbDrag: () => void;
  clearLines: () => Promise<void>;
  injectDemo: () => Promise<void>;
  refreshSave: () => Promise<SaveProgress | null>;
  ask: (req: AskRequest) => Promise<void>;
  abortAsk: (requestId: string) => Promise<void>;
  upsertGlossary: (entry: Omit<GlossaryEntry, 'id' | 'updatedAt'> & { id?: string }) => Promise<GlossaryEntry[]>;
  deleteGlossary: (id: string) => Promise<GlossaryEntry[]>;
  saveSession: (session: ChatSession) => Promise<ChatSession[]>;
  deleteSession: (id: string) => Promise<ChatSession[]>;
  artIndex: (force?: boolean) => Promise<ArtIndexResult>;
  artThumb: (id: string, maxSize?: number) => Promise<ArtRenderResult>;
  artExport: (ids: string[], groupByCategory?: boolean, requestId?: string) => Promise<ArtExportResult>;
  artPickGameDir: () => Promise<PickGameDirResult>;
  openPath: (targetPath: string) => Promise<void>;
  onDialogueLine: (cb: (line: DialogueLine) => void) => () => void;
  onDialogueOptions: (cb: (options: DialogueOption[]) => void) => () => void;
  onModStatus: (cb: (status: ModStatus) => void) => () => void;
  onSaveProgress: (cb: (progress: SaveProgress | null) => void) => () => void;
  onSettingsChanged: (cb: (settings: AppSettings) => void) => () => void;
  onStreamChunk: (cb: (event: StreamChunkEvent) => void) => () => void;
  onWindowShown: (cb: () => void) => () => void;
  onArtExportProgress: (cb: (progress: ArtExportProgress) => void) => () => void;
}

const api: DiscoApi = {
  getSnapshot: () => ipcRenderer.invoke('companion:getSnapshot'),
  updateSettings: (patch) => ipcRenderer.invoke('companion:updateSettings', patch),
  hideWindow: () => ipcRenderer.invoke('companion:hideWindow'),
  showMainWindow: () => ipcRenderer.invoke('companion:showMainWindow'),
  dragOrbBy: (dx, dy) => ipcRenderer.send('companion:orbDrag', dx, dy),
  endOrbDrag: () => ipcRenderer.send('companion:orbDragEnd'),
  clearLines: () => ipcRenderer.invoke('companion:clearLines'),
  injectDemo: () => ipcRenderer.invoke('companion:injectDemo'),
  refreshSave: () => ipcRenderer.invoke('companion:refreshSave'),
  ask: (req) => ipcRenderer.invoke('companion:ask', req),
  abortAsk: (requestId) => ipcRenderer.invoke('companion:abortAsk', requestId),
  upsertGlossary: (entry) => ipcRenderer.invoke('companion:upsertGlossary', entry),
  deleteGlossary: (id) => ipcRenderer.invoke('companion:deleteGlossary', id),
  saveSession: (session) => ipcRenderer.invoke('companion:saveSession', session),
  deleteSession: (id) => ipcRenderer.invoke('companion:deleteSession', id),
  artIndex: (force) => ipcRenderer.invoke('companion:artIndex', force),
  artThumb: (id, maxSize) => ipcRenderer.invoke('companion:artThumb', id, maxSize),
  artExport: (ids, groupByCategory, requestId) =>
    ipcRenderer.invoke('companion:artExport', ids, groupByCategory, requestId),
  artPickGameDir: () => ipcRenderer.invoke('companion:artPickGameDir'),
  openPath: (targetPath) => ipcRenderer.invoke('companion:openPath', targetPath),

  onDialogueLine: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, line: DialogueLine) => cb(line);
    ipcRenderer.on('companion:line', listener);
    return () => ipcRenderer.removeListener('companion:line', listener);
  },
  onDialogueOptions: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, options: DialogueOption[]) => cb(options);
    ipcRenderer.on('companion:options', listener);
    return () => ipcRenderer.removeListener('companion:options', listener);
  },
  onModStatus: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, status: ModStatus) => cb(status);
    ipcRenderer.on('companion:modStatus', listener);
    return () => ipcRenderer.removeListener('companion:modStatus', listener);
  },
  onSaveProgress: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, progress: SaveProgress | null) => cb(progress);
    ipcRenderer.on('companion:saveProgress', listener);
    return () => ipcRenderer.removeListener('companion:saveProgress', listener);
  },
  onSettingsChanged: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, settings: AppSettings) => cb(settings);
    ipcRenderer.on('companion:settingsChanged', listener);
    return () => ipcRenderer.removeListener('companion:settingsChanged', listener);
  },
  onStreamChunk: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, ev: StreamChunkEvent) => cb(ev);
    ipcRenderer.on('companion:streamChunk', listener);
    return () => ipcRenderer.removeListener('companion:streamChunk', listener);
  },
  onWindowShown: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('companion:shown', listener);
    return () => ipcRenderer.removeListener('companion:shown', listener);
  },
  onArtExportProgress: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, progress: ArtExportProgress) => cb(progress);
    ipcRenderer.on('companion:artExportProgress', listener);
    return () => ipcRenderer.removeListener('companion:artExportProgress', listener);
  },
};

contextBridge.exposeInMainWorld('discoApi', api);
