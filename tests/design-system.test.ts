import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { TECHNICAL } from '#lib/planner/words.ts';
import { screenAt, screens } from '#lib/ui/screens.ts';

const src = new URL('../src/', import.meta.url);
const css = readFileSync(new URL('app.css', src), 'utf8');
const components = readdirSync(src, { recursive: true, encoding: 'utf8' })
	.filter((path) => path.endsWith('.svelte'))
	.map((path) => ({ path, text: readFileSync(new URL(path, src), 'utf8') }));
const styles = (text: string) => [...text.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(([, style]) => style).join('\n');
const markupOf = (text: string) => text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
const read = (path: string) => markupOf(readFileSync(new URL(path, src), 'utf8'));
/** Markup with every "For the curious" section taken out: what a beginner meets without asking. */
const withoutCurious = (markup: string) => markup.replace(/<details class="fold( curious)?">\s*<summary><span>For the curious[\s\S]*?<\/details>/g, '');
/** Only the words on screen: code inside braces is not something a person reads. */
function wordsOnly(markup: string) {
	let text = markup;
	for (let before = ''; before !== text; ) [before, text] = [text, text.replace(/\{[^{}]*\}/g, ' ')];
	return text;
}

describe('the four tabs', () => {
	test('come in the order of the bar, and each one is a page that exists', () => {
		expect(screens.map(({ name, path }) => [name, path])).toEqual([
			['Home', '/'],
			['Explore', '/explore'],
			['Plans', '/plans'],
			['Saved', '/saved']
		]);
		for (const { path } of screens) expect(existsSync(new URL(`routes${path === '/' ? '' : path}/+page.svelte`, src)), path).toBe(true);
	});

	test('every address lights the tab it belongs to, and pages outside the four light none', () => {
		const lit = (path: string) => screens[screenAt(path)]?.name ?? null;
		expect(['/', '', '/events', '/event'].map(lit)).toEqual(['Home', 'Home', 'Home', 'Home']);
		expect(['/explore', '/place', '/discover', '/discover/some-place'].map(lit)).toEqual(['Explore', 'Explore', 'Explore', 'Explore']);
		expect(['/plans', '/plans/new', '/plans/view'].map(lit)).toEqual(['Plans', 'Plans', 'Plans']);
		expect(lit('/saved')).toBe('Saved');
		// A name that only starts like a tab's is not that tab, and the developer's pages and old articles light none.
		expect(['/explorer', '/planner', '/savedx', '/places', '/dev/plan', '/learn/milky-way', '/closer/moon'].map(lit)).toEqual([null, null, null, null, null, null, null]);
	});

	test('the old addresses are gone, and nothing links to them', () => {
		for (const old of ['plan', 'coming-up']) expect(existsSync(new URL(`routes/${old}`, src)), old).toBe(false);
		for (const { path, text } of components) expect(text, path).not.toMatch(/href="\/(plan|coming-up|planner)["/{#]|href="\/learn"|`\/plan\/|'\/plan'/);
	});
});

describe('what Cosmos cannot vouch for', () => {
	test("a place's page says first that nobody has checked it, before anything that opens with a tap, and writes no times of its own", () => {
		const page = read('routes/place/+page.svelte');
		const firstFold = page.indexOf('<details');
		expect(page).toContain('Nobody has checked this place');
		for (const words of ['Nobody has checked this place', 'need a permit', 'world?.cautions', 'listed?.cautions']) {
			expect(page.indexOf(words), words).toBeGreaterThan(-1);
			expect(page.indexOf(words), words).toBeLessThan(firstFold);
			expect(page.indexOf(words), words).toBeLessThan(page.indexOf('How dark is it?'));
		}
		// Every time comes from the night's report. The questions to ask a place before going are advice, not times.
		expect(page.replace(/<ul class="inside asks">[\s\S]*?<\/ul>/, '')).not.toMatch(/\d{1,2}:\d{2}|\d\s?(am|pm)\b/);
	});

	test('every card and list of places says they are not checked', () => {
		expect(read('lib/ui/PlaceCard.svelte')).toContain('Not checked by Cosmos');
		expect(read('routes/explore/+page.svelte')).toContain('Nobody has checked these places yet');
		expect(read('routes/+page.svelte')).toContain('Nobody has checked them');
		const plan = readFileSync(new URL('routes/plans/new/+page.svelte', src), 'utf8');
		expect(plan).toContain('Nobody has checked this place: confirm it is open, safe and allowed at night before you go.');
	});

	test('a beginner never meets a technical word: numbers for the curious wait in a section that opens on request', () => {
		for (const path of ['routes/place/+page.svelte', 'routes/event/+page.svelte', 'routes/+page.svelte', 'routes/explore/+page.svelte', 'routes/events/+page.svelte', 'lib/ui/PlaceCard.svelte', 'lib/ui/EventCard.svelte']) {
			const words = wordsOnly(withoutCurious(read(path))).toLowerCase();
			for (const word of [...TECHNICAL, 'bortle']) expect(words, `${path}: ${word}`).not.toContain(word);
		}
		// The expert layer is set in the monospaced face, and only there.
		expect(read('routes/place/+page.svelte')).toMatch(/For the curious[\s\S]*class="tech"/);
	});

	test('the Explore map never shows another country: Sri Lanka is covered in the colour of the sea', async () => {
		const { EXPLORE_MASK, EXPLORE_VIEW, boxContains } = await import('#lib/map/region.ts');
		const { exploreStyle, glowPicture, SEA } = await import('#lib/map/style.ts');
		const { openFreeMap } = await import('#lib/map/openfreemap.ts');
		// Points just inside the nearest neighbours: Sri Lanka, Pakistan, Nepal and Bangladesh.
		const [lanka, ...others] = [[9.8, 80.2], [24.4, 71], [26.4, 87], [21.7, 88.9]] as const;
		for (const [lat, lon] of others) expect(boxContains(EXPLORE_VIEW, { lat, lon })).toBe(false);
		expect(boxContains(EXPLORE_MASK, { lat: lanka[0], lon: lanka[1] })).toBe(true);
		// Sri Lanka's southern tip and eastern coast, and none of India: Rameswaram, Dhanushkodi, Point Calimere.
		for (const [lat, lon] of [[5.92, 80.59], [8.57, 81.23]] as const) expect(boxContains(EXPLORE_MASK, { lat, lon })).toBe(true);
		for (const [lat, lon] of [[9.29, 79.31], [9.18, 79.42], [10.28, 79.86]] as const) expect(boxContains(EXPLORE_MASK, { lat, lon })).toBe(false);
		const style = exploreStyle(openFreeMap, glowPicture('https://example.test/glow.png', EXPLORE_VIEW), EXPLORE_MASK);
		const last = style.layers.at(-1)!;
		expect(last).toMatchObject({ id: 'mask', type: 'fill', paint: { 'fill-color': SEA, 'fill-opacity': 1 } });
		expect(read('lib/ui/ExploreMap.svelte')).toBeTruthy();
		expect(readFileSync(new URL('lib/ui/ExploreMap.svelte', src), 'utf8')).toMatch(/maxBounds: \[west, south, east, north\]/);
	});
});

describe('the design system', () => {
	test("the text sizes are Apple's text styles, with 1rem as the 17-point body", () => {
		const size = (name: string) => css.match(new RegExp(`--type-${name}: ([^;]+);`))?.[1];
		const points = (value: string | undefined) => (value === '1rem' ? 17 : value === '2rem' ? 34 : Number(value?.match(/^calc\((\d+)rem \/ 17\)$/)?.[1]));
		const expected = { 'caption-2': 11, 'caption-1': 12, footnote: 13, subhead: 15, callout: 16, body: 17, headline: 17, 'title-3': 20, 'title-2': 22, 'title-1': 28, 'large-title': 34 };
		for (const [name, pt] of Object.entries(expected)) expect(points(size(name)), name).toBe(pt);
		expect(css).toMatch(/html \{[^}]*font-size: 106\.25%/); // 17 px where a browser's own size is 16
		expect(css).toMatch(/@supports \(-webkit-touch-callout: none\) \{\s*html \{\s*font: -apple-system-body;/); // Dynamic Type on iPhone
	});

	test('every component takes its text size from the scale', () => {
		for (const { path, text } of components) {
			const style = styles(text);
			expect(style, path).not.toMatch(/font-size: [\d.]+rem;/);
			expect(style, path).not.toMatch(/font: \d{3} [\d.]+rem/);
		}
	});

	test("the brief's colours: deep navy, moonlight blue, starlight text, and one amber for caution", () => {
		const colour = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
		expect([colour('ground'), colour('raised'), colour('elevated')]).toEqual(['#080d18', '#111b2c', '#18263b']);
		expect([colour('accent'), colour('text')]).toEqual(['#a9c7ff', '#e9edf5']);
		expect(colour('sodium')).toBe('#e8b36a');
		// None of the old palette, and no neon violet.
		for (const { path, text } of components) expect(styles(text), path).not.toMatch(/#7650f5|#a68cff|#8b9dff|#070910|#05070c|#0e0f10|clip-path: polygon/i);
	});

	test('the serif carries headings and names, never buttons; one family each for reading and for numbers', () => {
		expect(css).toMatch(/h1,\nh2,\n\.serif \{\s*font-family: var\(--serif\);\s*font-weight: 400;/);
		expect(css).toMatch(/\.btn \{[\s\S]*?font: 600 var\(--type-body\) \/ 1 var\(--sans\);/);
		expect(css).toMatch(/\.number,\n\.tech \{\s*font-family: var\(--mono\);/);
	});

	test('nothing glows, and the tab bar can be read without its glass', () => {
		const layout = readFileSync(new URL('routes/+layout.svelte', src), 'utf8');
		expect(layout).toMatch(/prefers-reduced-transparency: reduce[\s\S]*background: var\(--raised\)/);
		expect(layout).toMatch(/prefers-reduced-motion: reduce/);
		expect(layout).toContain('aria-current');
		expect(layout).toContain('Skip to content');
	});

	test("the sky opens with one button, and its controls wait in the full view", () => {
		const sky = read('lib/ui/SkyPanel.svelte');
		const tools = sky.slice(sky.indexOf('<div class="tools"'));
		const [everyday, full] = tools.split('{:else}');
		expect(everyday).toContain('Explore the sky');
		for (const control of ['Turn left', 'Where you are standing', 'tools?.()']) {
			expect(everyday, control).not.toContain(control);
			expect(full, control).toContain(control);
		}
	});
});

describe('photographs', () => {
	test('every photo is openly licensed, credited, kept with the app, and says how far from the place it was taken', async () => {
		const { places } = (await import('#content/photos.json')).default as unknown as { places: Record<string, { card: string; photos: { file: string; author: string; licence: string; page: string; km: number }[] }> };
		for (const [id, { card, photos }] of Object.entries(places)) {
			expect(existsSync(new URL(`../static${card}`, src)), id).toBe(true);
			for (const photo of photos) {
				expect(existsSync(new URL(`../static${photo.file}`, src)), photo.file).toBe(true);
				expect(photo.licence, id).toMatch(/^(CC BY(-SA)? \d|CC0|Public domain|PD)/i);
				expect(photo.licence, id).not.toMatch(/\bNC\b|\bND\b/);
				expect(photo.author.length, id).toBeGreaterThan(0);
				expect(photo.page, id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
				expect(photo.km, id).toBeLessThanOrEqual(6);
			}
		}
		// The page shows the credit and the distance with the photo.
		const page = readFileSync(new URL('routes/place/+page.svelte', src), 'utf8');
		expect(page).toMatch(/Photo by <a href=\{photo\.page\}>\{photo\.author\}<\/a>, \{photo\.licence\}/);
		expect(page).toContain('km away');
	});
});
