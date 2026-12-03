#!/usr/bin/env node
/**
 * Fails when a .svelte file contains hard-coded, user-visible text.
 * All UI text must come from the Paraglide message catalog (messages/en.json) via `m.*()`.
 *
 * Flags:
 *  - text nodes in markup that contain a letter (any script)
 *  - literal letters in user-visible attributes (placeholder, title, alt, aria-*, label, ...)
 *
 * Escape hatch (for things that are genuinely not translatable, e.g. a unit code):
 * put `<!-- i18n-ignore -->` immediately before the element or text.
 *
 * Usage: node scripts/check-i18n.js [dir ...]   (default: src)
 */
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- generic walk over the Svelte AST node union; every access is guarded by a `type` check */
import { parse } from 'svelte/compiler';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LETTER = /\p{L}/u;
const TEXT_ATTRS = new Set([
	'placeholder',
	'title',
	'alt',
	'label',
	'aria-label',
	'aria-description',
	'aria-placeholder',
	'aria-roledescription',
	'aria-valuetext'
]);
const IGNORE = 'i18n-ignore';

/**
 * @param {string} code
 * @param {string} filename
 * @returns {{ file: string, line: number, column: number, text: string }[]}
 */
export function checkSource(code, filename = 'input.svelte') {
	/** @type {{ file: string, line: number, column: number, text: string }[]} */
	const problems = [];
	const ast = parse(code, { modern: true, filename });

	/** @param {number} offset */
	const pos = (offset) => {
		const before = code.slice(0, offset);
		const line = before.split('\n').length;
		return { line, column: offset - before.lastIndexOf('\n') };
	};
	/** @param {number} start @param {string} text */
	const report = (start, text) =>
		problems.push({ file: filename, ...pos(start), text: text.trim().slice(0, 60) });

	/** @param {any} attr */
	const checkAttr = (attr) => {
		if (attr?.type !== 'Attribute' || !TEXT_ATTRS.has(attr.name.toLowerCase())) return;
		if (!Array.isArray(attr.value)) return;
		for (const part of attr.value) {
			if (part.type === 'Text' && LETTER.test(part.data))
				report(part.start, `${attr.name}="${part.data}"`);
		}
	};

	/** @param {any} node */
	const visit = (node) => {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			let skipNext = false;
			for (const child of node) {
				if (child?.type === 'Comment' && child.data.trim() === IGNORE) {
					skipNext = true;
					continue;
				}
				if (skipNext) {
					// whitespace-only text between the comment and the target does not consume the ignore
					if (child?.type === 'Text' && child.data.trim() === '') continue;
					skipNext = false;
					continue;
				}
				visit(child);
			}
			return;
		}
		if (node.type === 'Text') {
			if (LETTER.test(node.data)) report(node.start, node.data);
			return;
		}
		if (node.type === 'Comment') return;
		if (Array.isArray(node.attributes)) node.attributes.forEach(checkAttr);
		for (const [key, value] of Object.entries(node)) {
			// attribute values, expressions and metadata are not markup text
			if (key === 'attributes' || key === 'expression' || key === 'metadata') continue;
			if (value && typeof value === 'object') visit(value);
		}
	};

	visit(ast.fragment);
	return problems;
}

/** @param {string} dir @returns {string[]} */
function svelteFiles(dir) {
	/** @type {string[]} */
	const out = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name === 'node_modules' || entry.name === 'paraglide') continue;
			out.push(...svelteFiles(full));
		} else if (entry.name.endsWith('.svelte')) out.push(full);
	}
	return out;
}

/** @param {string[]} dirs */
export function checkDirs(dirs) {
	return dirs.flatMap((d) =>
		svelteFiles(d).flatMap((f) =>
			checkSource(fs.readFileSync(f, 'utf8'), path.relative(process.cwd(), f))
		)
	);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const dirs = process.argv.slice(2);
	const problems = checkDirs(dirs.length ? dirs : ['src']);
	for (const p of problems) {
		console.error(
			`${p.file}:${p.line}:${p.column}  hard-coded UI string: ${JSON.stringify(p.text)}`
		);
	}
	if (problems.length) {
		console.error(
			`\n${problems.length} hard-coded UI string(s). Move them to messages/en.json and use m.*().`
		);
		process.exit(1);
	}
	console.log('i18n check: no hard-coded UI strings');
}
