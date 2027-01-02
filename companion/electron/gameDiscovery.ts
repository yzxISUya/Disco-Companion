import fs from 'node:fs';
import path from 'node:path';

export function discoverSteamLibraryRoots(): string[] {
  const roots = new Set<string>();
  const steamDirs = [
    process.env['PROGRAMFILES(X86)'] ? path.join(process.env['PROGRAMFILES(X86)'], 'Steam') : '',
    process.env.PROGRAMFILES ? path.join(process.env.PROGRAMFILES, 'Steam') : '',
    'C:\\Steam',
    'D:\\Steam',
    'D:\\steam',
    'E:\\Steam',
    'F:\\Steam',
    'G:\\Steam',
  ].filter(Boolean);

  for (const dir of steamDirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      roots.add(dir);
      const vdfPath = path.join(dir, 'steamapps', 'libraryfolders.vdf');
      if (!fs.existsSync(vdfPath)) continue;
      const vdf = fs.readFileSync(vdfPath, 'utf-8');
      const matches = vdf.matchAll(/"path"\s+"([^"]+)"/gi);
      for (const m of matches) {
        const libPath = m[1].replace(/\\\\/g, '\\').trim();
        if (libPath) roots.add(libPath);
      }
    } catch {
      // Ignore inaccessible drives or unreadable vdf
    }
  }

  return Array.from(roots);
}

export function isValidDiscoGameDir(dirPath: string | undefined | null): boolean {
  if (!dirPath || !dirPath.trim()) return false;
  try {
    return fs.existsSync(path.join(dirPath.trim(), 'disco_Data'));
  } catch {
    return false;
  }
}

export function detectDiscoGameDir(preferredPath?: string): string {
  if (isValidDiscoGameDir(preferredPath)) {
    return preferredPath!.trim();
  }

  for (const libRoot of discoverSteamLibraryRoots()) {
    const candidate = path.join(libRoot, 'steamapps', 'common', 'Disco Elysium');
    if (isValidDiscoGameDir(candidate)) {
      return candidate;
    }
  }

  // Fallback check for common GOG / Epic / custom paths
  const extraCandidates = [
    'C:\\GOG Games\\Disco Elysium',
    'D:\\GOG Games\\Disco Elysium',
    'C:\\Program Files\\Epic Games\\DiscoElysium',
    'D:\\Epic Games\\DiscoElysium',
  ];
  for (const candidate of extraCandidates) {
    if (isValidDiscoGameDir(candidate)) {
      return candidate;
    }
  }

  return preferredPath?.trim() || '';
}

export function getDefaultFallbackJsonlPath(preferredPath?: string, preferredGameDir?: string): string {
  if (preferredPath && preferredPath.trim() && fs.existsSync(preferredPath.trim())) {
    return preferredPath.trim();
  }

  const relativeFromGame = path.join(
    'BepInEx',
    'plugins',
    'DiscoCompanion',
    'dialogue_stream.jsonl',
  );

  if (isValidDiscoGameDir(preferredGameDir)) {
    const fromPreferred = path.join(preferredGameDir!.trim(), relativeFromGame);
    if (fs.existsSync(fromPreferred)) {
      return fromPreferred;
    }
  }

  const relativePluginLog = path.join('steamapps', 'common', 'Disco Elysium', relativeFromGame);

  let firstGameCandidate: string | null = null;
  for (const libRoot of discoverSteamLibraryRoots()) {
    const candidate = path.join(libRoot, relativePluginLog);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const gameDir = path.join(libRoot, 'steamapps', 'common', 'Disco Elysium');
    if (!firstGameCandidate && fs.existsSync(gameDir)) {
      firstGameCandidate = candidate;
    }
  }

  return (
    preferredPath?.trim() ||
    firstGameCandidate ||
    path.join('D:', 'steam', relativePluginLog)
  );
}
