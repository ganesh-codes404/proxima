import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, test } from 'vitest';
import { destinations } from '#content/destinations/index.ts';
import { regions } from '#content/regions.ts';
import type { Calculated, Destination, NotConfirmed, PublishedDestination } from '#lib/core/contracts.ts';
import { hiddenPlaces, hiddenWords, inlinedIn, isHiddenPlace, isPlaceRows, leadWords, leaksIn, placeLeaksIn, type PlaceRow } from '#lib/destinations/leaks.ts';
import { createDestinationRepository, problems } from '#lib/destinations/repository.ts';
import { boxContains } from '#lib/map/region.ts';
import { byDrive, pinsFor, withinDrive } from '#lib/places/near.ts';
import * as words from '#lib/places/words.ts';
import { sourcesOf } from '#lib/places/words.ts';

const today = new Date('2026-12-19T15:30:00Z');
const unknown = { value: null } as const;
const checked = { method: 'phoned', checkedOn: '2026-12-01' } as const;

/** An invented destination, used only in these tests. */
const example: PublishedDestination = {
	id: 'test-place',
	name: 'Invented Test Place',
	at: { lat: 0, lon: 0 },
	pin: 'exact',
	regionId: 'hyderabad',
	kind: 'camp',
	about: unknown,
	status: 'published',
	visitorsWelcome: 'private-accepts-bookings',
	nightAccess: { value: 'stay-required', ...checked },
	recheckBy: '2027-06-01',
	secondReview: '2026-12-02',
	hours: unknown,
	closedMonths: unknown,
	openSky: unknown,
	road: { value: 'paved', method: 'visited', checkedOn: '2026-12-01' },
	parking: unknown,
	toilets: unknown,
	food: unknown,
	water: unknown,
	stay: unknown,
	phoneSignal: unknown,
	safetyNotes: unknown,
	afterDarkWarning: unknown,
	horizonNotes: unknown,
	skySeen: unknown,
	reports: [],
	skyGlow: null,
	drive: null
};
const glow: Calculated<{ band: 3; dataYear: number }> = {
	value: { band: 3, dataYear: 2015 },
	provenance: { kind: 'calculated', source: 'World Atlas 2015', url: 'https://doi.org/10.5880/GFZ.1.4.2016.001', asOf: '2026-12-19' }
};
const drive = (minutes: number): Calculated<{ km: number; minutes: number }> => ({
	value: { km: minutes, minutes },
	provenance: { kind: 'estimate', source: 'OSRM', url: 'https://routing.openstreetmap.de/about.html', asOf: '2026-12-01' }
});

/** Forces a bad entry past the compiler, as a careless edit might. */
const altered = (change: object) => ({ ...example, ...change }) as Destination;
const shown = (destination: Destination, on = today) => createDestinationRepository([destination]).near('hyderabad', on);

