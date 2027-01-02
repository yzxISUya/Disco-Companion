using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using AssetsTools.NET;
using AssetsTools.NET.Extra;
using AssetsTools.NET.Texture;

namespace DiscoArtExtractor;

internal sealed record ArtAssetRecord(
    string Id,
    string Name,
    string DisplayName,
    string? ZhName,
    string Category,
    string SourceGroup,
    string BundleRelativePath,
    string ContainerPath,
    int Width,
    int Height,
    string Format,
    bool IsSprite,
    bool IsSmallVariant,
    string? Language,
    long PathId,
    int FileIndex,
    int CropX,
    int CropY,
    int CropW,
    int CropH,
    long TexturePathId
);

internal sealed record PublicArtAsset(
    string Id,
    string Name,
    string DisplayName,
    string? ZhName,
    string Category,
    string SourceGroup,
    string ContainerPath,
    int Width,
    int Height,
    bool IsSmallVariant,
    string? Language
);

internal static class Program
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false,
    };

    private static readonly Dictionary<string, string> SkillZhNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["logic"] = "逻辑思维",
        ["encyclopedia"] = "博学多闻",
        ["rhetoric"] = "能说会道",
        ["drama"] = "故弄玄虚",
        ["conceptualization"] = "标新立异",
        ["visual-calculus"] = "见微知著",
        ["visual_calculus"] = "见微知著",
        ["visualcalculus"] = "见微知著",
        ["volition"] = "平心定气",
        ["inland-empire"] = "内陆帝国",
        ["inland_empire"] = "内陆帝国",
        ["inlandempire"] = "内陆帝国",
        ["empathy"] = "通情达理",
        ["authority"] = "争强好胜",
        ["esprit-de-corps"] = "同舟共济",
        ["esprit_de_corps"] = "同舟共济",
        ["espritdecorps"] = "同舟共济",
        ["suggestion"] = "循循善诱",
        ["endurance"] = "钢筋铁骨",
        ["pain-threshold"] = "坚忍不拔",
        ["pain_threshold"] = "坚忍不拔",
        ["painthreshold"] = "坚忍不拔",
        ["physical-instrument"] = "强身健体",
        ["physical_instrument"] = "强身健体",
        ["physicalinstrument"] = "强身健体",
        ["electrochemistry"] = "食髓知味",
        ["shivers"] = "天人感应",
        ["half-light"] = "疑神疑鬼",
        ["half_light"] = "疑神疑鬼",
        ["halflight"] = "疑神疑鬼",
        ["hand-eye-coordination"] = "眼明手巧",
        ["hand_eye_coordination"] = "眼明手巧",
        ["handeyecoordination"] = "眼明手巧",
        ["he_coordination"] = "眼明手巧",
        ["he-coordination"] = "眼明手巧",
        ["perception"] = "五感发达",
        ["reaction-speed"] = "反应速度",
        ["reaction_speed"] = "反应速度",
        ["reactionspeed"] = "反应速度",
        ["reaction"] = "反应速度",
        ["savoir-faire"] = "鬼祟玲珑",
        ["savoir_faire"] = "鬼祟玲珑",
        ["savoirfaire"] = "鬼祟玲珑",
        ["interfacing"] = "能工巧匠",
        ["composure"] = "从容自若",
    };

    private static readonly Dictionary<string, string> KnownIllustrationZhNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["no-truce-loading-screen-wide"] = "加载画面原画 1（瑞瓦肖）",
        ["no-truce-loading-screenv2-wide"] = "加载画面原画 2（马丁内斯）",
        ["no-truce-loading-screen-wide3"] = "加载画面原画 3",
        ["disco_elysium"] = "主标题插画（含标题字）",
        ["disco_elysium_clean"] = "主标题插画（纯净无字版）",
        ["photo_hanged"] = "吊人案现场照片",
        ["photo_phasmid"] = "竹节虫照片",
        ["tequila_face"] = "龙舌兰日落（镜中脸）",
        ["lobby_backdrop"] = "褴褛飞旋大厅背景",
        ["furies"] = "复仇女神插画（英文）",
        ["furies-zh"] = "复仇女神插画（中文）",
        ["f1screen_wide"] = "键位说明宽屏插画（英文）",
        ["f1screen_wide-zh"] = "键位说明宽屏插画（中文）",
        ["loading-panel"] = "加载面板底图（英文）",
        ["loading-panel-zh"] = "加载面板底图（中文）",
        ["viscal-samaran-zh"] = "见微知著：萨马拉推演图（中文）",
        ["viscal-samaran"] = "见微知著：萨马拉推演图（英文）",
        ["viscal-fencecrash-zh"] = "见微知著：冲破围栏推演图（中文）",
        ["viscal-fencecrash"] = "见微知著：冲破围栏推演图（英文）",
        ["viscal-nest-zh"] = "见微知著：狙击巢穴推演图（中文）",
        ["viscal-nest"] = "见微知著：狙击巢穴推演图（英文）",
        ["viscal-footprints-label_8pairs-zh"] = "见微知著：足迹标注（中文）",
        ["viscal-footprints-label_8pairs"] = "见微知著：足迹标注（英文）",
        ["viscal-footprintsl-label-footprints-zh"] = "见微知著：足迹说明图（中文）",
        ["viscal-footprintsl-label-footprints"] = "见微知著：足迹说明图（英文）",
    };

    private static readonly Dictionary<string, string> CategoryFolders = new(StringComparer.OrdinalIgnoreCase)
    {
        ["portrait"] = "人物肖像",
        ["skill"] = "技能原画",
        ["item"] = "物品与书籍插画",
        ["illustration"] = "剧情与加载插画",
    };

    public static int Main(string[] args)
    {
        Console.InputEncoding = Encoding.UTF8;
        Console.OutputEncoding = Encoding.UTF8;

        if (args.Length == 0)
        {
            WriteJson(new { ok = false, error = "Usage: DiscoArtExtractor <index|thumb|export|serve> --game-dir <path> [...]" });
            return 1;
        }

        string command = args[0].ToLowerInvariant();
        string? gameDir = GetArg(args, "--game-dir");

        try
        {
            if (command == "serve")
            {
                return RunServeLoop(gameDir);
            }

            if (string.IsNullOrWhiteSpace(gameDir))
            {
                WriteJson(new { ok = false, error = "Missing --game-dir argument." });
                return 1;
            }

            using var extractor = new DiscoAssetExtractor(gameDir);

            switch (command)
            {
                case "index":
                {
                    var items = extractor.ScanIndex();
                    WriteJson(new
                    {
                        ok = true,
                        gameDir = extractor.GameDir,
                        count = items.Count,
                        items = items.Select(ToPublic).ToList(),
                    });
                    return 0;
                }
                case "thumb":
                {
                    string? id = GetArg(args, "--id");
                    string? outPath = GetArg(args, "--out");
                    int maxSize = int.TryParse(GetArg(args, "--max-size"), out int ms) ? ms : 280;
                    if (string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(outPath))
                    {
                        WriteJson(new { ok = false, error = "Missing --id or --out argument." });
                        return 1;
                    }
                    extractor.ScanIndex();
                    var res = extractor.ExtractSingle(id, outPath, maxSize);
                    WriteJson(res);
                    return res.Ok ? 0 : 1;
                }
                case "export":
                {
                    string? outDir = GetArg(args, "--out-dir");
                    string? idsRaw = GetArg(args, "--ids");
                    bool groupByCategory = !string.Equals(GetArg(args, "--flat"), "true", StringComparison.OrdinalIgnoreCase);
                    if (string.IsNullOrWhiteSpace(outDir) || string.IsNullOrWhiteSpace(idsRaw))
                    {
                        WriteJson(new { ok = false, error = "Missing --out-dir or --ids argument." });
                        return 1;
                    }
                    var ids = idsRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                    extractor.ScanIndex();
                    var results = extractor.ExportBatch(ids, outDir, groupByCategory, null);
                    WriteJson(new
                    {
                        ok = true,
                        outDir,
                        exported = results.Count(r => r.Ok),
                        failed = results.Count(r => !r.Ok),
                        files = results,
                    });
                    return 0;
                }
                default:
                    WriteJson(new { ok = false, error = $"Unknown command: {command}" });
                    return 1;
            }
        }
        catch (Exception ex)
        {
            WriteJson(new { ok = false, error = ex.Message });
            return 1;
        }
    }

    private static int RunServeLoop(string? initialGameDir)
    {
        DiscoAssetExtractor? extractor = null;
        try
        {
            if (!string.IsNullOrWhiteSpace(initialGameDir) && Directory.Exists(initialGameDir))
            {
                extractor = new DiscoAssetExtractor(initialGameDir);
            }

            WriteJson(new { type = "ready", version = "0.1.0" });

            string? line;
            while ((line = Console.ReadLine()) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;

                string? reqId = null;
                try
                {
                    using var doc = JsonDocument.Parse(line);
                    var root = doc.RootElement;
                    reqId = root.TryGetProperty("reqId", out var ridEl) ? ridEl.GetString() : null;
                    string op = root.TryGetProperty("op", out var opEl) ? (opEl.GetString() ?? "") : "";

                    if (op == "quit")
                    {
                        WriteJson(new { reqId, ok = true });
                        break;
                    }

                    string? reqGameDir = root.TryGetProperty("gameDir", out var gdEl) ? gdEl.GetString() : null;
                    if (!string.IsNullOrWhiteSpace(reqGameDir))
                    {
                        string norm = Path.GetFullPath(reqGameDir);
                        if (extractor == null || !string.Equals(extractor.GameDir, norm, StringComparison.OrdinalIgnoreCase))
                        {
                            extractor?.Dispose();
                            extractor = new DiscoAssetExtractor(norm);
                        }
                    }

                    if (extractor == null)
                    {
                        WriteJson(new { reqId, ok = false, error = "未设置有效的游戏目录（GameDir）。" });
                        continue;
                    }

                    switch (op)
                    {
                        case "index":
                        {
                            bool force = root.TryGetProperty("force", out var fEl) && fEl.ValueKind == JsonValueKind.True;
                            var items = extractor.ScanIndex(force);
                            WriteJson(new
                            {
                                reqId,
                                ok = true,
                                gameDir = extractor.GameDir,
                                count = items.Count,
                                items = items.Select(ToPublic).ToList(),
                            });
                            break;
                        }
                        case "render":
                        {
                            string id = root.GetProperty("id").GetString() ?? "";
                            string outPath = root.GetProperty("outPath").GetString() ?? "";
                            int maxSize = root.TryGetProperty("maxSize", out var msEl) && msEl.TryGetInt32(out int ms) ? ms : 0;
                            if (!extractor.HasIndex) extractor.ScanIndex();
                            var res = extractor.ExtractSingle(id, outPath, maxSize);
                            WriteJson(new
                            {
                                reqId,
                                ok = res.Ok,
                                id = res.Id,
                                path = res.Path,
                                width = res.Width,
                                height = res.Height,
                                error = res.Error,
                            });
                            break;
                        }
                        case "export":
                        {
                            string outDir = root.GetProperty("outDir").GetString() ?? "";
                            bool groupByCategory = !root.TryGetProperty("groupByCategory", out var gEl)
                                || gEl.ValueKind != JsonValueKind.False;
                            var ids = new List<string>();
                            if (root.TryGetProperty("ids", out var idsEl) && idsEl.ValueKind == JsonValueKind.Array)
                            {
                                foreach (var item in idsEl.EnumerateArray())
                                {
                                    string? s = item.GetString();
                                    if (!string.IsNullOrWhiteSpace(s)) ids.Add(s);
                                }
                            }

                            if (!extractor.HasIndex) extractor.ScanIndex();
                            var results = extractor.ExportBatch(
                                ids,
                                outDir,
                                groupByCategory,
                                (done, total, currentName) =>
                                {
                                    WriteJson(new
                                    {
                                        type = "progress",
                                        reqId,
                                        done,
                                        total,
                                        currentName,
                                    });
                                });

                            WriteJson(new
                            {
                                reqId,
                                ok = true,
                                outDir,
                                exported = results.Count(r => r.Ok),
                                failed = results.Count(r => !r.Ok),
                                files = results,
                            });
                            break;
                        }
                        default:
                            WriteJson(new { reqId, ok = false, error = $"Unknown op: {op}" });
                            break;
                    }
                }
                catch (Exception ex)
                {
                    WriteJson(new { reqId, ok = false, error = ex.Message });
                }
            }
            return 0;
        }
        finally
        {
            extractor?.Dispose();
        }
    }

    private static PublicArtAsset ToPublic(ArtAssetRecord r) => new(
        r.Id,
        r.Name,
        r.DisplayName,
        r.ZhName,
        r.Category,
        r.SourceGroup,
        r.ContainerPath,
        r.Width,
        r.Height,
        r.IsSmallVariant,
        r.Language
    );

    private static string? GetArg(string[] args, string flag)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase))
                return args[i + 1];
        }
        return null;
    }

    private static void WriteJson(object payload)
    {
        Console.WriteLine(JsonSerializer.Serialize(payload, JsonOptions));
        Console.Out.Flush();
    }

    internal static string? TryMapSkillZhName(string baseName)
    {
        string key = baseName;
        if (key.StartsWith("portrait_", StringComparison.OrdinalIgnoreCase))
            key = key["portrait_".Length..];

        int rankIdx = key.IndexOf("_rank", StringComparison.OrdinalIgnoreCase);
        if (rankIdx > 0)
        {
            key = key[..rankIdx];
        }

        if (SkillZhNames.TryGetValue(key, out string? zh))
            return zh;

        return null;
    }

    internal static string? TryMapIllustrationZhName(string baseName)
    {
        return KnownIllustrationZhNames.TryGetValue(baseName, out string? zh) ? zh : null;
    }

    internal static string GetCategoryFolderName(string category)
    {
        return CategoryFolders.TryGetValue(category, out string? folder) ? folder : "其他";
    }
}

