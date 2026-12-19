import { describe, expect, test } from 'vitest';
import { addDays, indiaDate, nightOf, nightSpan } from '#lib/core/night.ts';

const ist = (text: string) => new Date(`${text}+05:30`);

describe('nights', () => {
	test.each([
		['11 pm', '2026-12-19T23:00', '2026-12-19'],
		['1 am', '2026-12-20T01:00', '2026-12-19'],
		['just before noon', '2026-12-20T11:59', '2026-12-19'],
		['noon', '2026-12-20T12:00', '2026-12-20'],
		['after a month ends', '2027-02-01T02:00', '2027-01-31'],
		['after a year ends', '2027-01-01T00:30', '2026-12-31'],
		['leap day', '2028-03-01T03:00', '2028-02-29']
	])('%s belongs to the right night', (_, time, night) => {
		expect(nightOf(ist(time))).toBe(night);
	});

	test('a night runs from noon to noon, India time', () => {
		const { start, end } = nightSpan('2026-12-19');
		expect(start).toEqual(ist('2026-12-19T12:00'));
		expect(end).toEqual(ist('2026-12-20T12:00'));
	});

	test('the India date differs from the UTC date after 6:30 pm UTC', () => {
		expect(indiaDate(new Date('2026-12-19T18:29:00Z'))).toBe('2026-12-19');
		expect(indiaDate(new Date('2026-12-19T18:30:00Z'))).toBe('2026-12-20');
	});

	test('counts days across months', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
	});

	test.each(['', 'tonight', '2027-02-30', '2027-13-01', '2027-1-1'])('rejects %j', (bad) => {
		expect(() => nightSpan(bad)).toThrow(RangeError);
	});
});
