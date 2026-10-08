// Install-time adjustments of third-party manifests (#94).
//
// better-auth declares drizzle-kit and vitest as optional peer dependencies (for its CLI and its test
// helpers, which Platform does not use). pnpm resolves optional peers from the workspace, where both
// are development dependencies, so every production install of a package depending on better-auth
// brought drizzle-kit, vitest, vite, tsx and esbuild with it. Removing these two optional peers
// from better-auth's manifest keeps development tools out of production installs.
//
// Only reviewed versions are patched: another version installs unpatched, and the image acceptance
// fails if development tools come back, so an upgrade is reviewed before being added here.
const DEVELOPMENT_ONLY_PEERS = {
  'better-auth@1.7.7': ['drizzle-kit', 'vitest'],
};

function readPackage(manifest) {
  for (const peer of DEVELOPMENT_ONLY_PEERS[`${manifest.name}@${manifest.version}`] ?? []) {
    delete manifest.peerDependencies?.[peer];
    delete manifest.peerDependenciesMeta?.[peer];
  }
  return manifest;
}

module.exports = { hooks: { readPackage } };
