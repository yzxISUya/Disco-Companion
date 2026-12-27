import type {
  AppSettings,
  AskRequest,
  DialogueLine,
  DialogueOption,
  SaveProgress,
  StreamChunkEvent,
} from './types';

function buildSystemPrompt(settings: AppSettings, progress: SaveProgress | null): string {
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

  const progressBlock = progress
    ? `【玩家当前进度锚点（仅用于防剧透判断）】
- 当前时间：第 ${progress.day} 天 ${progress.timeFormatted}
- 当前区域：${progress.areaLabel} (${progress.areaId})
- 金·曷城是否在队：${progress.isKimInParty ? '是' : '否'}
- 最近活跃任务：${progress.lastActiveTask ?? '无'}
- 进行中任务标识：${progress.activeTasks.slice(0, 10).join(', ') || '无'}
- 玩家高点数技能：${progress.topSkills.map((s) => `${s.name}(${s.value})`).join('、') || '未知'}`
    : `【玩家当前进度锚点】未检测到本地存档，默认按前期（第 1 天马丁内斯）保守防剧透处理。`;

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

function formatDialogueContext(
  lines: DialogueLine[],
  options: DialogueOption[],
  focusLineId?: string | null,
  includeOptions?: boolean,
): string {
  const recent = lines.slice(-24);
  const focusLine = focusLineId ? lines.find((l) => l.id === focusLineId) : recent[recent.length - 1];

  const transcript = recent
    .map((l, idx) => {
      const marker = focusLine && l.id === focusLine.id ? '>>> [焦点台词] ' : '';
      const checkPart = l.checkText ? ` ${l.checkText}` : '';
      const enPart = l.englishText ? `\n    (EN: ${l.englishText})` : '';
      return `${idx + 1}. ${marker}[${l.speaker}]${checkPart}: ${l.text}${enPart}`;
    })
    .join('\n');

  let out = '';
  if (recent.length > 0) {
    out += `=== 最近对话记录（按时间顺序）===\n${transcript}\n`;
  } else {
    out += `=== 最近对话记录 ===\n（暂无实时捕获台词，直接按玩家问题作答）\n`;
  }

  if (focusLine) {
    out += `\n=== 当前选中的焦点台词 ===\n[${focusLine.speaker}]: ${focusLine.text}`;
    if (focusLine.englishText) {
      out += `\n英文原文: ${focusLine.englishText}`;
    }
    if (focusLine.checkText) {
      out += `\n检定信息: ${focusLine.checkText}`;
    }
    out += '\n';
  }

  if ((includeOptions || options.length > 0) && options.length > 0) {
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

function buildUserPrompt(req: AskRequest, contextText: string): string {
  switch (req.actionType) {
    case 'metaphor':
      return `${contextText}\n请重点拆解【焦点台词】及其上下文中的**政治哲学隐喻、历史文化影射、意识形态反讽和双关语**（如有英文原文请结合对照），用直白易懂的话说明游戏在讽刺或表达什么。`;
    case 'lore':
      return `${contextText}\n请提取【焦点台词】及最近几句中出现的**架空世界观专有名词、地名、组织派系或人物**，逐条给出简明的不剧透背景科普，帮我记住它们之间的关系。`;
    case 'plain':
      return `${contextText}\n请把【焦点台词】和这几轮意识流/拗口对话**翻译成最直白的大白话**，用 2~4 句话告诉我：说话人到底在表达什么态度、传递了什么关键信息？`;
    case 'options':
      return `${contextText}\n请逐条简析【当前可见对话选项】各自代表的**语气、潜台词或意识形态倾向**，帮我理解选不同选项在表达什么立场（注意：不要剧透具体的后续剧情结果）。`;
    case 'custom':
    default:
      return `${contextText}\n玩家提问：${(req.question ?? '').trim()}`;
  }
}

export class LlmClient {
  private readonly activeControllers = new Map<string, AbortController>();

  abort(requestId: string): void {
    const ctrl = this.activeControllers.get(requestId);
    if (ctrl) {
      ctrl.abort();
      this.activeControllers.delete(requestId);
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
    if (!settings.apiKey.trim()) {
      onChunk({
        requestId: req.requestId,
        error: '尚未配置 API Key。请点击右上角“设置”填入 DeepSeek（或其他 OpenAI 兼容服务）的 API Key。',
        done: true,
      });
      return;
    }

    const baseUrl = settings.apiBaseUrl.trim().replace(/\/+$/, '');
    const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;

    const systemPrompt = buildSystemPrompt(settings, progress);
    const contextText = formatDialogueContext(lines, options, req.focusLineId, req.includeOptions);
    const userPrompt = buildUserPrompt(req, contextText);

    const controller = new AbortController();
    this.activeControllers.set(req.requestId, controller);

    try {
      const body: Record<string, unknown> = {
        model: settings.model.trim() || 'deepseek-chat',
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };

      // deepseek-reasoner ignores/rejects temperature on some endpoints; keep temperature for standard chat models
      if (!String(body.model).includes('reasoner')) {
        body.temperature = 0.4;
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.apiKey.trim()}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        onChunk({
          requestId: req.requestId,
          error: `模型接口返回 HTTP ${resp.status}: ${errBody.slice(0, 300) || resp.statusText}`,
          done: true,
        });
        return;
      }

      if (!resp.body) {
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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n/);
        buffer = events.pop() ?? '';

        for (const rawLine of events) {
          const line = rawLine.trim();
          if (!line || !line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (dataStr === '[DONE]') {
            onChunk({ requestId: req.requestId, done: true });
            return;
          }
          try {
            const parsed = JSON.parse(dataStr) as any;
            const delta = parsed.choices?.[0]?.delta;
            if (!delta) continue;
            const contentDelta = typeof delta.content === 'string' ? delta.content : undefined;
            const reasoningDelta =
              typeof delta.reasoning_content === 'string' ? delta.reasoning_content : undefined;
            if (contentDelta || reasoningDelta) {
              onChunk({
                requestId: req.requestId,
                delta: contentDelta,
                reasoningDelta,
              });
            }
          } catch {
            // Skip malformed SSE keepalive chunks
          }
        }
      }

      onChunk({ requestId: req.requestId, done: true });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        onChunk({ requestId: req.requestId, done: true });
      } else {
        onChunk({
          requestId: req.requestId,
          error: `请求失败: ${err?.message ?? String(err)}`,
          done: true,
        });
      }
    } finally {
      this.activeControllers.delete(req.requestId);
    }
  }
}
