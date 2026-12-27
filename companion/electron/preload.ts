import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AskRequest,
  CompanionSnapshot,
  DialogueLine,
  DialogueOption,
  GlossaryEntry,
  ModStatus,
  SaveProgress,
  StreamChunkEvent,
} from './types';

export interface DiscoApi {
  getSnapshot: () => Promise<CompanionSnapshot>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  setOpacity: (opacity: number) => Promise<void>;
  hideWindow: () => Promise<void>;
  clearLines: () => Promise<void>;
  injectDemo: () => Promise<void>;
  refreshSave: () => Promise<SaveProgress | null>;
  ask: (req: AskRequest) => Promise<void>;
  abortAsk: (requestId: string) => Promise<void>;
  upsertGlossary: (entry: Omit<GlossaryEntry, 'id' | 'updatedAt'> & { id?: string }) => Promise<GlossaryEntry[]>;
  deleteGlossary: (id: string) => Promise<GlossaryEntry[]>;
  onDialogueLine: (cb: (line: DialogueLine) => void) => () => void;
  onDialogueOptions: (cb: (options: DialogueOption[]) => void) => () => void;
  onModStatus: (cb: (status: ModStatus) => void) => () => void;
  onSaveProgress: (cb: (progress: SaveProgress | null) => void) => () => void;
  onStreamChunk: (cb: (event: StreamChunkEvent) => void) => () => void;
  onWindowShown: (cb: () => void) => () => void;
}

const api: DiscoApi = {
  getSnapshot: () => ipcRenderer.invoke('companion:getSnapshot'),
  updateSettings: (patch) => ipcRenderer.invoke('companion:updateSettings', patch),
  setOpacity: (opacity) => ipcRenderer.invoke('companion:setOpacity', opacity),
  hideWindow: () => ipcRenderer.invoke('companion:hideWindow'),
  clearLines: () => ipcRenderer.invoke('companion:clearLines'),
  injectDemo: () => ipcRenderer.invoke('companion:injectDemo'),
  refreshSave: () => ipcRenderer.invoke('companion:refreshSave'),
  ask: (req) => ipcRenderer.invoke('companion:ask', req),
  abortAsk: (requestId) => ipcRenderer.invoke('companion:abortAsk', requestId),
  upsertGlossary: (entry) => ipcRenderer.invoke('companion:upsertGlossary', entry),
  deleteGlossary: (id) => ipcRenderer.invoke('companion:deleteGlossary', id),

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
};

contextBridge.exposeInMainWorld('discoApi', api);
