import { describe, expect, expectTypeOf, test } from 'vitest';
import { cities } from '#content/cities.ts';
import { places } from '#content/places.ts';
import type { NotConfirmed, Place, PublishedPlace } from '#lib/core/contracts.ts';
import { inRegion } from '#lib/map/region.ts';
import { byDrive, homeCity, pinsFor, withinDrive } from '#lib/places/near.ts';
import { createPlaceRepository, problems } from '#lib/places/repository.ts';
import * as words from '#lib/places/words.ts';
import { sourcesOf } from '#lib/places/words.ts';

const today = new Date('2026-12-19T15:30:00Z');

/** An invented place, used only in these tests. */
const example: PublishedPlace = {
	id: 'test-place',
	name: 'Invented Test Place',
	at: { lat: 0, lon: 0 },
	pin: 'exact',
	cityId: 'hyderabad',
	about: { value: null },
	status: 'published',
	visitorsWelcome: 'private-accepts-bookings',
	nightAccess: { value: 'stay-required', method: 'phoned', checkedOn: '2026-12-01' },
	recheckBy: '2027-06-01',
	secondReview: '2026-12-02',
	openSky: { value: null },
	road: { value: 'paved', method: 'visited', checkedOn: '2026-12-01' },
	toilets: { value: null },
	food: { value: null },
	stay: { value: null },
	phoneSignal: { value: null },
	safetyNotes: { value: null },
	skyGlow: null,
	drive: null
};

/** Forces a bad entry past the compiler, as a careless edit might. */
const altered = (change: object) => ({ ...example, ...change }) as Place;
const shown = (place: Place, on = today) => createPlaceRepository([place]).near('hyderabad', on);

describe('a place is shown only when it has earned it', () => {
	test('a confirmed, current place is shown, even with unknown facilities', () => {
		expect(shown(example)).toEqual([example]);
	});

	test.each<[string, object]>([
		['night access is not confirmed', { nightAccess: { value: null } }],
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
		['there is no open view of the sky', { openSky: { value: false, method: 'visited', checkedOn: '2026-12-01' } }],
		['it is a draft', { status: 'draft' }],
		['it is paused', { status: 'paused' }],
		['it was rejected', { status: 'rejected' }]
	])('hidden when %s', (_, change) => {
		expect(shown(altered(change))).toEqual([]);
	});

	test('stays visible on its last day, in India time, then disappears', () => {
		expect(shown(example, new Date('2027-06-01T18:29:00Z'))).toHaveLength(1);
		expect(shown(example, new Date('2027-06-01T18:30:00Z'))).toHaveLength(0);
	});

	test('only appears for its own city', () => {
		expect(createPlaceRepository([example]).near('bengaluru', today)).toEqual([]);
	});

	test('the compiler also refuses unconfirmed night access', () => {
		expectTypeOf<NotConfirmed>().not.toExtend<PublishedPlace['nightAccess']>();
	});
});

describe('the real place list', () => {
	test('has no broken entries', () => {
		const cityIds = cities.map((c) => c.id);
		for (const place of places) {
			expect(problems(place, new Date()), place.id).toEqual([]);
			expect(cityIds, place.id).toContain(place.cityId);
			expect(inRegion(place.at), `${place.id} is off the map`).toBe(true);
		}
		expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
		for (const { id } of places) expect(id).toMatch(/^[a-z0-9-]+$/);
	});

	test('a draft lacks only the second review, so publishing it is a small, checkable step', () => {
		for (const place of places.filter(({ status }) => status === 'draft')) {
			const published = { ...place, status: 'published' } as Place;
			expect(problems(published, new Date()), place.id).toEqual(['secondReview: nobody else has read the evidence']);
		}
	});

	test('official facts come from government or forest department pages', () => {
		for (const url of places.flatMap(sourcesOf)) {
			expect(new URL(url).host).toMatch(/(^|\.)(telangana\.gov\.in|deccanwoodsandtrails\.com|amrabadtigerreserve\.com)$/);
		}
	});
});

describe('near a town', () => {
	const [first, second, third] = [
		{ ...example, id: 'a', at: { lat: 17.32, lon: 77.86 }, drive: { km: 70, minutes: 66, source: 'OSRM', checkedOn: '2026-12-01' } },
		{ ...example, id: 'b', at: { lat: 17.31, lon: 77.88 }, drive: { km: 137, minutes: 116, source: 'OSRM', checkedOn: '2026-12-01' } },
		{ ...example, id: 'c', at: { lat: 16.4, lon: 78.8 }, drive: null }
	] as [Place, Place, Place];

	test('a suburb uses its city, and a far town uses none', () => {
		expect(homeCity({ lat: 17.49, lon: 78.39 })?.id).toBe('hyderabad'); // Kukatpally
		expect(homeCity({ lat: 17.98, lon: 79.6 })).toBeNull(); // Warangal
		expect(homeCity({ lat: 12.97, lon: 77.59 })?.id).toBe('bengaluru');
	});

	test('the drive filter leaves out places with no known drive', () => {
		expect(withinDrive([first, second, third], 90).map(({ id }) => id)).toEqual(['a']);
		expect(withinDrive([first, second, third], null)).toHaveLength(3);
		expect([third, second, first].toSorted(byDrive).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
	});

	test('neighbours share a pin, and every place has one', () => {
		expect(pinsFor([first, second, third]).map(({ numbers }) => numbers)).toEqual([[1, 2], [3]]);
	});
});

describe('what a place page says', () => {
	test('anything unknown reads "Not confirmed"', () => {
		expect([words.yesNo, words.roadWord, words.signalWord, words.accessLong].map((say) => say({ value: null }))).toEqual(
			Array(4).fill('Not confirmed')
		);
		expect(words.howChecked({ value: null })).toBe('');
	});

	test('a known "no" is not mistaken for unknown', () => {
		expect(words.yesNo({ value: false, method: 'phoned', checkedOn: '2026-12-01' })).toBe('No');
	});

	test('drive times are rounded and never promised', () => {
		expect([4, 19, 60, 66, 116, 152].map(words.driveTime)).toEqual([
			'5 minutes', '20 minutes', '1 hour', '1 hour 5 minutes', '1 hour 55 minutes', '2 hours 30 minutes'
		]);
		expect(words.driveLine({ ...example, drive: null }, 'Hyderabad')).toBe('Drive time not known');
	});

	test('says how and when a fact was checked', () => {
		expect(words.howChecked(example.nightAccess)).toBe('Confirmed by phone, 1 December 2026');
		expect(words.wasVisited(example)).toBe(true);
		expect(words.wasVisited({ ...example, road: { value: null } })).toBe(false);
	});
});
