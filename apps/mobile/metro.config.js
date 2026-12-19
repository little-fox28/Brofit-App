const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

// 1. Watch shared workspace packages (`@brofit/shared`, `@brofit/ui-tokens`) alongside defaults.
config.watchFolders = Array.from(new Set([...(config.watchFolders ?? []), monorepoRoot]));

// 2. Resolve modules from apps/mobile/node_modules first, then hoisted root node_modules.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 3. Drizzle ORM on-device migrations import generated `.sql` files via babel-plugin-inline-import.
if (!config.resolver.sourceExts.includes('sql')) {
  config.resolver.sourceExts.push('sql');
}
if (!config.resolver.assetExts.includes('db')) {
  config.resolver.assetExts.push('db');
}

// IMPORTANT (Windows 11): keep `input` as a POSIX relative path (`./global.css`), not `path.join`,
// because NativeWind's CSS interop cache keys normalize against forward slashes.
module.exports = withNativeWind(config, { input: './global.css' });
