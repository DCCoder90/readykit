import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	cleanupStaging,
	newStageToken,
	stageDirFor,
	stagingRoot
} from '#lib/server/restore-staging.ts';

describe('restore staging', () => {
	it('only well-formed tokens map to a directory under DATA_DIR/restore', () => {
		const t = newStageToken();
		expect(t).toMatch(/^[a-z0-9]{32}$/);
		expect(stageDirFor('/data', t)).toBe(path.join('/data', 'restore', t));
		for (const bad of [null, '', '..', '../../etc', `${t}/..`, t.toUpperCase(), t + 'a'])
			expect(stageDirFor('/data', bad)).toBeNull();
	});

	it('removes uploads older than a day and keeps recent ones', () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-stage-'));
		try {
			cleanupStaging(dir); // no restore dir yet: nothing to do
			const root = stagingRoot(dir);
			fs.mkdirSync(path.join(root, 'old'), { recursive: true });
			fs.mkdirSync(path.join(root, 'new'), { recursive: true });
			const now = Date.now();
			const twoDaysAgo = new Date(now - 2 * 24 * 3600 * 1000);
			fs.utimesSync(path.join(root, 'old'), twoDaysAgo, twoDaysAgo);
			cleanupStaging(dir, now);
			expect(fs.readdirSync(root)).toEqual(['new']);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
