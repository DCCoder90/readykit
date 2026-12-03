import { test as base } from '@playwright/test';

export type DbKind = 'sqlite' | 'postgres';

/** `dbKind` tells a test which database the server under test uses. */
export const test = base.extend<{ dbKind: DbKind }>({
	dbKind: ['sqlite', { option: true }]
});
export { expect } from '@playwright/test';
