using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Il2CppInterop.Runtime.InteropTypes.Arrays;
using LocalizationCustomSystem;
using PixelCrushers.DialogueSystem;
using UnityEngine;

namespace DiscoCompanion.Mod;

internal static class DialogueHooks
{
    private static readonly Regex RichTextTagRegex = new(
        @"</?(?:(?:color|b|i|u|s|size|mark|link|sprite|align|indent|margin|voffset|cspace|font|material|nobr|noparse|page|pos|rotate|space|style|sub|sup|width|alpha)(?=[=\s/>])[^>]*|#[0-9a-fA-F]{3,8})>",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static readonly Regex MultiSpaceRegex = new(@"[ \t]{2,}", RegexOptions.Compiled);

    internal static volatile bool IsQuitting;

    private static string? _lastLineKey;
    private static long _lastLineTicks;
    private static string? _lastResponsesKey;
    private static long _lastResponsesTicks;
    private static string? _currentConversationTitle;
    private static volatile bool _inConversation;

    internal static void ResetState()
    {
        IsQuitting = false;
        _inConversation = false;
        _currentConversationTitle = null;
        _lastLineKey = null;
        _lastLineTicks = 0;
        _lastResponsesKey = null;
        _lastResponsesTicks = 0;
    }

    public static void PrefixOnExitGame()
    {
        Plugin.BeginShutdown("GameQuit");
    }

    public static void PostfixAddToLogFinalEntry(FinalEntry entry)
    {
        if (IsQuitting) return;
        try
        {
            if (entry == null) return;

            string rawText = entry.spokenLine ?? string.Empty;
            if (string.IsNullOrWhiteSpace(rawText) && entry.entry != null)
            {
                rawText = entry.entry.currentLocalizedDialogueText ?? string.Empty;
            }
            string cleanText = CleanText(rawText);
            string? checkText = entry.HasCheck ? CleanText(entry.checkText ?? entry.checkResult?.CheckText() ?? string.Empty) : null;
            if (string.IsNullOrWhiteSpace(cleanText) && string.IsNullOrWhiteSpace(checkText))
                return;

            string speaker = CleanText(TryGetSpeakerName(entry));
            string? speakerColor = TryGetSpeakerColorHex(entry);

            int? conversationId = null;
            int? entryId = null;
            string? englishText = null;

            DialogueEntry? de = entry.entry;
            if (de != null)
            {
                conversationId = de.conversationID;
                entryId = de.id;
                englishText = TryGetEnglishText(de, cleanText);
            }

            string? comments = null;
            if (entry.HasComment)
            {
                var c = CleanText(entry.GetCommentString() ?? string.Empty);
                if (!string.IsNullOrWhiteSpace(c)) comments = c;
            }

            bool? checkSuccess = null;
            string? checkSkill = null;
            if (entry.HasCheck && entry.checkResult != null)
            {
                checkSuccess = entry.checkResult.IsSuccess;
                var skill = CleanText(entry.checkResult.SkillName() ?? string.Empty);
                if (!string.IsNullOrWhiteSpace(skill)) checkSkill = skill;
            }

            string dedupKey = $"{conversationId}:{entryId}:{speaker}:{cleanText}:{checkText}";
            if (IsDuplicate(dedupKey, ref _lastLineKey, ref _lastLineTicks, 2000))
                return;

            string? convTitle = TryGetConversationTitle();

            Plugin.Dispatcher?.Enqueue(new
            {
                type = "line",
                kind = "dialogue",
                conversationId,
                entryId,
                conversationTitle = convTitle,
                speaker = string.IsNullOrWhiteSpace(speaker) ? "旁白" : speaker,
                speakerColor,
                text = cleanText,
                englishText,
                comments,
                checkText = string.IsNullOrWhiteSpace(checkText) ? null : checkText,
                checkSuccess,
                checkSkill,
                language = TryGetCurrentLanguage(),
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });
        }
        catch (Exception ex)
        {
            Plugin.Log?.LogWarning($"[AddToLog(FinalEntry)] {ex.Message}");
        }
    }

    public static void PostfixAddToLogString(string text)
    {
        if (IsQuitting) return;
        try
        {
            string cleanText = CleanText(text ?? string.Empty);
            if (string.IsNullOrWhiteSpace(cleanText)) return;

            string dedupKey = $"ann:{cleanText}";
            if (IsDuplicate(dedupKey, ref _lastLineKey, ref _lastLineTicks, 2000))
                return;

            Plugin.Dispatcher?.Enqueue(new
            {
                type = "line",
                kind = "annotation",
                conversationTitle = TryGetConversationTitle(),
                speaker = "系统提示",
                speakerColor = "#9CA3AF",
                text = cleanText,
                language = TryGetCurrentLanguage(),
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });
        }
        catch (Exception ex)
        {
            Plugin.Log?.LogWarning($"[AddToLog(string)] {ex.Message}");
        }
    }

    public static void PostfixOnConversationStart(Transform actor)
    {
        if (IsQuitting) return;
        try
        {
            _inConversation = true;
            string? convTitle = TryGetConversationTitle(forceReadActive: true);
            _currentConversationTitle = convTitle;
            string? actorName = actor != null ? actor.name : null;

            Plugin.Dispatcher?.Enqueue(new
            {
                type = "conversation_start",
                conversationTitle = convTitle,
                actorName,
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });
        }
        catch (Exception ex)
        {
            Plugin.Log?.LogWarning($"[OnConversationStart] {ex.Message}");
        }
    }

    public static void PostfixOnConversationEnd(Transform actor)
    {
        if (IsQuitting) return;
        try
        {
            string? endedTitle = _currentConversationTitle ?? TryGetConversationTitle(forceReadActive: true);
            _inConversation = false;
            _currentConversationTitle = null;

            Plugin.Dispatcher?.Enqueue(new
            {
                type = "conversation_end",
                conversationTitle = endedTitle,
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });
        }
        catch (Exception ex)
        {
            Plugin.Log?.LogWarning($"[OnConversationEnd] {ex.Message}");
        }
    }

    public static void PostfixOnConversationResponseMenu(Il2CppReferenceArray<Response> responses)
    {
        if (IsQuitting) return;
        try
        {
            if (responses == null || responses.Length == 0) return;

            var items = new List<object>();
            var keyParts = new List<string>();
            int idx = 1;

            for (int i = 0; i < responses.Length; i++)
            {
                var r = responses[i];
                if (r == null) continue;

                string rawText = r.formattedText?.text ?? string.Empty;
                if (string.IsNullOrWhiteSpace(rawText) && r.destinationEntry != null)
                {
                    rawText = r.destinationEntry.currentLocalizedMenuText
                        ?? r.destinationEntry.currentLocalizedDialogueText
                        ?? r.destinationEntry.MenuText
                        ?? r.destinationEntry.DialogueText
                        ?? string.Empty;
                }

                string clean = CleanText(rawText);
                if (string.IsNullOrWhiteSpace(clean)) continue;

                string? enText = r.destinationEntry != null
                    ? TryGetEnglishOptionText(r.destinationEntry, clean)
                    : null;

                keyParts.Add(clean);
                items.Add(new
                {
                    index = idx++,
                    text = clean,
                    englishText = enText,
                    enabled = r.enabled,
                });
            }

            if (items.Count == 0) return;

            string dedupKey = string.Join("|", keyParts);
            if (IsDuplicate(dedupKey, ref _lastResponsesKey, ref _lastResponsesTicks, 1500))
                return;

            Plugin.Dispatcher?.Enqueue(new
            {
                type = "responses",
                conversationTitle = TryGetConversationTitle(),
                options = items,
                timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });
        }
        catch (Exception ex)
        {
            Plugin.Log?.LogWarning($"[OnConversationResponseMenu] {ex.Message}");
        }
    }

    private static string TryGetSpeakerName(FinalEntry entry)
    {
        try
        {
            var name = entry.GetSpeakerName();
            if (!string.IsNullOrWhiteSpace(name)) return name;
        }
        catch { }

        return entry.speakerName ?? string.Empty;
    }

    private static string? TryGetSpeakerColorHex(FinalEntry entry)
    {
        try
        {
            Color c = entry.GetSpeakerColor();
            if (c.a <= 0.01f && c.r <= 0.01f && c.g <= 0.01f && c.b <= 0.01f)
                return null;
            int r = Mathf.Clamp(Mathf.RoundToInt(c.r * 255f), 0, 255);
            int g = Mathf.Clamp(Mathf.RoundToInt(c.g * 255f), 0, 255);
            int b = Mathf.Clamp(Mathf.RoundToInt(c.b * 255f), 0, 255);
            return $"#{r:X2}{g:X2}{b:X2}";
        }
        catch
        {
            return null;
        }
    }

    private static string? TryGetEnglishText(DialogueEntry de, string displayedText)
    {
        try
        {
            string? raw = de.DialogueText;
            if (!string.IsNullOrWhiteSpace(raw))
            {
                string clean = CleanText(raw);
                if (IsDistinctEnglish(clean, displayedText))
                    return clean;
            }

            string? articyId = Field.LookupValue(de.fields, "Articy Id");
            if (!string.IsNullOrWhiteSpace(articyId))
            {
                string? localized = LocalizationManager.GetLocalizedTerm($"Dialogue Text/{articyId}", "English");
                if (!string.IsNullOrWhiteSpace(localized))
                {
                    string clean = CleanText(localized);
                    if (IsDistinctEnglish(clean, displayedText))
                        return clean;
                }
            }
        }
        catch
        {
            // Optional enrichment — never fail line capture
        }
        return null;
    }

    private static string? TryGetEnglishOptionText(DialogueEntry de, string displayedText)
    {
        try
        {
            string? raw = !string.IsNullOrWhiteSpace(de.MenuText) ? de.MenuText : de.DialogueText;
            if (!string.IsNullOrWhiteSpace(raw))
            {
                string clean = CleanText(raw);
                if (IsDistinctEnglish(clean, displayedText))
                    return clean;
            }

            string? articyId = Field.LookupValue(de.fields, "Articy Id");
            if (!string.IsNullOrWhiteSpace(articyId))
            {
                string? localized = LocalizationManager.GetLocalizedTerm($"Menu Text/{articyId}", "English");
                if (string.IsNullOrWhiteSpace(localized))
                    localized = LocalizationManager.GetLocalizedTerm($"Dialogue Text/{articyId}", "English");
                if (!string.IsNullOrWhiteSpace(localized))
                {
                    string clean = CleanText(localized);
                    if (IsDistinctEnglish(clean, displayedText))
                        return clean;
                }
            }
        }
        catch { }
        return null;
    }

    private static bool IsDistinctEnglish(string candidate, string displayed)
    {
        if (string.IsNullOrWhiteSpace(candidate)) return false;
        if (string.Equals(candidate, displayed, StringComparison.OrdinalIgnoreCase)) return false;
        // Avoid returning raw I2 keys like "Dialogue Text/0x01000..."
        if (candidate.StartsWith("Dialogue Text/", StringComparison.OrdinalIgnoreCase)
            || candidate.StartsWith("Menu Text/", StringComparison.OrdinalIgnoreCase))
            return false;
        return true;
    }

    private static bool IsConversationActiveNow()
    {
        if (_inConversation) return true;
        try
        {
            return DialogueManager.isConversationActive;
        }
        catch
        {
            return false;
        }
    }

    private static string? TryGetConversationTitle(bool forceReadActive = false)
    {
        if (!forceReadActive && !IsConversationActiveNow())
            return null;

        try
        {
            var title = DialogueManager.lastConversationStarted;
            if (!string.IsNullOrWhiteSpace(title)) return title;
        }
        catch { }
        return _currentConversationTitle;
    }

    private static string? TryGetCurrentLanguage()
    {
        try
        {
            return LocalizationManager.GetCurrentLanguageName();
        }
        catch
        {
            return null;
        }
    }

    private static bool IsDuplicate(string key, ref string? lastKey, ref long lastTicks, int windowMs)
    {
        long now = DateTime.UtcNow.Ticks;
        if (lastKey == key && (now - lastTicks) < TimeSpan.FromMilliseconds(windowMs).Ticks)
            return true;
        lastKey = key;
        lastTicks = now;
        return false;
    }

    internal static string CleanText(string input)
    {
        if (string.IsNullOrEmpty(input)) return string.Empty;
        string stripped = RichTextTagRegex.Replace(input, string.Empty);
        stripped = stripped.Replace("\r\n", "\n").Replace("\r", "\n");
        stripped = MultiSpaceRegex.Replace(stripped, " ");
        return stripped.Trim();
    }
}
