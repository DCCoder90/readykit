## What and why

<!-- What does this change, and what problem does it solve? Link the issue if there is one. -->

## How it was tested

<!-- New or changed tests, and anything you checked by hand. -->

## Checklist

- [ ] `npm run gate` passes
- [ ] Tests cover the change (integration tests run on SQLite and PostgreSQL)
- [ ] UI text is in `messages/en.json`, not hard-coded
- [ ] Database changes are a new, portable migration with a backup upgrader
- [ ] Docs updated (`docs/user/`, `docs/self-hosting/` or `docs/developer/`) if behaviour changed
- [ ] No real personal data in fixtures, screenshots or examples
