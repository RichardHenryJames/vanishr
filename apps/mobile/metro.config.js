const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
// @irl/shared is a `file:` dependency (no workspaces, no root package.json): Metro must watch the real folder behind the link.
const sharedRoot = path.resolve(projectRoot, '../../packages/shared');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [...(config.watchFolders ?? []), sharedRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];
// Release builds run from a `subst` drive (Windows path limit) where the link's real path is on C:. Resolving the package to
// the folder relative to this project keeps every file inside a watched folder on the same drive.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@irl/shared' || moduleName.startsWith('@irl/shared/')) {
    const sub = moduleName.slice('@irl/shared/'.length) || 'index';
    return context.resolveRequest(context, path.join(sharedRoot, 'src', sub), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
