using System;
using System.IO;
using System.Reflection;
using System.Threading;
using BepInEx;
using BepInEx.Configuration;
using BepInEx.Logging;
using BepInEx.Unity.IL2CPP;
using DiscoPages.Elements.Dialogue;
using HarmonyLib;
using Il2CppInterop.Runtime.InteropTypes.Arrays;
using Il2CppInterop.Runtime.Runtime;
using PixelCrushers.DialogueSystem;
using UnityEngine;

namespace DiscoCompanion.Mod;

[BepInPlugin(PluginGuid, PluginName, PluginVersion)]
public sealed class Plugin : BasePlugin
{
    public const string PluginGuid = "com.discocompanion.mod";
    public const string PluginName = "Disco Companion Exporter";
    public const string PluginVersion = "0.1.2";

    internal static new ManualLogSource? Log;
    internal static EventDispatcher? Dispatcher;

    private static int _shutdownStarted;
    private Harmony? _harmony;

    public override void Load()
    {
        Log = base.Log;
        DisableIl2CppObjectPoolCaching();
        DialogueHooks.ResetState();
        Interlocked.Exchange(ref _shutdownStarted, 0);

        ConfigEntry<string> endpointUrl = Config.Bind(
            "Companion",
            "EndpointUrl",
            "http://127.0.0.1:17890/events",
            "Local HTTP endpoint of the Disco Companion overlay app.");

        ConfigEntry<bool> writeFallbackLog = Config.Bind(
            "Companion",
            "WriteFallbackLog",
            true,
            "Also append captured dialogue events to a local JSONL file next to the plugin.");

        string? fallbackPath = writeFallbackLog.Value
            ? Path.Combine(Paths.PluginPath, "DiscoCompanion", "dialogue_stream.jsonl")
            : null;

        Dispatcher = new EventDispatcher(endpointUrl.Value, fallbackPath, Log);
        _harmony = new Harmony(PluginGuid);

        AppDomain.CurrentDomain.ProcessExit += (_, _) => BeginShutdown("ProcessExit");

        int patched = 0;

        // Clean quit hooks: stop background HTTP/tasks and mute dialogue hooks before Unity teardown
        patched += TryPatchPrefix(
            typeof(GameLevelCommand),
            nameof(GameLevelCommand.DoExitGame),
            Type.EmptyTypes,
            nameof(DialogueHooks.PrefixOnExitGame));

        patched += TryPatchPrefix(
            typeof(GameLevelCommand),
            nameof(GameLevelCommand.OnQuitToDesktop),
            Type.EmptyTypes,
            nameof(DialogueHooks.PrefixOnExitGame));

        patched += TryPatchPrefix(
            typeof(Application),
            "Internal_ApplicationQuit",
            Type.EmptyTypes,
            nameof(DialogueHooks.PrefixOnExitGame));

        // Primary dialogue output funnel (covers both classic PC UI and PageSystem UI)
        patched += TryPatchPostfix(
            typeof(LogRenderer),
            nameof(LogRenderer.AddToLog),
            new[] { typeof(FinalEntry) },
            nameof(DialogueHooks.PostfixAddToLogFinalEntry));

        patched += TryPatchPostfix(
            typeof(LogRenderer),
            nameof(LogRenderer.AddToLog),
            new[] { typeof(string) },
            nameof(DialogueHooks.PostfixAddToLogString));

        // Classic PC ConversationLogger
        patched += TryPatchPostfix(
            typeof(Sunshine.ConversationLogger),
            nameof(Sunshine.ConversationLogger.OnConversationStart),
            new[] { typeof(Transform) },
            nameof(DialogueHooks.PostfixOnConversationStart));

        patched += TryPatchPostfix(
            typeof(Sunshine.ConversationLogger),
            nameof(Sunshine.ConversationLogger.OnConversationEnd),
            new[] { typeof(Transform) },
            nameof(DialogueHooks.PostfixOnConversationEnd));

        patched += TryPatchPostfix(
            typeof(Sunshine.ConversationLogger),
            nameof(Sunshine.ConversationLogger.OnConversationResponseMenu),
            new[] { typeof(Il2CppReferenceArray<Response>) },
            nameof(DialogueHooks.PostfixOnConversationResponseMenu));

        // PageSystem (Controller / Steam Deck UI) fallback hooks
        patched += TryPatchPostfix(
            typeof(ConversationLoggerPageSystem),
            nameof(ConversationLoggerPageSystem.OnConversationStart),
            new[] { typeof(Transform) },
            nameof(DialogueHooks.PostfixOnConversationStart));

        patched += TryPatchPostfix(
            typeof(ConversationLoggerPageSystem),
            nameof(ConversationLoggerPageSystem.OnConversationEnd),
            new[] { typeof(Transform) },
            nameof(DialogueHooks.PostfixOnConversationEnd));

        patched += TryPatchPostfix(
            typeof(ConversationLoggerPageSystem),
            nameof(ConversationLoggerPageSystem.OnConversationResponseMenu),
            new[] { typeof(Il2CppReferenceArray<Response>) },
            nameof(DialogueHooks.PostfixOnConversationResponseMenu));

        Log.LogInfo($"{PluginName} v{PluginVersion} loaded ({patched}/11 hooks active). Endpoint: {endpointUrl.Value}");
    }

