import { describe, expect, expectTypeOf, test } from 'vitest';
import { cities } from '#content/cities.ts';
import { places } from '#content/places.ts';
import type { NotConfirmed, Place, PublishedPlace } from '#lib/core/contracts.ts';
import { createPlaceRepository, problems } from '#lib/places/repository.ts';

const today = new Date('2026-12-19T15:30:00Z');

/** An invented place, used only in these tests. */
const example: PublishedPlace = {
	id: 'test-place',
	name: 'Invented Test Place',
	at: { lat: 0, lon: 0 },
	cityId: 'hyderabad',
	status: 'published',
	visitorsWelcome: 'private-accepts-bookings',
	nightAccess: { value: 'stay-required', method: 'phoned', checkedOn: '2026-12-01' },
	recheckBy: '2027-06-01',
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
	// Remove this test when the first place is approved, in Increment 3.
	test('has nothing published yet', () => {
		expect(places.filter((p) => p.status === 'published')).toEqual([]);
	});

	test('has no broken entries', () => {
		const cityIds = cities.map((c) => c.id);
		for (const place of places) {
			expect(problems(place, new Date()), place.id).toEqual([]);
			expect(cityIds).toContain(place.cityId);
		}
		expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
	});
});
