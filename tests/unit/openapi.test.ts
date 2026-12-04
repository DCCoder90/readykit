import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openApiDocument } from '#lib/server/openapi.ts';

const ROOT = path.resolve('src/routes/api/v1');
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Every route under api/v1 → its OpenAPI path and the HTTP methods its +server.ts exports. */
function routes(): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	const walk = (dir: string) => {
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			const p = path.join(dir, e.name);
			if (e.isDirectory()) walk(p);
			else if (e.name === '+server.ts') {
				const rel = path.relative(ROOT, dir).split(path.sep).filter(Boolean);
				const api = '/' + rel.map((s) => s.replace(/^\[(\w+)\]$/, '{$1}')).join('/');
				const src = fs.readFileSync(p, 'utf8');
				out[api] = METHODS.filter((m) => new RegExp(`export const ${m}\\b`).test(src))
					.map((m) => m.toLowerCase())
					.sort();
			}
		}
	};
	walk(ROOT);
	return out;
}

describe('OpenAPI document', () => {
	it('documents exactly the routes and methods that exist', () => {
		const doc = openApiDocument() as { paths: Record<string, Record<string, unknown>> };
		const documented = Object.fromEntries(
			Object.entries(doc.paths).map(([p, ops]) => [p, Object.keys(ops).sort()])
		);
		expect(documented).toEqual(routes());
	});

	it('every path parameter is declared, and every $ref resolves', () => {
		const doc = openApiDocument() as {
			paths: Record<string, Record<string, { parameters?: { name: string; in: string }[] }>>;
			components: Record<string, Record<string, unknown>>;
		};
		for (const [p, ops] of Object.entries(doc.paths)) {
			const names = [...p.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
			for (const op of Object.values(ops))
				expect((op.parameters ?? []).filter((x) => x.in === 'path').map((x) => x.name)).toEqual(
					names
				);
		}
		const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/(\w+)\/(\w+)"/g)];
		expect(refs.length).toBeGreaterThan(10);
		for (const [, kind, name] of refs) expect(doc.components[kind]?.[name]).toBeDefined();
	});
});