    private static void DisableIl2CppObjectPoolCaching()
    {
        try
        {
            // Il2CppInterop 1.4.6 only installs GarbageCollector_RunFinalizer_Patch when
            // InjectorHelpers.Setup() is triggered by ClassInjector. Pure Harmony plugins never
            // trigger it, so Il2CppObjectPool.Get() calls GC.ReRegisterForFinalize on objects
            // without finalizers and later crashes GameAssembly.dll in the GC Finalizer thread.
            Type poolType = typeof(Il2CppObjectPool);
            MethodInfo? setter = AccessTools.PropertySetter(poolType, "DisableCaching");
            MethodInfo? getter = AccessTools.PropertyGetter(poolType, "DisableCaching");

            if (setter != null)
            {
                setter.Invoke(null, new object[] { true });
            }
            else
            {
                FieldInfo? field = AccessTools.Field(poolType, "<DisableCaching>k__BackingField");
                field?.SetValue(null, true);
            }

            bool confirmed = getter != null && getter.Invoke(null, null) is bool b && b;
            if (confirmed)
            {
                Log?.LogInfo("Disabled Il2CppObjectPool caching (prevents unhooked GC Finalizer crash).");
            }
            else
            {
                Log?.LogWarning("Could not confirm Il2CppObjectPool.DisableCaching == true; check Il2CppInterop version.");
            }
        }
        catch (Exception ex)
        {
            Log?.LogWarning($"Failed to disable Il2CppObjectPool caching: {ex.Message}");
        }
    }

    internal static void BeginShutdown(string reason)
    {
        if (Interlocked.Exchange(ref _shutdownStarted, 1) != 0) return;
        DialogueHooks.IsQuitting = true;
        try
        {
            Dispatcher?.Dispose();
            Dispatcher = null;
        }
        catch { }
    }

    public override bool Unload()
    {
        BeginShutdown("Unload");
        try
        {
            _harmony?.UnpatchSelf();
        }
        catch { }
        return base.Unload();
    }

    private int TryPatchPrefix(Type targetType, string methodName, Type[] paramTypes, string prefixMethodName)
    {
        try
        {
            MethodInfo? target = AccessTools.Method(targetType, methodName, paramTypes);
            if (target == null)
            {
                Log?.LogWarning($"Method not found: {targetType.FullName}.{methodName}");
                return 0;
            }

            MethodInfo? prefix = AccessTools.Method(typeof(DialogueHooks), prefixMethodName);
            if (prefix == null)
            {
                Log?.LogError($"Prefix not found: DialogueHooks.{prefixMethodName}");
                return 0;
            }

            _harmony!.Patch(target, prefix: new HarmonyMethod(prefix));
            Log?.LogInfo($"Patched (Prefix) {targetType.Name}.{methodName}");
            return 1;
        }
        catch (Exception ex)
        {
            Log?.LogWarning($"Failed to patch (Prefix) {targetType.Name}.{methodName}: {ex.Message}");
            return 0;
        }
    }

    private int TryPatchPostfix(Type targetType, string methodName, Type[] paramTypes, string postfixMethodName)
    {
        try
        {
            MethodInfo? target = AccessTools.Method(targetType, methodName, paramTypes);
            if (target == null)
            {
                Log?.LogWarning($"Method not found: {targetType.FullName}.{methodName}");
                return 0;
            }

            MethodInfo? postfix = AccessTools.Method(typeof(DialogueHooks), postfixMethodName);
            if (postfix == null)
            {
                Log?.LogError($"Postfix not found: DialogueHooks.{postfixMethodName}");
                return 0;
            }

            _harmony!.Patch(target, postfix: new HarmonyMethod(postfix));
            Log?.LogInfo($"Patched {targetType.Name}.{methodName}");
            return 1;
        }
        catch (Exception ex)
        {
            Log?.LogWarning($"Failed to patch {targetType.Name}.{methodName}: {ex.Message}");
            return 0;
        }
    }
}
