import fs from 'node:fs/promises';
import path from 'node:path';
import { assertKey, type Storage } from './index.ts';

export class LocalStorage implements Storage {
	readonly driver = 'local' as const;
	constructor(private readonly root: string) {}

	private file(key: string): string {
		assertKey(key);
		const p = path.resolve(this.root, ...key.split('/'));
		if (!p.startsWith(path.resolve(this.root) + path.sep))
			throw new Error('storage key escapes root');
		return p;
	}

	async put(key: string, body: Uint8Array): Promise<void> {
		const p = this.file(key);
		await fs.mkdir(path.dirname(p), { recursive: true });
		const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
		await fs.writeFile(tmp, body);
		await fs.rename(tmp, p);
	}

	async get(key: string): Promise<Uint8Array | null> {
		try {
			return new Uint8Array(await fs.readFile(this.file(key)));
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
			throw e;
		}
	}

	async exists(key: string): Promise<boolean> {
		try {
			await fs.access(this.file(key));
			return true;
		} catch {
			return false;
		}
	}

	async delete(key: string): Promise<void> {
		const p = this.file(key);
		await fs.rm(p, { force: true });
		// tidy empty parent directories up to the root
		let dir = path.dirname(p);
		const root = path.resolve(this.root);
		while (dir.startsWith(root + path.sep)) {
			try {
				await fs.rmdir(dir);
			} catch {
				break;
			}
			dir = path.dirname(dir);
		}
	}

	async check(): Promise<{ ok: boolean; detail: string }> {
		try {
			await fs.mkdir(this.root, { recursive: true });
			const probe = path.join(this.root, `.probe-${process.pid}`);
			await fs.writeFile(probe, 'ok');
			await fs.rm(probe);
			return { ok: true, detail: this.root };
		} catch (e) {
			return { ok: false, detail: `${this.root}: ${(e as Error).message}` };
		}
	}
}
