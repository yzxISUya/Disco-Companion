export type ThemeId = 'disco' | 'mono';
export type ChatMode = 'history' | 'minimal';
export type SystemPromptMode = 'moderate' | 'strict' | 'custom';
export type WindowSizeMode = 'default' | 'custom';
export type ReasoningEffort = '' | 'none' | 'low' | 'medium' | 'high';

export interface DialogueLine {
  id: string;
  kind: 'dialogue' | 'annotation';
  conversationId?: number | null;
  entryId?: number | null;
  conversationTitle?: string | null;
  speaker: string;
  speakerColor?: string | null;
  text: string;
  englishText?: string | null;
  comments?: string | null;
  checkText?: string | null;
  checkSuccess?: boolean | null;
  checkSkill?: string | null;
  language?: string | null;
  timestamp: number;
}

export interface DialogueOption {
  index: number;
  text: string;
  englishText?: string | null;
  enabled: boolean;
}

export interface SaveProgress {
  saveFileName: string;
  updatedAt: number;
  areaId: string;
  areaLabel: string;
  day: number;
  timeFormatted: string;
  isKimInParty: boolean;
  lastActiveTask?: string | null;
  activeTasks: string[];
  completedTaskCount: number;
  activeThoughts: string[];
  topSkills: Array<{ key: string; name: string; value: number }>;
}

export interface AppSettings {
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  temperature: number | null;
  topP: number | null;
  frequencyPenalty: number | null;
  presencePenalty: number | null;
  maxTokens: number | null;
  reasoningEffort: ReasoningEffort;
  hotkey: string;
  theme: ThemeId;
  chatMode: ChatMode;
  bgAlpha: number;
  fontSize: number;
  windowSizeMode: WindowSizeMode;
  customWindowWidth: number;
  customWindowHeight: number;
  port: number;
  spoilerMode: SystemPromptMode;
  customSystemPrompt: string;
  showEnglish: boolean;
  glossaryHighlight: boolean;
  saveDir: string;
  gameDir: string;
  fallbackLogPath?: string;
  windowBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  orbPosition?: {
    x: number;
    y: number;
  };
}

export type GlossaryCategory = '世界观' | '政治/哲学' | '派系/人物' | '其他';

export interface GlossaryEntry {
  id: string;
  term: string;
  category: GlossaryCategory;
  summary: string;
  sourceLine?: string;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  contextBrief?: string;
  reasoning?: string;
  isStreaming?: boolean;
  error?: boolean;
  timestamp: number;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  boundConversation?: string | null;
  lastFocusLineId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  contextBrief?: string;
}

export interface AskRequest {
  requestId: string;
  question: string;
  focusLineId?: string | null;
  includeLiveContext?: boolean;
  history?: ConversationTurn[];
}

export interface UpdateSettingsResult {
  settings: AppSettings;
  hotkeyError?: string;
}

export interface StreamChunkEvent {
  requestId: string;
  delta?: string;
  reasoningDelta?: string;
  done?: boolean;
  error?: string;
}

export interface ModStatus {
  connected: boolean;
  lastSeenAt: number | null;
  modVersion: string | null;
  port: number;
  activeConversation: string | null;
}

export interface CompanionSnapshot {
  lines: DialogueLine[];
  options: DialogueOption[];
  modStatus: ModStatus;
  saveProgress: SaveProgress | null;
  settings: AppSettings;
  glossary: GlossaryEntry[];
  sessions: ChatSession[];
}

export type ArtCategory = 'portrait' | 'skill' | 'item' | 'illustration';

export interface ArtAssetItem {
  id: string;
  name: string;
  displayName: string;
  zhName?: string | null;
  category: ArtCategory;
  sourceGroup: string;
  containerPath: string;
  width: number;
  height: number;
  isSmallVariant: boolean;
  language?: string | null;
}

export interface ArtIndexResult {
  ok: boolean;
  gameDir: string;
  items: ArtAssetItem[];
  error?: string;
  extractorMissing?: boolean;
}

export interface ArtRenderResult {
  ok: boolean;
  id: string;
  dataUrl?: string;
  width?: number;
  height?: number;
  error?: string;
}

export interface ArtExportProgress {
  requestId: string;
  done: number;
  total: number;
  currentName: string;
}

export interface ArtExportResult {
  ok: boolean;
  canceled?: boolean;
  outDir?: string;
  exported: number;
  failed: number;
  error?: string;
}

export interface PickGameDirResult {
  canceled?: boolean;
  gameDir?: string;
  error?: string;
}
