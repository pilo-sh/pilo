// Commit messages: Conventional Commits (docs/CONTRIBUTING.md), in English, linked to an issue.
// Checked locally by the commit-msg hook (lefthook.yml) and on pull requests by the CI.
export default {
  extends: ['@commitlint/config-conventional'],
  parserPreset: {
    parserOpts: { issuePrefixes: ['#'] },
  },
  plugins: [
    {
      rules: {
        'no-ai-attribution': ({ raw }) => [
          !/co-authored-by:.*(claude|anthropic|copilot|openai|gpt)/i.test(raw ?? ''),
          'commits must not carry an AI attribution trailer',
        ],
      },
    },
  ],
  rules: {
    // Every commit references a GitHub issue: "Refs #12" or "Closes #12" in the footer.
    'references-empty': [2, 'never'],
    'header-max-length': [2, 'always', 100],
    'body-max-line-length': [2, 'always', 100],
    'subject-case': [2, 'never', ['sentence-case', 'start-case', 'pascal-case', 'upper-case']],
    'scope-enum': [
      1,
      'always',
      [
        'repo',
        'ci',
        'deps',
        'docs',
        // apps
        'api',
        'console',
        'worker',
        // tools
        'architecture',
        'migrate',
        // libs/shared
        'audit',
        'config',
        'database',
        'encryption',
        'http',
        'ids',
        'images',
        'jobs',
        'logging',
        'outbound',
        'pagination',
        'rate-limit',
        'redaction',
        'testing',
        'ui',
        // libs/domains
        'admins',
        'api-keys',
        'billing',
        'catalog',
        'contact',
        'data',
        'early-access',
        'identity',
        'notifications',
        'organizations',
        'projects',
        'usage',
        'webhooks',
        // sdks
        'sdk',
      ],
    ],
    'no-ai-attribution': [2, 'always'],
  },
};
