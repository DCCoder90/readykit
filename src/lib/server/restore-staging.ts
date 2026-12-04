/** Where uploaded backups wait between "check" and "restore" (DATA_DIR/restore/<token>). */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const TOKEN = /^[a-z0-9]{32}$/;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const stagingRoot = (dataDir: string) => path.join(dataDir, 'restore');

export function newStageToken(): string {
	return randomBytes(16).toString('hex');
}

/** The staging directory for a token, or null when the token is malformed. */
export function stageDirFor(dataDir: string, token: string | null): string | null {
	if (!token || !TOKEN.test(token)) return null;
	return path.join(stagingRoot(dataDir), token);
}

/** Removes uploads nobody restored within a day. */
export function cleanupStaging(dataDir: string, now = Date.now()): void {
	const root = stagingRoot(dataDir);
	if (!fs.existsSync(root)) return;
	for (const name of fs.readdirSync(root)) {
		const p = path.join(root, name);
		if (now - fs.statSync(p).mtimeMs > MAX_AGE_MS) fs.rmSync(p, { recursive: true, force: true });
	}
}
