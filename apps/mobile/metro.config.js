// Learn more: https://docs.expo.dev/guides/monorepos/
// Logged in docs/DECISIONS.md (Phase 3).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch all files in the monorepo so Metro hot-reloads on changes to packages/shared.
config.watchFolders = [workspaceRoot];

// Resolve packages from the workspace root so Metro can find @ayna/shared and
// any other workspace packages that live outside apps/mobile/node_modules.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

module.exports = config;
