import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const root = new URL('../src/', import.meta.url);
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
	.filter((path) => /\.(ts|svelte)$/.test(path))
	.map((path) => ({ path, text: readFileSync(new URL(path, root), 'utf8') }));

describe('outside services stay behind providers', () => {
	test('the source files were found', () => expect(files.length).toBeGreaterThan(8));

	test('only the sky engine uses the astronomy library', () => {
		const users = files.filter(({ text }) => /from 'astronomy-engine'/.test(text)).map(({ path }) => path);
		expect(users.toSorted()).toEqual(['lib/sky/engine.ts', 'lib/sky/events.ts']);
	});

	test('pages never contact another website', () => {
		const pages = files.filter(({ path }) => path.startsWith('routes/'));
		expect(pages.length).toBeGreaterThan(0);
		for (const { path, text } of pages) expect(text, path).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
	});

	test('nothing reads candidate research into the app', () => {
		for (const { path, text } of files) expect(text, path).not.toMatch(/from '.*research\//);
	});
});