describe('a destination is shown only when it has earned it', () => {
	test('a confirmed, current destination is shown, even with unknown facilities', () => {
		expect(shown(example)).toEqual([example]);
	});

	test('so is one with its calculations, visit notes, hours and closed months filled in properly', () => {
		const full = altered({
			skyGlow: glow,
			drive: drive(70),
			hours: { value: { from: '18:00', until: '06:00' }, ...checked },
			closedMonths: { value: [6, 7, 8], ...checked },
			skySeen: { value: 'milky-way-faint', method: 'visited', checkedOn: '2026-12-01' },
			reports: [{ date: '2026-12-10', kind: 'road', summary: 'Pothole near the gate', status: 'resolved', outcome: 'Repaired' }]
		});
		expect(problems(full, today)).toEqual([]);
	});

	test.each<[string, object]>([
		['night access is not confirmed', { nightAccess: unknown }],
		['it is closed at night', { nightAccess: { ...example.nightAccess, value: 'closed' } }],
		['access is only known from a map', { nightAccess: { ...example.nightAccess, method: 'map-data' } }],
		['an official source has no link', { nightAccess: { ...example.nightAccess, method: 'official-source' } }],
		['the check is dated in the future', { nightAccess: { ...example.nightAccess, checkedOn: '2026-12-25' } }],
		['the check has no date', { nightAccess: { value: 'open', method: 'phoned' } }],
		['the check has expired', { recheckBy: '2026-12-18' }],
		['the re-check is set too far ahead', { recheckBy: '2027-12-01' }],
		['the re-check date is missing', { recheckBy: undefined }],
		['visitors are not openly welcome', { visitorsWelcome: 'private' }],
		['nobody else has read the evidence', { secondReview: undefined }],
		['the second review is older than the check', { secondReview: '2026-11-30' }],
		['the second review is in the future', { secondReview: '2026-12-25' }],
		['a confirmed source warns against being there after dark', { afterDarkWarning: { value: 'Do not stay after sunset.', ...checked } }],
		['there is no open view of the sky', { openSky: { value: false, method: 'visited', checkedOn: '2026-12-01' } }],
		['a reported problem is still being looked into', { reports: [{ date: '2026-12-18', kind: 'safety', summary: 'Gate locked at 8 pm', status: 'open' }] }],
		['a report has no valid date', { reports: [{ date: 'last week', kind: 'other', summary: 'Noise', status: 'resolved' }] }],
		['the sky was "seen" without a visit', { skySeen: { value: 'milky-way-clear', ...checked } }],
		['opening hours are not times of day', { hours: { value: { from: '6 pm', until: '6 am' }, ...checked } }],
		['closed months are not months', { closedMonths: { value: [0, 13], ...checked } }],
		['town light does not say where it came from', { skyGlow: { value: { band: 3, dataYear: 2015 } } }],
		['a drive time names no source', { drive: { value: { km: 70, minutes: 66 }, provenance: { ...drive(66).provenance, source: '' } } }],
		['a calculation is dated in the future', { skyGlow: { ...glow, provenance: { ...glow.provenance, asOf: '2027-01-01' } } }],
		['a calculation claims to be a forecast', { skyGlow: { ...glow, provenance: { ...glow.provenance, kind: 'forecast' } } }],
		['it is a candidate', { status: 'candidate' }],
		['it is a draft', { status: 'draft' }],
		['it is paused', { status: 'paused' }],
		['it was rejected', { status: 'rejected' }]
	])('hidden when %s', (_, change) => {
		expect(shown(altered(change))).toEqual([]);
	});

	test('a calculated value without a source is named in the problems', () => {
		expect(problems(altered({ skyGlow: { value: { band: 3, dataYear: 2015 } } }), today)).toEqual([
			'skyGlow: the calculation does not say where it came from'
		]);
	});

	test('stays visible on its last day, in India time, then disappears', () => {
		expect(shown(example, new Date('2027-06-01T18:29:00Z'))).toHaveLength(1);
		expect(shown(example, new Date('2027-06-01T18:30:00Z'))).toHaveLength(0);
	});

	test('only appears for its own region', () => {
		expect(createDestinationRepository([example]).near('bengaluru', today)).toEqual([]);
	});

	test('the compiler also refuses unconfirmed night access', () => {
		expectTypeOf<NotConfirmed>().not.toExtend<PublishedDestination['nightAccess']>();
	});
});

describe('unpublished destinations never reach the finished site', () => {
	const candidate = altered({ id: 'invented-candidate', name: 'Invented Candidate Camp', status: 'candidate', nightAccess: unknown });
	const draft = altered({ id: 'invented-draft', name: 'Invented Draft Hotel', status: 'draft' });

	test('candidates and drafts are hidden words, published ones are not', () => {
		expect(hiddenWords([example, candidate, draft])).toEqual(['invented-candidate', 'Invented Candidate Camp', 'invented-draft', 'Invented Draft Hotel']);
	});

	test('a candidate named in a built page is caught, and so is a page named after it', () => {
		const words = hiddenWords([candidate]);
		expect(leaksIn([{ path: 'build/places.html', text: '<h2>Invented Candidate Camp</h2>' }], words)).toEqual(['Invented Candidate Camp in build/places.html']);
		expect(leaksIn([{ path: 'build/places/invented-candidate.html', text: '' }], words)).toEqual(['invented-candidate in build/places/invented-candidate.html']);
		expect(leaksIn([{ path: 'build/index.html', text: '<h1>Tonight</h1>' }], words)).toEqual([]);
	});
});

