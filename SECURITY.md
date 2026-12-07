# Security policy

## Supported versions

Security fixes are made for the latest minor release. Please upgrade to it before reporting a
problem.

| Version          | Supported |
| ---------------- | --------- |
| Latest minor     | Yes       |
| Earlier releases | No        |

## Reporting a vulnerability

Please **do not** open a public issue for a security problem.

Report it privately through GitHub instead: go to the repository's **Security** tab and choose
**Report a vulnerability**
([direct link](https://github.com/DCCoder90/readykit/security/advisories/new)).

Please include:

- the readykit version and how you run it (Docker, from source; SQLite or PostgreSQL)
- what an attacker can do, and what they need first (an account, a role, an API key)
- steps to reproduce, or a proof of concept

You should get an acknowledgement within a week. Once a fix is ready, it is released and the
advisory published with credit to you, unless you prefer to stay anonymous.

## Scope

In scope: the readykit application in this repository and the container image built from it.

Out of scope: problems in your own deployment (for example a reverse proxy or identity provider
you configured), denial of service by a signed-in admin, and findings that need physical access to
the server.