internal sealed record ExtractResult(
    bool Ok,
    string Id,
    string? Path = null,
    int Width = 0,
    int Height = 0,
    string? Error = null
);

internal sealed class DiscoAssetExtractor : IDisposable
{
    private readonly AssetsManager _am = new();
    private readonly Dictionary<string, (BundleFileInstance Bundle, Dictionary<int, AssetsFileInstance> Files)> _loadedBundles =
        new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, ArtAssetRecord> _recordsById = new(StringComparer.Ordinal);
    private List<ArtAssetRecord> _orderedRecords = new();

    public string GameDir { get; }
    public string DataDir { get; }
    public bool HasIndex => _orderedRecords.Count > 0;

    public DiscoAssetExtractor(string gameDir)
    {
        GameDir = Path.GetFullPath(gameDir);
        DataDir = Path.Combine(GameDir, "disco_Data");
        if (!Directory.Exists(DataDir))
        {
            throw new DirectoryNotFoundException($"在目录中未找到 disco_Data：{GameDir}");
        }
    }

    public List<ArtAssetRecord> ScanIndex(bool force = false)
    {
        if (!force && _orderedRecords.Count > 0)
            return _orderedRecords;

        _recordsById.Clear();
        var collected = new List<ArtAssetRecord>();

        // 1. Addressables art bundles (portraits, 24 skill portraits, inventory big & small art, loading screens)
        string aaWinDir = Path.Combine(DataDir, "StreamingAssets", "aa", "StandaloneWindows64");
        if (Directory.Exists(aaWinDir))
        {
            string[] aaPatterns =
            {
                "portraits_assets_all_*.bundle",
                "defaultlocalgroup_assets_all_*.bundle",
                "invetory_icons_assets_all_*.bundle",
                "inventory_icons_assets_all_*.bundle",
                "loadingscreens_assets_all_*.bundle",
            };
            var seenBundles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string pattern in aaPatterns)
            {
                foreach (string bundlePath in Directory.GetFiles(aaWinDir, pattern))
                {
                    if (seenBundles.Add(bundlePath))
                    {
                        ScanBundle(bundlePath, "addressables", null, collected);
                    }
                }
            }
        }

