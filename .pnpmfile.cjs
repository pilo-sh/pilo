// Install-time adjustments of third-party manifests (#94).
//
// better-auth declares drizzle-kit and vitest as optional peer dependencies (for its CLI and its test
// helpers, which Platform does not use). pnpm resolves optional peers from the workspace, where both
// are development dependencies, so every production install of a package depending on better-auth
// brought drizzle-kit, vitest, vite, tsx and esbuild with it. Removing these two optional peers
// from better-auth's manifest keeps development tools out of production installs.
const DEVELOPMENT_ONLY_PEERS = {
  'better-auth': ['drizzle-kit', 'vitest'],
};

function readPackage(manifest) {
  for (const peer of DEVELOPMENT_ONLY_PEERS[manifest.name] ?? []) {
    delete manifest.peerDependencies?.[peer];
    delete manifest.peerDependenciesMeta?.[peer];
  }
  return manifest;
}

module.exports = { hooks: { readPackage } };
