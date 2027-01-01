import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { regions } from '#content/regions.ts';
import type { RegionDarkness } from '#lib/map/darkness.ts';
import { darknessAtPoint, readGrid, type DarknessGrid } from '#lib/map/grid.ts';
import { darkestReached, starsAt } from '#lib/home/stars.ts';
import { darknessMoment } from '#lib/planner/darkness.ts';
import { airAt } from '#lib/planner/haze.ts';
import { areaName, areasWithin, cautionWords } from '#lib/regions/areas.ts';
import { regionFiles } from '#lib/regions/files.ts';
import { position } from '#lib/sky/engine.ts';

// Redesign Phase 2: the Home screen. How many stars you could see where you start and in the darkest areas your trips
// reach, worked out with the planner's own darkness, and nothing on the page that the app does not know.

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const content = (path: string) => JSON.parse(read(`src/content/regions/${path}`));
const planned = regions.filter(({ id }) => regionFiles(id));

function gridOf(regionId: string): DarknessGrid {
	const darkness = content(`${regionId}/darkness.json`) as RegionDarkness;
	const bytes = readFileSync(new URL(`../src/content/regions/${regionId}/${darkness.grid!.file}`, import.meta.url));
	return readGrid(darkness.grid!, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), darkness.change);
}

// 29 December 2026, 10:30 pm in India, with a Moon about two thirds lit; and 9 January 2027, a few days before new Moon.
const moonlit = new Date('2026-12-29T17:00:00Z');
const moonless = new Date('2027-01-08T17:00:00Z');

describe('stars at one moment', () => {
	test('with no darkness map the stars are unknown, never a full sky', () => {
		const stars = starsAt(null, { lat: 17.4, lon: 78.5 }, moonlit);
		expect(stars.known).toBe(false);
		expect(stars.range).toEqual([0, 0]);
	});

	test("they are the planner's own darkness at that moment, Moon included", () => {
		for (const r of planned) {
			const grid = gridOf(r.id);
			const at = r.origins[0]!.at;
			const darkness = darknessAtPoint(grid, at);
			for (const moment of [moonlit, moonless]) {
				const air = airAt(at, moment, 0.3, { start: true });
				const { withMoon } = darknessMoment(darkness, position('Moon', at, moment), air);
				expect(starsAt(darkness, at, moment, air)).toEqual({ range: [withMoon.low, withMoon.high], known: true, air });
			}
		}
	});

	test('a moonlit night shows no more stars than a moonless one in the same place', () => {
		for (const r of planned) {
			const grid = gridOf(r.id);
			for (const { at } of r.origins.slice(0, 20)) {
				const darkness = darknessAtPoint(grid, at);
				const [lit, dark] = [starsAt(darkness, at, moonlit), starsAt(darkness, at, moonless)];
				expect(lit.range[1]).toBeLessThanOrEqual(dark.range[1]);
			}
		}
	});
});

describe('the darkest areas a trip reaches', () => {
	test('they are the areas the planner finds, named in plain words, with their cautions and stars', async () => {
		for (const r of planned) {
			const files = regionFiles(r.id)!;
			const areas = (await files.areas())!;
			const origin = r.origins[0]!;
			const travel = await files.travel(origin.group);
			for (const mode of r.modes) {
				const reached = darkestReached(travel, areas, origin.id, mode, 180, moonlit);
				const found = areasWithin(travel, origin.id, mode, 180);
				expect(reached.map(({ id }) => id)).toEqual(found.map(({ area }) => area));
				for (const area of reached) {
					const listed = areas.areas[area.id]!;
					expect(area.name).toBe(areaName(listed));
					expect(area.cautions).toEqual(listed.cautions.map(cautionWords));
					expect(area.stars.known).toBe(listed.darkness !== null);
				}
			}
		}
	});

	test('the darkest area within a longer trip is at least as dark as the one within a shorter trip', async () => {
		for (const r of planned) {
			const files = regionFiles(r.id)!;
			const areas = (await files.areas())!;
			for (const group of [...new Set(r.origins.map(({ group }) => group))].slice(0, 6)) {
				const travel = await files.travel(group);
				for (const origin of r.origins.filter((o) => o.group === group)) {
					const reached = darkestReached(travel, areas, origin.id, r.modes[0]!, 180, moonless).toSorted(
						(a, b) => Math.min(...a.within) - Math.min(...b.within)
					);
					const middles = reached.map(({ stars }) => (stars.range[0] + stars.range[1]) / 2);
					middles.slice(1).forEach((middle, i) => expect(middle, origin.id).toBeGreaterThanOrEqual(middles[i]! - 0.05));
				}
			}
		}
	});

	test('a start with no trips found gives no areas rather than an invented one', async () => {
		const r = planned[0]!;
		const files = regionFiles(r.id)!;
		const areas = (await files.areas())!;
		const travel = await files.travel(r.origins[0]!.group);
		expect(darkestReached(travel, areas, 'nowhere-at-all', r.modes[0]!, 180, moonlit)).toEqual([]);
	});
});

describe('the Home screen', () => {
	const page = read('src/routes/+page.svelte');
	const stars = read('src/lib/ui/StarsTonight.svelte');

	test('opens on the real sky with what Cosmos is for, a search and the night to choose, then the answer for that night', () => {
		const [sky, rest] = page.split('</SkyPanel>');
		expect(sky).toContain('The universe is closer than you think.');
		expect(sky).toContain('<PlaceSearch large />');
		for (const when of ['Tonight', 'Tomorrow', 'This weekend']) expect(page).toContain(`${when === 'This weekend' ? 'weekend' : when.toLowerCase()}: '${when}'`);
		// The verdict for the chosen night comes first under the sky, before anything else on the page.
		expect(rest!.indexOf('class="tonight"')).toBeLessThan(rest!.indexOf('class="kinds"'));
		expect(page).toMatch(/<StarsTonight \{city\} \{moment\} haze=\{/);
	});

	test('the coming events are the real year of events, never a made-up list', () => {
		expect(page).toMatch(/yearAhead\(city\.at, new Date\(\), records\)/);
		expect(page).toContain('href="/events"');
	});

	test('every dark area keeps its unchecked label and cautions, and the darkness keeps its credit', () => {
		expect(stars).toContain('{phrases.areaUnchecked}');
		expect(stars).toMatch(/area\.cautions/);
		expect(stars).toContain('https://doi.org/10.5880/GFZ.1.4.2016.001');
		expect(stars).toContain('CC BY-NC 4.0');
		expect(stars).toContain('Darkness from the 2025 sky glow');
		expect(stars).toContain("raised by the growth of NASA's Black Marble satellite light since 2014");
		expect(stars).toContain('Satellites miss some LED');
		expect(stars).toContain('{hazeNote}');
	});

	test('a town with no darkness map says so, and the start is only ever a listed neighbourhood', () => {
		expect(stars).toMatch(/is not known yet/);
		expect(stars).toContain('rememberStart(regionId, id)');
		expect(stars).not.toMatch(/geolocation|getCurrentPosition/);
	});
});
