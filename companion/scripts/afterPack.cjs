const fs = require('node:fs');
const path = require('node:path');

const KEEP_LOCALES = new Set(['zh-CN.pak', 'en-US.pak']);

/**
 * Electron bundles 50+ Chromium locale packs (~28 MB uncompressed).
 * Keep only Simplified Chinese and US English to shrink release artifacts.
 */
exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (!fs.existsSync(localesDir)) return;

  let removedCount = 0;
  let savedBytes = 0;

  for (const entry of fs.readdirSync(localesDir)) {
    if (!entry.endsWith('.pak') || KEEP_LOCALES.has(entry)) continue;
    const fullPath = path.join(localesDir, entry);
    try {
      const stat = fs.statSync(fullPath);
      fs.unlinkSync(fullPath);
      removedCount += 1;
      savedBytes += stat.size;
    } catch {
      // Ignore locked or missing locale files
    }
  }

  const savedMb = (savedBytes / (1024 * 1024)).toFixed(2);
  console.log(`[afterPack] Pruned ${removedCount} unused Electron locale files (~${savedMb} MB)`);
};
