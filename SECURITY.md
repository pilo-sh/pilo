# Security policy

## Reporting a vulnerability

Please **do not report security vulnerabilities in public issues, discussions or pull requests.**

Report them privately through GitHub: on this repository, open the **Security** tab and choose **Report a vulnerability**. Include:

- the affected version or commit;
- the steps to reproduce, or a proof of concept;
- the impact as you understand it.

We acknowledge a report within 3 working days, keep you informed while we fix it, and credit you in the advisory unless you prefer otherwise.

## Supported versions

Security fixes go into the latest release. Pilo instances are upgraded in place, and migrations stay backward compatible, so upgrading to the latest version is the supported path.

## Disclosure

We publish a GitHub security advisory once a fixed release is available. Please give us a reasonable time to release a fix before disclosing anything publicly.

## Scope

In scope: this repository's code, that is the API, worker, migration runner, admin console and SDKs, and the published image.

Out of scope: vulnerabilities in third-party dependencies without a demonstrated impact on Pilo (report them upstream), denial of service by volume, and findings that need an already compromised host, database or administrator account.

How Pilo is secured (authentication, sessions, row level security, secrets) is described in [`docs/SECURITY.md`](docs/SECURITY.md).
