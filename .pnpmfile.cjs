// better-auth 1.7.16 declares its CLI and test helpers' tools (drizzle-kit, vitest) as optional
// peers. pnpm links them from the workspace root's dev dependencies, so a production install of
// the API would carry them into the image (#69, #99). Pilo uses neither through better-auth.
const DEV_TOOL_PEERS = ['drizzle-kit', 'vitest'];

function readPackage(pkg) {
  if (pkg.name === 'better-auth') {
    for (const peer of DEV_TOOL_PEERS) {
      delete pkg.peerDependencies?.[peer];
      delete pkg.peerDependenciesMeta?.[peer];
    }
  }
  return pkg;
}

module.exports = { hooks: { readPackage } };
