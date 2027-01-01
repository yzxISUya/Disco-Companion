import type {
  AppSettings,
  AskRequest,
  DialogueLine,
  DialogueOption,
  SaveProgress,
  StreamChunkEvent,
} from './types';

const CONTEXT_WINDOW_SIZE = 24;
const CONTEXT_BEFORE_FOCUS = 16;
const CONTEXT_AFTER_FOCUS = 7;
const CONNECT_TIMEOUT_MS = 45_000;
const STREAM_IDLE_TIMEOUT_MS = 60_000;
const MAX_HISTORY_TURN_CHARS = 2000;

function isLocalEndpoint(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl.trim());
    const host = u.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

function usesMaxCompletionTokens(model: string): boolean {
  const bare = model.trim().toLowerCase().split('/').pop() ?? '';
  return /^(o1|o3|o4|gpt-5)(\b|[-_.])/.test(bare);
}

const CONTINUOUS_REPEAT_RE = /([\p{L}\p{N}][^\n]{2,58}?)\1{7,}/u;
const WORD_TOKEN_RE = /[\p{L}\p{N}_-]{3,}/gu;

/**
 * Detects pathological LLM repetition loops (e.g., "compartmentalized compartmentalized...")
 * in the trailing window of streamed text so we can abort early and save tokens.
 */