describe('leads never reach the app', () => {
	const leads = [{ id: 'invented-lead', name: 'Invented Lead Camp' }, { id: 'test-place', name: 'Invented Test Place' }];

	test('every lead is a hidden word until it is in the destination list, whose status then decides', () => {
		expect(leadWords(leads, [])).toEqual(['invented-lead', 'Invented Lead Camp', 'test-place', 'Invented Test Place']);
		expect(leadWords(leads, [example])).toEqual(['invented-lead', 'Invented Lead Camp']);
	});

	test('a lead folded into the code as base64 is caught too', () => {
		const code = `const a = "data:application/json;base64,${btoa('["Invented Lead Camp"]')}";`;
		const files = inlinedIn('build/_app/x.js', code);
		expect(files).toEqual([{ path: 'build/_app/x.js (inlined application/json #1)', text: '["Invented Lead Camp"]' }]);
		expect(leaksIn(files, leadWords(leads, []))).toHaveLength(1);
	});

	test('a lead named in a built page is caught', () => {
		expect(leaksIn([{ path: 'build/places.html', text: '<p>Invented Lead Camp</p>' }], leadWords(leads, []))).toEqual(['Invented Lead Camp in build/places.html']);
	});

	test("no lead from the pipeline's research files appears anywhere in the app's source", () => {
		const research = new URL('../research/generated/', import.meta.url);
		const real = readdirSync(research, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/leads.json`, research)))
			.flatMap((entry) => JSON.parse(readFileSync(new URL(`${entry.name}/leads.json`, research), 'utf8')).leads as { id: string; name: string }[]);
		expect(real.length).toBeGreaterThan(5);
		const source = new URL('../src/', import.meta.url);
		const files = readdirSync(source, { recursive: true, encoding: 'utf8' })
			.filter((path) => /\.(ts|svelte|json|md|html|css)$/.test(path) && !path.endsWith('provenance.json'))
			.map((path) => ({ path: `src/${path}`, text: readFileSync(new URL(path, source), 'utf8') }));
		expect(files.length).toBeGreaterThan(50);
		// The place index is checked the way the build check does it: a map place may share a lead's name, never lie where it lies.
		const rowsOf = (file: { path: string; text: string }) => (file.path.endsWith('.json') && isPlaceRows(JSON.parse(file.text)) ? (JSON.parse(file.text) as PlaceRow[]) : null);
		const hidden = hiddenPlaces([], real.filter(({ id }) => !destinations.some((d) => d.id === id)));
		expect(leaksIn(files.filter((file) => !rowsOf(file)), leadWords(real, destinations))).toEqual([]);
		expect(files.flatMap((file) => placeLeaksIn(file.path, rowsOf(file) ?? [], hidden))).toEqual([]);
	});

	test('the place index may hold a map place that only shares a lead’s name, never the lead itself (D7, narrowed)', () => {
		const hidden = hiddenPlaces([], [{ id: 'invented-lead', name: 'Invented Lead Camp', at: { lat: 13, lon: 77 }, osm: 'node/1' }]);
		const row = (name: string, lat: number, lon: number): PlaceRow => [name, '', 0, lat, lon, 0, null];
		// 0.3 km away is the lead itself; 2 km away is another place with the same name.
		expect(placeLeaksIn('places/il.json', [row('Invented Lead Camp', 13.0027, 77)], hidden)).toHaveLength(1);
		expect(placeLeaksIn('places/il.json', [row('Invented Lead Camp', 13.018, 77)], hidden)).toEqual([]);
		expect(isHiddenPlace(['Invented Lead Camp'], { lat: 14, lon: 78 }, 'node/1', hidden)).toBe(true);
		expect(isHiddenPlace(['Invented Lead Camp'], { lat: 14, lon: 78 }, 'node/2', hidden)).toBe(false);
		expect(isHiddenPlace(['Another Hill'], { lat: 13, lon: 77 }, null, hidden)).toBe(false);
		// A lead with no position hides every place that shares its name.
		const nowhere = hiddenPlaces([], [{ id: 'invented-lead', name: 'Invented Lead Camp' }]);
		expect(placeLeaksIn('places/il.json', [row('Invented Lead Camp', 20, 80)], nowhere)).toHaveLength(1);
		expect(isPlaceRows([row('A', 1, 2)])).toBe(true);
		expect(isPlaceRows([{ name: 'A' }])).toBe(false);
	});
});

describe('the real destination list', () => {
	test('has no broken entries, and each lies on its region map', () => {
		for (const destination of destinations) {
			expect(problems(destination, new Date()), destination.id).toEqual([]);
			const region = regions.find(({ id }) => id === destination.regionId);
			expect(region, destination.id).toBeDefined();
			if (region?.mapBox) expect(boxContains(region.mapBox, destination.at), `${destination.id} is off the map`).toBe(true);
		}
		expect(new Set(destinations.map((d) => d.id)).size).toBe(destinations.length);
		for (const { id } of destinations) expect(id).toMatch(/^[a-z0-9-]+$/);
	});

	test('a draft lacks only the second review, so publishing it is a small, checkable step', () => {
		for (const destination of destinations.filter(({ status }) => status === 'draft')) {
			const published = { ...destination, status: 'published' } as Destination;
			expect(problems(published, new Date()), destination.id).toEqual(['secondReview: nobody else has read the evidence']);
		}
	});

	test('official facts come from government or forest department pages', () => {
		for (const url of destinations.flatMap(sourcesOf)) {
			expect(new URL(url).host).toMatch(/(^|\.)(telangana\.gov\.in|deccanwoodsandtrails\.com|amrabadtigerreserve\.com)$/);
		}
	});

	test('every calculated value names its source', () => {
		for (const { id, skyGlow, drive } of destinations) {
			for (const calculated of [skyGlow, drive]) if (calculated) expect(calculated.provenance.url, id).toMatch(/^https:\/\//);
		}
	});
});

describe('near a town', () => {
	const [first, second, third] = [
		{ ...example, id: 'a', at: { lat: 17.32, lon: 77.86 }, drive: drive(66) },
		{ ...example, id: 'b', at: { lat: 17.31, lon: 77.88 }, drive: drive(116) },
		{ ...example, id: 'c', at: { lat: 16.4, lon: 78.8 }, drive: null }
	] as [Destination, Destination, Destination];

	test('the drive filter leaves out destinations with no known drive', () => {
		expect(withinDrive([first, second, third], 90).map(({ id }) => id)).toEqual(['a']);
		expect(withinDrive([first, second, third], null)).toHaveLength(3);
		expect([third, second, first].toSorted(byDrive).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
	});

	test('neighbours share a pin, and every destination has one', () => {
		expect(pinsFor([first, second, third]).map(({ numbers }) => numbers)).toEqual([[1, 2], [3]]);
	});
});

describe('what a destination page says', () => {
	test('anything unknown reads "Not confirmed"', () => {
		expect([words.yesNo, words.roadWord, words.signalWord, words.accessLong].map((say) => say(unknown))).toEqual(Array(4).fill('Not confirmed'));
		expect(words.howChecked(unknown)).toBe('');
	});

	test('a known "no" is not mistaken for unknown', () => {
		expect(words.yesNo({ value: false, ...checked })).toBe('No');
	});

	test('drive times are rounded and never promised', () => {
		expect([4, 19, 60, 66, 116, 152].map(words.driveTime)).toEqual([
			'5 minutes', '20 minutes', '1 hour', '1 hour 5 minutes', '1 hour 55 minutes', '2 hours 30 minutes'
		]);
		expect(words.driveLine({ ...example, drive: null }, 'Hyderabad')).toBe('Drive time not known');
		expect(words.driveLine({ ...example, drive: drive(66) }, 'Hyderabad')).toBe('At least 1 hour 5 minutes from the middle of Hyderabad');
	});

	test('says how and when a fact was checked', () => {
		expect(words.howChecked(example.nightAccess)).toBe('Confirmed by phone, 1 December 2026');
		expect(words.wasVisited(example)).toBe(true);
		expect(words.wasVisited({ ...example, road: unknown })).toBe(false);
	});

	test('a calculation is never listed as an official page', () => {
		expect(sourcesOf({ ...example, skyGlow: glow, drive: drive(66) })).toEqual([]);
	});
});
