import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { APPEARANCE_KEY, chooseAppearance, storedAppearance, themeFor, type Appearance } from '#lib/theme.ts';

const src = new URL('../src/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, src), 'utf8');
const css = read('app.css');
const shell = read('app.html');

/** What one palette block sets, by name, as written. */
function block(selector: string) {
	const start = css.indexOf(`${selector} {`);
	const text = css.slice(start, css.indexOf('}', start));
	return Object.fromEntries([...text.matchAll(/--([a-z-]+): ([^;]+);/g)].map(([, name, value]) => [name!, value!]));
}
const darkBlock = block(':root,\n.stays-dark');
const lightBlock = block(":root[data-theme='light'],\n.stays-light");
/** The colours a page shows, following one colour set as another; light falls back to what dark sets. */
const resolved = (own: Record<string, string>) => {
	const look = (name: string): string => {
		const value = own[name] ?? darkBlock[name]!;
		const other = value.match(/^var\(--([a-z-]+)\)$/)?.[1];
		return other ? look(other) : value;
	};
	return Object.fromEntries(Object.keys(darkBlock).map((name) => [name, look(name)]));
};
const dark = resolved(darkBlock);
const light = resolved(lightBlock);

// WCAG 2 contrast between two colours.
const luminance = (hex: string) => {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
	const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (high! + 0.05) / (low! + 0.05);
};

/** Runs the page shell's early script with a stored choice and a device setting, and returns the look it set. */
function earlyTheme(stored: string | null, deviceLight: boolean, storage = true) {
	const script = shell.match(/<script>([\s\S]*?)<\/script>/)![1]!;
	const root = { dataset: {} as Record<string, string> };
	const localStorage = {
		getItem: (key: string) => {
			if (!storage) throw new Error('storage refused');
			return key === APPEARANCE_KEY ? stored : null;
		}
	};
	const matchMedia = (query: string) => ({ matches: query === '(prefers-color-scheme: light)' && deviceLight });
	new Function('document', 'localStorage', 'matchMedia', script)({ documentElement: root }, localStorage, matchMedia);
	return root.dataset.theme;
}

describe('dark and light', () => {
	test('a choice gives its own look, and "device" follows the device', () => {
		expect(themeFor('dark', true)).toBe('dark');
		expect(themeFor('light', false)).toBe('light');
		expect(themeFor('device', true)).toBe('light');
		expect(themeFor('device', false)).toBe('dark');
	});

	test('the page shell sets the same look as the app before anything is drawn', () => {
		expect(shell).toContain(`'${APPEARANCE_KEY}'`);
		expect(shell).toContain('<meta name="color-scheme" content="dark light" />');
		for (const stored of ['dark', 'light', null, 'purple'] as const)
			for (const deviceLight of [true, false]) {
				const appearance: Appearance = stored === 'dark' || stored === 'light' ? stored : 'device';
				expect(earlyTheme(stored, deviceLight), `${stored} ${deviceLight}`).toBe(themeFor(appearance, deviceLight));
			}
		// Storage that refuses (private browsing) leaves the dark look, never a blank page.
		expect(earlyTheme('light', true, false)).toBe('dark');
	});

	describe('the choice stays on this device', () => {
		afterEach(() => vi.unstubAllGlobals());
		function stub(deviceLight: boolean) {
			const stored = new Map<string, string>();
			const root = { dataset: {} as Record<string, string> };
			vi.stubGlobal('localStorage', {
				getItem: (key: string) => stored.get(key) ?? null,
				setItem: (key: string, value: string) => stored.set(key, value),
				removeItem: (key: string) => stored.delete(key)
			});
			vi.stubGlobal('matchMedia', () => ({ matches: deviceLight }));
			vi.stubGlobal('document', { documentElement: root });
			return { stored, root };
		}

		test('choosing keeps the choice and shows it; "device" keeps nothing', () => {
			const { stored, root } = stub(true);
			expect(storedAppearance()).toBe('device');
			expect(chooseAppearance('dark')).toBe('dark');
			expect([stored.get(APPEARANCE_KEY), root.dataset.theme, storedAppearance()]).toEqual(['dark', 'dark', 'dark']);
			expect(chooseAppearance('device')).toBe('light');
			expect([stored.has(APPEARANCE_KEY), root.dataset.theme, storedAppearance()]).toEqual([false, 'light', 'device']);
		});
	});

	test('the light palette sets every colour the dark one does, and both read clearly', () => {
		// Every colour dark writes out, light writes out too; only the ones set as another colour are shared.
		const written = (own: Record<string, string>) => Object.keys(own).filter((name) => !own[name]!.startsWith('var('));
		for (const name of written(darkBlock)) expect(lightBlock, name).toHaveProperty(name);
		for (const [name, colours] of [
			['dark', dark],
			['light', light]
		] as const) {
			const { ground, raised, elevated, text, quiet, cyan, sodium, highlight, maybe } = colours;
			const ink = colours['accent-ink'] ?? colours.accent!;
			for (const surface of [ground!, raised!, elevated!]) {
				expect(contrast(text!, surface), `${name} text`).toBeGreaterThanOrEqual(7);
				expect(contrast(quiet!, surface), `${name} quiet`).toBeGreaterThanOrEqual(4.5);
				expect(contrast(maybe!, surface), `${name} maybe`).toBeGreaterThanOrEqual(4.5);
			}
			for (const [word, colour] of Object.entries({ ink, cyan, sodium, highlight }))
				for (const surface of [ground!, raised!]) expect(contrast(colour!, surface), `${name} ${word}`).toBeGreaterThanOrEqual(4.5);
			expect(contrast(colours['on-accent']!, colours.accent!), `${name} on accent`).toBeGreaterThanOrEqual(4.5);
		}
	});

	test('pictures of the night sky stay dark on a light page', () => {
		const night = (path: string, marked: RegExp) => expect(read(path), path).toMatch(marked);
		night('lib/ui/SkyPanel.svelte', /class=\{\['sky', 'stays-dark'/);
		night('lib/ui/HorizonStrip.svelte', /class="horizon stays-dark"/);
		night('lib/ui/NightTimeline.svelte', /class="track stays-dark"/);
		// Photographs of places and of the sky, which are pictures of the night or of the land, never of the page.
		night('lib/ui/PlaceCard.svelte', /class="picture stays-dark"/);
		night('lib/ui/EventCard.svelte', /class="picture stays-dark"/);
		night('routes/place/+page.svelte', /class=\{\['hero', 'stays-dark'/);
		night('routes/event/+page.svelte', /class="hero stays-dark"/);
		night('routes/events/+page.svelte', /class="milky-picture stays-dark"/);
		night('routes/closer/[id]/+page.svelte', /class="space stays-dark"/);
		night('lib/learn/Explainer.svelte', /<figure class="stays-dark">/);
		// Inside them the dark colours come back, and the text with them.
		expect(css).toMatch(/:root,\n\.stays-dark \{/);
		expect(css).toMatch(/\.stays-dark \{\s*color: var\(--text\);\s*color-scheme: dark;/);
	});

	test('maps are light street maps in either look, and what is drawn over them takes the light colours', () => {
		for (const map of ['PlanMap', 'PlaceMap', 'DarknessMap', 'ExploreMap']) expect(read(`lib/ui/${map}.svelte`), map).toMatch(/class="map stays-light"/);
		expect(read('routes/explore/+page.svelte')).toMatch(/class="glow-toggle stays-light"/);
		expect(css).toMatch(/:root\[data-theme='light'\],\n\.stays-light \{/);
		expect(css).toMatch(/\.stays-light \{\s*color: var\(--text\);\s*color-scheme: light;/);
	});
});