export function detectRepetitionLoop(text: string): boolean {
  if (text.length < 120) return false;
  const tail = text.slice(-420);

  // 1. Direct contiguous substring repetition (covers both CJK and Latin loops)
  if (CONTINUOUS_REPEAT_RE.test(tail)) {
    return true;
  }

  // 2. Dominant single-word repetition in the trailing window (covers noisy variants like
  //    "compartmentalized / compartment / alized" oscillating together)
  const words = tail.toLowerCase().match(WORD_TOKEN_RE);
  if (words && words.length >= 16) {
    const counts = new Map<string, number>();
    let totalChars = 0;
    for (const w of words) {
      totalChars += w.length;
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    // Top-1 word dominates >= 12 occurrences and > 50% of tail word chars
    const [topWord, topCount] = sorted[0];
    if (topCount >= 12 && topWord.length * topCount >= totalChars * 0.5) {
      return true;
    }
    // Top-2 oscillating tokens (e.g. "compartmentalized" + "alized") dominate > 68%
    if (sorted.length >= 2) {
      const topTwoCount = sorted[0][1] + sorted[1][1];
      const topTwoChars = sorted[0][0].length * sorted[0][1] + sorted[1][0].length * sorted[1][1];
      if (topTwoCount >= 18 && topTwoChars >= totalChars * 0.68) {
        return true;
      }
    }
  }

  return false;
}

function buildSystemPrompt(settings: AppSettings, progress: SaveProgress | null): string {
  const progressBlock = progress
    ? `【玩家当前进度锚点（仅用于防剧透判断）】
- 当前时间：第 ${progress.day} 天 ${progress.timeFormatted}
- 当前区域：${progress.areaLabel} (${progress.areaId})
- 金·曷城是否在队：${progress.isKimInParty ? '是' : '否'}
- 最近活跃任务：${progress.lastActiveTask ?? '无'}
- 进行中任务标识：${progress.activeTasks.slice(0, 10).join(', ') || '无'}
- 玩家高点数技能：${progress.topSkills.map((s) => `${s.name}(${s.value})`).join('、') || '未知'}`
    : `【玩家当前进度锚点】未检测到本地存档，默认按前期（第 1 天马丁内斯）保守防剧透处理。`;

  if (settings.spoilerMode === 'custom' && settings.customSystemPrompt.trim()) {
    return `${settings.customSystemPrompt.trim()}\n\n${progressBlock}`;
  }

  const spoilerRules =
    settings.spoilerMode === 'strict'
      ? `【严格零剧透规则】
- 只解释当前对话字面含义、现实政治哲学/历史隐喻，以及仅基于已提供对话记录梳理人物关系。
- 不主动补充未在当前对话中展开的世界观背景。
- 严禁透露凶手、凶案真相、NPC 隐藏身份、后续章节事件、灰域深层真相或任何结局分支。`
      : `【适度科普 + 严格防主线剧透规则】
- 允许展开：现实政治哲学概念与意识形态戏谑（如康米/马克思主义、自由主义/极自由主义、道德主义/中间派、法西斯/复古民族主义）、历史文化隐喻（如巴黎公社、冷战、东欧转型、黑色侦探片典故）、结合英文原文拆解双关语；以及**不涉及案情与反转的基础世界观常识**（如瑞瓦肖的地理与公社历史概要、联盟/道德国际、野松公司与码头工会的公开对立、灰域的入门级表层概念）。
- 严格禁区（绝对不可剧透）：凶案真凶与作案细节、主角的隐藏过去与真实姓名/情感往事（除非已出现在下方对话中）、NPC 的隐藏立场/幕后身份、灰域与主线后期反转、未到达区域剧情及结局走向。
- 当用户问题触及剧透禁区时，必须直接说明“该问题涉及后续剧情悬念，按当前进度暂不剧透”，只能基于已看到的对话线索做开放式分析。`;

  return `你是《极乐迪斯科（Disco Elysium）》的专属防剧透阅读理解伴侣。玩家的痛点是：游戏中大量政治哲学/历史文化隐喻、意识形态反讽，以及架空世界观专有名词和人物派系难以理解与记忆。

${spoilerRules}

${progressBlock}

【输出风格要求】
1. 禁止寒暄、客套和废话，直接进入核心解释。
2. 先用 1~2 句大白话给出核心意思，再用清晰小点拆解：
   - **隐喻/政治梗**：对应现实中的什么思想、历史或反讽笑点（用通俗例子，别堆砌更晦涩的学术黑话）。
   - **专有名词/背景**：出现架空词或派系时给出简明卡片式解释（1~2 句，不剧透）。
3. 如果上下文提供了英文原文（EN），有翻译损耗或双关语时简要指出。
4. 篇幅紧凑，优先控制在 150~350 字（除非用户明确要求详讲）。`;
}

export function formatDialogueContext(
  lines: DialogueLine[],
  options: DialogueOption[],
  focusLineId?: string | null,
): string {
  if (lines.length === 0) {
    return `=== 最近对话记录 ===\n（暂无实时捕获台词，直接按玩家问题作答）\n`;
  }

  let focusIdx = focusLineId ? lines.findIndex((l) => l.id === focusLineId) : -1;
  if (focusIdx < 0) {
    focusIdx = lines.length - 1;
  }
  const focusLine = lines[focusIdx];

  // Build a centered window around the focused line so scrolling back beyond the latest 24 lines keeps nearby context
  let start = Math.max(0, focusIdx - CONTEXT_BEFORE_FOCUS);
  let end = Math.min(lines.length, focusIdx + CONTEXT_AFTER_FOCUS + 1);
  if (end - start < CONTEXT_WINDOW_SIZE) {
    if (start === 0) {
      end = Math.min(lines.length, start + CONTEXT_WINDOW_SIZE);
    } else if (end === lines.length) {
      start = Math.max(0, end - CONTEXT_WINDOW_SIZE);
    }
  }

  const windowLines = lines.slice(start, end);
  const transcript = windowLines
    .map((l, idx) => {
      const marker = l.id === focusLine.id ? '>>> [焦点台词] ' : '';
      const checkPart = l.checkText ? ` ${l.checkText}` : '';
      const enPart = l.englishText ? `\n    (EN: ${l.englishText})` : '';
      return `${start + idx + 1}. ${marker}[${l.speaker}]${checkPart}: ${l.text}${enPart}`;
    })
    .join('\n');

  const isNearLatest = focusIdx >= lines.length - 3;
  const sectionHeader = isNearLatest
    ? '=== 最近对话记录（按时间顺序）==='
    : `=== 焦点台词附近对话记录（第 ${start + 1}–${end} 句 / 共 ${lines.length} 句）===`;

  let out = `${sectionHeader}\n${transcript}\n`;

  out += `\n=== 当前选中的焦点台词 ===\n[${focusLine.speaker}]: ${focusLine.text}`;
  if (focusLine.englishText) {
    out += `\n英文原文: ${focusLine.englishText}`;
  }
  if (focusLine.checkText) {
    out += `\n检定信息: ${focusLine.checkText}`;
  }
  out += '\n';

  // Only attach live response choices when focusing near the current end of the dialogue
  if (isNearLatest && options.length > 0) {
    out += `\n=== 当前可见对话选项 ===\n`;
    out += options
      .map((o) => {
        const en = o.englishText ? ` (EN: ${o.englishText})` : '';
        return `${o.index}. ${o.text}${en}`;
      })
      .join('\n');
    out += '\n';
  }

  return out;
}

function buildUserPrompt(req: AskRequest, contextText: string | null): string {
  if (!contextText) {
    return `（本次为历史会话延续提问，未附加当前游戏实时台词）\n\n玩家提问：${req.question.trim()}`;
  }
  return `${contextText}\n玩家提问：${req.question.trim()}`;
}

interface ActiveRequestEntry {
  controller: AbortController;
  markManualAbort: () => void;
}

export class LlmClient {
  private readonly activeRequests = new Map<string, ActiveRequestEntry>();

  abort(requestId: string): void {
    const entry = this.activeRequests.get(requestId);
    if (entry) {
      entry.markManualAbort();
      entry.controller.abort();
      this.activeRequests.delete(requestId);
    }
  }

  async streamAsk(
    req: AskRequest,
    settings: AppSettings,
    lines: DialogueLine[],
    options: DialogueOption[],
    progress: SaveProgress | null,
    onChunk: (event: StreamChunkEvent) => void,
  ): Promise<void> {
    const baseUrl = settings.apiBaseUrl.trim().replace(/\/+$/, '');
    if (!baseUrl) {
      onChunk({
        requestId: req.requestId,
        error: '尚未配置 API Base URL。请点击右上角“设置”填入 OpenAI 兼容接口地址。',
        done: true,
      });
      return;
    }

    const apiKey = settings.apiKey.trim();
    if (!apiKey && !isLocalEndpoint(baseUrl)) {
      onChunk({
        requestId: req.requestId,
        error: '尚未配置 API Key。请点击右上角“设置”填入 OpenAI 兼容服务的 API Key（本机 Ollama/LM Studio 地址可留空）。',
        done: true,
      });
      return;
    }

    const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;

    const systemPrompt = buildSystemPrompt(settings, progress);
    const contextText =
      req.includeLiveContext === false
        ? null
        : formatDialogueContext(lines, options, req.focusLineId);
    const userPrompt = buildUserPrompt(req, contextText);

    // Include up to 14 prior turns (7 Q&A pairs) from the current session, capping per-turn length
    // so an unusually long reply can never poison or blow up subsequent follow-ups.
    const priorMessages = (req.history ?? [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
      .slice(-14)
      .map((m) => {
        const clipped =
          m.content.length > MAX_HISTORY_TURN_CHARS
            ? `${m.content.slice(0, MAX_HISTORY_TURN_CHARS)}…（过长已截断）`
            : m.content;
        return {
          role: m.role,
          content:
            m.role === 'user' && m.contextBrief
              ? `[当时焦点台词] ${m.contextBrief}\n玩家提问：${clipped}`
              : clipped,
        };
      });

    const controller = new AbortController();
    let abortReason: 'manual' | 'connect_timeout' | 'idle_timeout' | 'repetition_loop' | null = null;
    let timeoutHandle: NodeJS.Timeout | null = null;
    let accumulatedContent = '';
    let repetitionCheckCursor = 0;

    const resetTimer = (ms: number, reason: 'connect_timeout' | 'idle_timeout') => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      timeoutHandle = setTimeout(() => {
        if (!abortReason) {
          abortReason = reason;
          controller.abort();
        }
      }, ms);
    };

    const clearTimer = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
    };

    this.activeRequests.set(req.requestId, {
      controller,
      markManualAbort: () => {
        abortReason = 'manual';
      },
    });

    const processSseLine = (rawLine: string): boolean => {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) return false;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') {
        onChunk({ requestId: req.requestId, done: true });
        return true;
      }
      try {
        const parsed = JSON.parse(dataStr) as any;
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) return false;
        const contentDelta = typeof delta.content === 'string' ? delta.content : undefined;
        const reasoningDelta =
          typeof delta.reasoning_content === 'string'
            ? delta.reasoning_content
            : typeof delta.reasoning === 'string'
              ? delta.reasoning
              : undefined;
        if (contentDelta || reasoningDelta) {
          if (contentDelta) {
            accumulatedContent += contentDelta;
            if (
              accumulatedContent.length >= 120 &&
              accumulatedContent.length - repetitionCheckCursor >= 32
            ) {
              repetitionCheckCursor = accumulatedContent.length;
              if (detectRepetitionLoop(accumulatedContent)) {
                abortReason = 'repetition_loop';
                controller.abort();
                onChunk({
                  requestId: req.requestId,
                  delta: '\n\n> [检测到模型输出陷入重复循环，已自动中止]',
                  done: true,
                });
                return true;
              }
            }
          }
          onChunk({
            requestId: req.requestId,
            delta: contentDelta,
            reasoningDelta,
          });
        }
      } catch {
        // Skip malformed SSE keepalive chunks
      }
      return false;
    };

    try {
      const modelName = settings.model.trim() || 'deepseek-flash';
      const body: Record<string, unknown> = {
        model: modelName,
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          ...priorMessages,
          { role: 'user', content: userPrompt },
        ],
      };

      if (typeof settings.temperature === 'number' && Number.isFinite(settings.temperature)) {
        body.temperature = settings.temperature;
      }
      if (typeof settings.topP === 'number' && Number.isFinite(settings.topP)) {
        body.top_p = settings.topP;
      }
      if (
        typeof settings.frequencyPenalty === 'number' &&
        Number.isFinite(settings.frequencyPenalty)
      ) {
        body.frequency_penalty = settings.frequencyPenalty;
      }
      if (
        typeof settings.presencePenalty === 'number' &&
        Number.isFinite(settings.presencePenalty)
      ) {
        body.presence_penalty = settings.presencePenalty;
      }
      if (typeof settings.maxTokens === 'number' && Number.isFinite(settings.maxTokens)) {
        if (usesMaxCompletionTokens(modelName)) {
          body.max_completion_tokens = Math.round(settings.maxTokens);
        } else {
          body.max_tokens = Math.round(settings.maxTokens);
        }
      }
      if (settings.reasoningEffort) {
        body.reasoning_effort = settings.reasoningEffort;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      resetTimer(CONNECT_TIMEOUT_MS, 'connect_timeout');
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!resp.ok) {
        clearTimer();
        const errBody = await resp.text().catch(() => '');
        onChunk({
          requestId: req.requestId,
          error: `模型接口返回 HTTP ${resp.status}: ${errBody.slice(0, 300) || resp.statusText}`,
          done: true,
        });
        return;
      }

      if (!resp.body) {
        clearTimer();
        onChunk({
          requestId: req.requestId,
          error: '模型响应流为空。',
          done: true,
        });
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      resetTimer(STREAM_IDLE_TIMEOUT_MS, 'idle_timeout');
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          resetTimer(STREAM_IDLE_TIMEOUT_MS, 'idle_timeout');
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n/);
          buffer = events.pop() ?? '';

          for (const rawLine of events) {
            if (processSseLine(rawLine)) {
              clearTimer();
              void reader.cancel().catch(() => {});
              return;
            }
          }
        }

        // Flush residual UTF-8 bytes and parse any final SSE line without trailing newline
        buffer += decoder.decode();
        if (buffer.trim()) {
          for (const rawLine of buffer.split(/\r?\n/)) {
            if (processSseLine(rawLine)) {
              clearTimer();
              return;
            }
          }
        }

        clearTimer();
        onChunk({ requestId: req.requestId, done: true });
      } finally {
        reader.releaseLock();
      }
    } catch (err: any) {
      clearTimer();
      if (abortReason === 'repetition_loop') {
        // Done chunk with notice was already emitted when the loop was tripped
        return;
      } else if (abortReason === 'manual') {
        onChunk({ requestId: req.requestId, done: true });
      } else if (abortReason === 'connect_timeout') {
        onChunk({
          requestId: req.requestId,
          error: `连接模型接口超时（超过 ${CONNECT_TIMEOUT_MS / 1000} 秒未响应），请检查网络或 API Base URL。`,
          done: true,
        });
      } else if (abortReason === 'idle_timeout') {
        onChunk({
          requestId: req.requestId,
          error: `流式响应中断（超过 ${STREAM_IDLE_TIMEOUT_MS / 1000} 秒未收到新数据），请重试。`,
          done: true,
        });
      } else if (err?.name === 'AbortError') {
        onChunk({ requestId: req.requestId, done: true });
      } else {
        onChunk({
          requestId: req.requestId,
          error: `请求失败: ${err?.message ?? String(err)}`,
          done: true,
        });
      }
    } finally {
      clearTimer();
      this.activeRequests.delete(req.requestId);
    }
  }
}
