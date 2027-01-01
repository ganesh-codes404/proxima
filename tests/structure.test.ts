import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const root = new URL('../src/', import.meta.url);
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
	.filter((path) => /\.(ts|svelte)$/.test(path))
	.map((path) => ({ path, text: readFileSync(new URL(path, root), 'utf8') }));

describe('outside services stay behind providers', () => {
	test('the source files were found', () => expect(files.length).toBeGreaterThan(8));

	test('only the sky engine uses the astronomy library', () => {
		const users = files.filter(({ text }) => /from 'astronomy-engine'/.test(text)).map(({ path }) => path);
		expect(users.toSorted()).toEqual(['lib/sky/engine.ts', 'lib/sky/events.ts', 'lib/sky/globe.ts', 'lib/sky/stars.ts']);
	});

	test('pages never contact another website', () => {
		const pages = files.filter(({ path }) => path.startsWith('routes/'));
		expect(pages.length).toBeGreaterThan(0);
		for (const { path, text } of pages) expect(text, path).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
	});

	test('only the weather provider asks for weather, and only from Cosmos itself', () => {
		const askers = files.filter(({ text }) => /\/api\/|request\(/.test(text)).map(({ path }) => path);
		expect(askers).toEqual(['lib/weather/client.ts']);
		for (const { path, text } of files) expect(text, path).not.toMatch(/api\.open-meteo|air-quality-api/);
	});

	test('only the phone app does the weather service\'s job itself, and by the same rules', () => {
		const users = files.filter(({ text }) => /worker\/forecast/.test(text)).map(({ path }) => path);
		expect(users).toEqual(['lib/weather/on-phone.ts']);
		expect(files.find(({ path }) => path === 'routes/+page.svelte')!.text).toMatch(/isApp \? createPhoneWeatherProvider\(\) : createWeatherProvider\(\)/);
	});

	test('the three typefaces are bundled with the app, so no font is fetched from another site', () => {
		const css = readFileSync(new URL('app.css', root), 'utf8');
		const dependencies = JSON.parse(readFileSync(new URL('../package.json', root), 'utf8')).dependencies;
		expect(Object.keys(dependencies).filter((name) => /font/.test(name))).toEqual([]);
		expect(css).not.toMatch(/@import|fonts\.googleapis|fonts\.gstatic|https?:/);
		const sources = [...css.matchAll(/src: url\('([^']+)'\)/g)].map(([, url]) => url);
		expect(sources.length).toBeGreaterThanOrEqual(3);
		for (const url of sources) {
			expect(url).toMatch(/^\/fonts\/[a-z0-9-]+\.woff2$/);
			expect(existsSync(new URL(`../static${url}`, root)), url).toBe(true);
		}
		expect(css).toMatch(/--serif: 'Instrument Serif'/);
		expect(css).toMatch(/--sans: 'Inter'/);
		expect(css).toMatch(/--mono: 'IBM Plex Mono'/);
		for (const { path, text } of files) expect(text, path).not.toMatch(/@font-face|fontsource/);
	});

	test('only the map uses the map library and contacts the map service', () => {
		const users = (pattern: RegExp) => files.filter(({ text }) => pattern.test(text)).map(({ path }) => path).toSorted();
		expect(users(/(from|import\() ?'maplibre-gl/)).toEqual(['lib/map/darkness.ts', 'lib/map/plan.ts', 'lib/map/style.ts', 'lib/ui/DarknessMap.svelte', 'lib/ui/ExploreMap.svelte', 'lib/ui/PlaceMap.svelte', 'lib/ui/PlanMap.svelte']);
		expect(users(/tiles\.openfreemap\.org/)).toEqual(['lib/map/openfreemap.ts']);
	});

	test('only the server side reads the destination list, so candidates and drafts cannot slip into the finished site', () => {
		const readers = files.filter(({ text }) => /content\/destinations\//.test(text)).map(({ path }) => path);
		expect(readers).toEqual(['lib/server/destinations.ts']);
	});

	test('nothing reads candidate research into the app', () => {
		for (const { path, text } of files) expect(text, path).not.toMatch(/from '.*research\//);
	});
});
