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

describe('the five screens', () => {
	test('come in the order of the bar, and each one is a page that exists', () => {
		expect(screens.map(({ name, path }) => [name, path])).toEqual([
			['Home', '/'],
			['Explore', '/explore'],
			['Discover', '/discover'],
			['Planner', '/planner'],
			['Events', '/events']
		]);
		for (const { path } of screens) expect(existsSync(new URL(`routes${path === '/' ? '' : path}/+page.svelte`, src)), path).toBe(true);
		for (const { question } of screens) expect(question).toMatch(/^[A-Z][^?]+\?$/);
	});

	test('every address lights the screen it belongs to, and pages outside the five light none', () => {
		const lit = (path: string) => screens[screenAt(path)]?.name ?? null;
		expect(['/', ''].map(lit)).toEqual(['Home', 'Home']);
		expect(['/explore', '/learn/milky-way', '/closer/moon'].map(lit)).toEqual(['Explore', 'Explore', 'Explore']);
		expect(['/discover', '/discover/some-place'].map(lit)).toEqual(['Discover', 'Discover']);
		expect(lit('/planner')).toBe('Planner');
		expect(lit('/events')).toBe('Events');
		// A name that only starts like a screen's is not that screen, and the developer's pages are outside the five.
		expect(['/discoverer', '/learning', '/dev/plan', '/dev/map'].map(lit)).toEqual([null, null, null, null]);
	});

	test('the old addresses are gone, and nothing links to them', () => {
		for (const old of ['plan', 'coming-up']) expect(existsSync(new URL(`routes/${old}`, src)), old).toBe(false);
		expect(existsSync(new URL('routes/learn/+page.svelte', src))).toBe(false);
		// Learn's articles keep their addresses under /learn; only its index moved, to Explore.
		for (const { path, text } of components) expect(text, path).not.toMatch(/href="\/(plan|coming-up)["/{#]|href="\/learn"|`\/plan\/|'\/plan'/);
	});

	test('the Planner screen says first that nobody has checked the spot, and writes no times of its own', () => {
		const page = readFileSync(new URL('routes/planner/+page.svelte', src), 'utf8');
		const words = markupOf(page);
		expect(words).toContain('Nobody has checked this spot');
		expect(words).toContain('Not confirmed.');
		expect(words).toContain('Not checked: chosen from maps by Cosmos');
		// The asterisk comes straight after the answer, before anything about the sky.
		expect(words.indexOf('Nobody has checked this spot')).toBeLessThan(words.indexOf('The best time to look up'));
		expect(words).not.toMatch(/\d{1,2}:\d{2}|\d\s?(am|pm)\b/); // every time comes from the night's report
		for (const word of TECHNICAL) expect(words.toLowerCase(), word).not.toContain(word);
	});
});

describe('a simple front', () => {
	const read = (path: string) => markupOf(readFileSync(new URL(path, src), 'utf8'));

	test('what keeps people safe is never folded away: it comes before anything that opens with a tap', () => {
		const planner = read('routes/planner/+page.svelte');
		const firstFold = planner.indexOf('<details');
		for (const words of ['Nobody has checked this spot', 'Not confirmed.', 'world.cautions', 'need a permit']) expect(planner.indexOf(words), words).toBeLessThan(firstFold);
		expect(planner.slice(planner.indexOf('Other dark spots nearby'))).toMatch(/^[^<]*<\/h2>\s*<p class="trust">Not checked: chosen from maps by Cosmos/);
		const card = read('lib/ui/OpenCard.svelte');
		for (const words of ['{unchecked}', 'mustSay']) expect(card.indexOf(words), words).toBeLessThan(card.indexOf('<details'));
		const discover = read('lib/ui/PlanScreen.svelte');
		expect(discover.indexOf('stop only where you are allowed to be at night')).toBeLessThan(discover.indexOf('<details class="fold call-ahead">'));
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

	test("the brief's colours, the one caution colour, and none of the old palette", () => {
		const colour = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
		expect([colour('ground'), colour('raised'), colour('elevated')]).toEqual(['#070910', '#101522', '#171e2d']);
		expect([colour('accent'), colour('cyan'), colour('highlight')]).toEqual(['#8b9dff', '#55d6d2', '#e7c7ff']);
		expect([colour('text'), colour('quiet')]).toEqual(['#f4f5ff', '#8991a8']);
		expect(colour('sodium')).toBe('#e5b36b');
		for (const { path, text } of components) expect(styles(text), path).not.toMatch(/#7650f5|#a68cff|rgb\((118 80 245|166 140 255)|#05070c|#0e0f10|clip-path: polygon/i);
	});

	test('nothing glows violet, and the bar of screens can be read without its glass', () => {
		const layout = readFileSync(new URL('routes/+layout.svelte', src), 'utf8');
		expect(layout).toMatch(/prefers-reduced-transparency: reduce[\s\S]*background: var\(--raised\)/);
		expect(layout).toMatch(/prefers-reduced-motion: reduce/);
		expect(layout).toContain('aria-current');
	});
});