        // 2. Classic AssetBundles: shared story illustrations & localized Chinese/English illustrations
        string abWinDir = Path.Combine(DataDir, "StreamingAssets", "AssetBundles", "Windows");
        string sharedContent = Path.Combine(abWinDir, "shared", "content.bundle");
        if (File.Exists(sharedContent))
        {
            ScanBundle(sharedContent, "shared_content", null, collected);
        }

        string zhImages = Path.Combine(abWinDir, "images", "chinese");
        if (File.Exists(zhImages))
        {
            ScanBundle(zhImages, "localized_images", "zh", collected);
        }

        string enImages = Path.Combine(abWinDir, "images", "english");
        if (File.Exists(enImages))
        {
            ScanBundle(enImages, "localized_images", "en", collected);
        }

        // Mark small variants in inventory_icons when a corresponding "_big" version exists
        var bigInventoryBaseNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var r in collected)
        {
            if (r.Category == "item" && r.Name.EndsWith("_big", StringComparison.OrdinalIgnoreCase))
            {
                bigInventoryBaseNames.Add(r.Name[..^4]);
            }
        }

        var normalized = new List<ArtAssetRecord>(collected.Count);
        foreach (var r in collected)
        {
            bool isSmall = r.Category == "item"
                && !r.Name.EndsWith("_big", StringComparison.OrdinalIgnoreCase)
                && bigInventoryBaseNames.Contains(r.Name);

            var finalRecord = isSmall ? r with { IsSmallVariant = true } : r;
            normalized.Add(finalRecord);
            _recordsById[finalRecord.Id] = finalRecord;
        }

        // Stable sort: category priority -> non-small first -> DisplayName
        int CatOrder(string c) => c switch
        {
            "portrait" => 0,
            "skill" => 1,
            "illustration" => 2,
            "item" => 3,
            _ => 4,
        };

        normalized.Sort((a, b) =>
        {
            int c = CatOrder(a.Category).CompareTo(CatOrder(b.Category));
            if (c != 0) return c;
            int s = a.IsSmallVariant.CompareTo(b.IsSmallVariant);
            if (s != 0) return s;
            return string.Compare(a.DisplayName, b.DisplayName, StringComparison.OrdinalIgnoreCase);
        });

        _orderedRecords = normalized;
        return _orderedRecords;
    }

    private void ScanBundle(string fullBundlePath, string sourceGroup, string? language, List<ArtAssetRecord> output)
    {
        string relBundlePath = Path.GetRelativePath(DataDir, fullBundlePath).Replace('\\', '/');
        var (bundleInst, files) = EnsureBundleLoaded(relBundlePath);

        foreach (var (fileIdx, fileInst) in files)
        {
            var afile = fileInst.file;
            if (!afile.Metadata.TypeTreeEnabled) continue;

            // Read AssetBundle root container map (path -> PPtr)
            var containerPathsByPathId = new Dictionary<long, string>();
            foreach (var abInfo in afile.GetAssetsOfType(AssetClassID.AssetBundle))
            {
                var abField = _am.GetBaseField(fileInst, abInfo);
                var containerArr = abField["m_Container"]["Array"];
                if (containerArr.IsDummy) continue;

                foreach (var pair in containerArr.Children)
                {
                    string assetPath = pair["first"].AsString;
                    var assetPtr = pair["second"]["asset"];
                    if (assetPtr.IsDummy) continue;
                    int ptrFileId = assetPtr["m_FileID"].AsInt;
                    long ptrPathId = assetPtr["m_PathID"].AsLong;
                    if (ptrFileId == 0 && ptrPathId != 0 && !string.IsNullOrWhiteSpace(assetPath))
                    {
                        containerPathsByPathId.TryAdd(ptrPathId, assetPath);
                    }
                }
            }

            // Build lookup of Texture2D metadata (without decoding pixels!)
            var texMetaByPathId = new Dictionary<long, (string Name, int Width, int Height, string Format)>();
            foreach (var texInfo in afile.GetAssetsOfType(AssetClassID.Texture2D))
            {
                try
                {
                    var bf = _am.GetBaseField(fileInst, texInfo);
                    string name = bf["m_Name"].AsString;
                    int w = bf["m_Width"].AsInt;
                    int h = bf["m_Height"].AsInt;
                    int fmtId = bf["m_TextureFormat"].AsInt;
                    string fmt = Enum.IsDefined(typeof(TextureFormat), fmtId)
                        ? ((TextureFormat)fmtId).ToString()
                        : fmtId.ToString();
                    texMetaByPathId[texInfo.PathId] = (name, w, h, fmt);
                }
                catch
                {
                    // Skip unreadable texture header
                }
            }

            // Track textures already represented by a full-texture entry so we don't duplicate Texture2D + Sprite
            var indexedTexturePathIds = new HashSet<long>();
            var indexedContainerPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            // Pass 1: Direct Texture2D entries listed in m_Container
            foreach (var (pathId, containerPath) in containerPathsByPathId)
            {
                if (!texMetaByPathId.TryGetValue(pathId, out var meta)) continue;
                if (!ShouldIncludeAsset(sourceGroup, containerPath, meta.Name, meta.Width, meta.Height)) continue;

                var rec = BuildRecord(
                    sourceGroup,
                    relBundlePath,
                    fileIdx,
                    pathId,
                    pathId,
                    containerPath,
                    meta.Name,
                    meta.Width,
                    meta.Height,
                    meta.Format,
                    isSprite: false,
                    cropX: 0,
                    cropY: 0,
                    cropW: 0,
                    cropH: 0,
                    language);

                if (rec != null)
                {
                    output.Add(rec);
                    indexedTexturePathIds.Add(pathId);
                    indexedContainerPaths.Add(containerPath);
                }
            }

            // Pass 2: Sprite entries in m_Container whose backing Texture2D wasn't directly listed (or needs sub-rect crop)
            foreach (var spriteInfo in afile.GetAssetsOfType(AssetClassID.Sprite))
            {
                if (!containerPathsByPathId.TryGetValue(spriteInfo.PathId, out string? containerPath))
                    continue;
                if (indexedContainerPaths.Contains(containerPath))
                    continue;

                try
                {
                    var sf = _am.GetBaseField(fileInst, spriteInfo);
                    string spriteName = sf["m_Name"].AsString;
                    var rd = sf["m_RD"];
                    var texPtr = rd["texture"];
                    if (texPtr.IsDummy) continue;
                    int texFileId = texPtr["m_FileID"].AsInt;
                    long texPathId = texPtr["m_PathID"].AsLong;
                    if (texFileId != 0 || texPathId == 0) continue;
                    if (!texMetaByPathId.TryGetValue(texPathId, out var texMeta)) continue;

                    var rect = rd["textureRect"];
                    int cx = (int)Math.Round(rect["x"].AsFloat);
                    int cy = (int)Math.Round(rect["y"].AsFloat);
                    int cw = (int)Math.Round(rect["width"].AsFloat);
                    int ch = (int)Math.Round(rect["height"].AsFloat);

                    if (cw <= 0 || ch <= 0)
                    {
                        cx = 0;
                        cy = 0;
                        cw = texMeta.Width;
                        ch = texMeta.Height;
                    }

                    bool isFullTex = cx == 0 && cy == 0 && cw == texMeta.Width && ch == texMeta.Height;
                    if (isFullTex && indexedTexturePathIds.Contains(texPathId))
                        continue;

                    if (!ShouldIncludeAsset(sourceGroup, containerPath, spriteName, cw, ch))
                        continue;

                    var rec = BuildRecord(
                        sourceGroup,
                        relBundlePath,
                        fileIdx,
                        spriteInfo.PathId,
                        texPathId,
                        containerPath,
                        spriteName,
                        cw,
                        ch,
                        texMeta.Format,
                        isSprite: !isFullTex,
                        cropX: isFullTex ? 0 : cx,
                        cropY: isFullTex ? 0 : cy,
                        cropW: isFullTex ? 0 : cw,
                        cropH: isFullTex ? 0 : ch,
                        language);

                    if (rec != null)
                    {
                        output.Add(rec);
                        indexedContainerPaths.Add(containerPath);
                        if (isFullTex) indexedTexturePathIds.Add(texPathId);
                    }
                }
                catch
                {
                    // Skip unreadable sprite
                }
            }
        }
    }

    private static bool ShouldIncludeAsset(string sourceGroup, string containerPath, string name, int w, int h)
    {
        if (w < 32 || h < 32) return false;
        string lowerPath = containerPath.ToLowerInvariant();
        string lowerName = name.ToLowerInvariant();

        if (sourceGroup == "addressables")
        {
            return lowerPath.Contains("/npc_portraits/")
                || lowerPath.Contains("/inventory_icons/")
                || lowerPath.Contains("/ui/textures/no-truce-loading-screen");
        }

        if (sourceGroup == "shared_content")
        {
            // Keep illustrations/backgrounds; exclude SDF font atlases, UI buttons, and blank white placeholder
            if (lowerName.StartsWith("button") || lowerName == "whiteness")
                return false;
            return lowerPath.Contains("/dialogue images/")
                || lowerPath.Contains("/backgrounds/")
                || (!lowerPath.Contains("font") && !lowerPath.Contains("sdf") && Math.Max(w, h) >= 256);
        }

        if (sourceGroup == "localized_images")
        {
            // Exclude UI chrome buttons / small labels; keep dialogue illustrations, viscal diagrams, wide screens
            if (lowerPath.Contains("/localizedbuttons/") || lowerName.StartsWith("button"))
                return false;
            if (lowerName.Contains("continue-") || lowerName.Contains("skill_levelup") || lowerName.Contains("skill_crown"))
                return false;
            if (lowerName.StartsWith("inv_") || lowerName.StartsWith("container_back") || lowerName.StartsWith("label_") || lowerName.StartsWith("map_label"))
                return false;

            return lowerPath.Contains("/dialogue images/")
                || lowerPath.Contains("/_viscal/")
                || lowerPath.Contains("/backgrounds/")
                || lowerName.Contains("loading-panel")
                || Math.Max(w, h) >= 512;
        }

        return false;
    }

    private static ArtAssetRecord? BuildRecord(
        string sourceGroup,
        string relBundlePath,
        int fileIdx,
        long pathId,
        long texturePathId,
        string containerPath,
        string assetName,
        int width,
        int height,
        string format,
        bool isSprite,
        int cropX,
        int cropY,
        int cropW,
        int cropH,
        string? language)
    {
        string lowerPath = containerPath.ToLowerInvariant();
        string fileStem = Path.GetFileNameWithoutExtension(containerPath);
        string cleanName = string.IsNullOrWhiteSpace(fileStem) ? assetName : fileStem;

        string category;
        string? zhName = null;

        if (lowerPath.Contains("/npc_portraits/"))
        {
            zhName = Program.TryMapSkillZhName(cleanName);
            category = zhName != null ? "skill" : "portrait";
        }
        else if (lowerPath.Contains("/inventory_icons/"))
        {
            category = "item";
        }
        else
        {
            category = "illustration";
            zhName = Program.TryMapIllustrationZhName(cleanName);
        }

        string displayName = HumanizeName(cleanName, category);
        string bundleTag = Path.GetFileNameWithoutExtension(relBundlePath);
        int hashSep = bundleTag.LastIndexOf('_');
        if (hashSep > 0 && bundleTag.Length - hashSep >= 16)
            bundleTag = bundleTag[..hashSep];
        string id = $"{sourceGroup}:{bundleTag}:{fileIdx}:{pathId}:{cleanName.ToLowerInvariant()}";

        return new ArtAssetRecord(
            Id: id,
            Name: cleanName,
            DisplayName: displayName,
            ZhName: zhName,
            Category: category,
            SourceGroup: sourceGroup,
            BundleRelativePath: relBundlePath,
            ContainerPath: containerPath,
            Width: width,
            Height: height,
            Format: format,
            IsSprite: isSprite,
            IsSmallVariant: false,
            Language: language,
            PathId: pathId,
            FileIndex: fileIdx,
            CropX: cropX,
            CropY: cropY,
            CropW: cropW,
            CropH: cropH,
            TexturePathId: texturePathId
        );
    }

    private static string HumanizeName(string name, string category)
    {
        string s = name;
        if (category is "portrait" or "skill" && s.StartsWith("portrait_", StringComparison.OrdinalIgnoreCase))
            s = s["portrait_".Length..];
        if (category == "skill")
        {
            int rankIdx = s.IndexOf("_rank", StringComparison.OrdinalIgnoreCase);
            if (rankIdx > 0) s = s[..rankIdx];
            if (string.Equals(s, "he_coordination", StringComparison.OrdinalIgnoreCase))
                return "Hand/Eye Coordination";
            if (string.Equals(s, "reaction", StringComparison.OrdinalIgnoreCase))
                return "Reaction Speed";
        }
        if (category == "item" && s.EndsWith("_big", StringComparison.OrdinalIgnoreCase))
            s = s[..^4];

        s = s.Replace('_', ' ').Replace('-', ' ').Trim();
        if (string.IsNullOrEmpty(s)) return name;

        var parts = s.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        for (int i = 0; i < parts.Length; i++)
        {
            string p = parts[i];
            if (p.Length > 0 && char.IsLower(p[0]))
            {
                parts[i] = char.ToUpperInvariant(p[0]) + p[1..];
            }
        }
        return string.Join(' ', parts);
    }

    public ExtractResult ExtractSingle(string id, string outPath, int maxSize = 0)
    {
        if (!_recordsById.TryGetValue(id, out var rec))
            return new ExtractResult(false, id, Error: $"未找到资源 ID: {id}");

        try
        {
            var (_, files) = EnsureBundleLoaded(rec.BundleRelativePath);
            if (!files.TryGetValue(rec.FileIndex, out var fileInst))
                return new ExtractResult(false, id, Error: $"资产文件索引无效: {rec.FileIndex}");

            var texInfo = fileInst.file.GetAssetInfo(rec.TexturePathId);
            if (texInfo == null)
                return new ExtractResult(false, id, Error: $"未找到 Texture2D (PathId={rec.TexturePathId})");

            var texBase = _am.GetBaseField(fileInst, texInfo);
            var texFile = TextureFile.ReadTextureFile(texBase);
            byte[]? encoded = texFile.FillPictureData(fileInst);
            if (encoded == null || encoded.Length == 0)
                return new ExtractResult(false, id, Error: $"未能读取纹理像素流 ({rec.Format})");

            byte[]? decodedRgba = texFile.DecodeTextureRaw(encoded, useBgra: false);
            if (decodedRgba == null || decodedRgba.Length == 0)
                return new ExtractResult(false, id, Error: $"纹理解码失败 ({rec.Format})");

            var (rgba, w, h) = PngEncoder.PrepareRgbaTopDown(
                decodedRgba,
                texFile.m_Width,
                texFile.m_Height,
                rec.IsSprite ? rec.CropX : 0,
                rec.IsSprite ? rec.CropY : 0,
                rec.IsSprite ? rec.CropW : 0,
                rec.IsSprite ? rec.CropH : 0);

            if (maxSize > 0)
            {
                (rgba, w, h) = PngEncoder.ResizeToFit(rgba, w, h, maxSize);
            }

            CompressionLevel level = maxSize > 0 ? CompressionLevel.Fastest : CompressionLevel.Optimal;
            PngEncoder.WritePngFile(outPath, rgba, w, h, level);
            return new ExtractResult(true, id, outPath, w, h);
        }
        catch (Exception ex)
        {
            return new ExtractResult(false, id, Error: ex.Message);
        }
    }

    public List<ExtractResult> ExportBatch(
        IReadOnlyList<string> ids,
        string outDir,
        bool groupByCategory,
        Action<int, int, string>? onProgress)
    {
        Directory.CreateDirectory(outDir);
        var results = new List<ExtractResult>(ids.Count);
        var usedPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < ids.Count; i++)
        {
            string id = ids[i];
            if (!_recordsById.TryGetValue(id, out var rec))
            {
                results.Add(new ExtractResult(false, id, Error: $"未找到资源 ID: {id}"));
                onProgress?.Invoke(i + 1, ids.Count, id);
                continue;
            }

            string targetDir = groupByCategory
                ? Path.Combine(outDir, Program.GetCategoryFolderName(rec.Category))
                : outDir;

            string baseFileName = BuildExportFileName(rec);
            string candidate = Path.Combine(targetDir, baseFileName + ".png");
            int dup = 2;
            while (usedPaths.Contains(candidate))
            {
                candidate = Path.Combine(targetDir, $"{baseFileName}_{dup++}.png");
            }
            usedPaths.Add(candidate);

            var res = ExtractSingle(id, candidate, maxSize: 0);
            results.Add(res);
            onProgress?.Invoke(i + 1, ids.Count, rec.ZhName ?? rec.DisplayName);
        }

        return results;
    }

    private static string BuildExportFileName(ArtAssetRecord rec)
    {
        string raw = !string.IsNullOrWhiteSpace(rec.ZhName)
            ? $"{rec.ZhName} ({rec.Name})"
            : rec.Name;

        var invalid = Path.GetInvalidFileNameChars();
        var sb = new StringBuilder(raw.Length);
        foreach (char ch in raw)
        {
            sb.Append(Array.IndexOf(invalid, ch) >= 0 ? '_' : ch);
        }
        return sb.ToString().Trim().TrimEnd('.');
    }

    private (BundleFileInstance Bundle, Dictionary<int, AssetsFileInstance> Files) EnsureBundleLoaded(string relBundlePath)
    {
        if (_loadedBundles.TryGetValue(relBundlePath, out var cached))
            return cached;

        string fullPath = Path.Combine(DataDir, relBundlePath.Replace('/', Path.DirectorySeparatorChar));
        var bunInst = _am.LoadBundleFile(fullPath, unpackIfPacked: true);
        var files = new Dictionary<int, AssetsFileInstance>();

        var dirInfos = bunInst.file.BlockAndDirInfo.DirectoryInfos;
        for (int i = 0; i < dirInfos.Count; i++)
        {
            string entryName = dirInfos[i].Name ?? "";
            // Skip raw streaming data blocks (.resS / .resource)
            if (entryName.EndsWith(".resS", StringComparison.OrdinalIgnoreCase)
                || entryName.EndsWith(".resource", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }
            try
            {
                var fileInst = _am.LoadAssetsFileFromBundle(bunInst, i, loadDeps: false);
                if (fileInst != null)
                {
                    files[i] = fileInst;
                }
            }
            catch
            {
                // Ignore non-serialized bundle entries
            }
        }

        var entry = (bunInst, files);
        _loadedBundles[relBundlePath] = entry;
        return entry;
    }

    public void Dispose()
    {
        _am.UnloadAll(true);
        _loadedBundles.Clear();
    }
}
