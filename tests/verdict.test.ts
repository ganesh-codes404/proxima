import { describe, expect, test } from 'vitest';
import type { HourWeather } from '#lib/core/contracts.ts';
import { night as nightAt } from '#lib/sky/engine.ts';
import { judge, moonIsUp } from '#lib/verdict/verdict.ts';

const hyderabad = { lat: 17.38405, lon: 78.45636 };
const night = nightAt(hyderabad, '2026-12-19'); // Moon about 80% lit, up until after 1 am
const dark = nightAt(hyderabad, '2026-12-09'); // new Moon
const ist = (text: string) => new Date(`${text}:00+05:30`);
const NOON = ist('2026-12-19T12:00');

type Hour = Partial<HourWeather>;
/** Hourly weather from 5:30 pm. `change` receives hours after 5:30 pm, so 7 is 12:30 am. */
const weather = (change: (hour: number) => Hour = () => ({}), from = '2026-12-19T17:30', count = 16): HourWeather[] =>
	Array.from({ length: count }, (_, i) => ({
		time: new Date(ist(from).getTime() + i * 3_600_000).toISOString(),
		cloudPct: 5,
		rainChancePct: 0,
		haze: 0.2,
		pm25: 20,
		...change(i)
	}));

describe('verdicts', () => {
	test('a clear evening is worth it', () => {
		expect(judge(night, weather(), NOON)).toMatchObject({ verdict: 'worth-it', reasons: ['clear', 'bright-moon'] });
	});
	test('a clear, moonless evening says so', () => {
		expect(judge(dark, weather(undefined, '2026-12-09T17:30'), ist('2026-12-09T12:00'))).toMatchObject({
			verdict: 'worth-it',
			reasons: ['clear', 'moonless']
		});
	});
	test('haze like Hyderabad had on 19 December 2026 makes it a maybe', () => {
		expect(judge(night, weather(() => ({ cloudPct: 0, haze: 0.77 })), NOON)).toMatchObject({
			verdict: 'maybe',
			reasons: ['hazy', 'bright-moon']
		});
	});
	test.each([
		['cloud', { cloudPct: 90 }, 'cloudy'],
		['rain', { rainChancePct: 70 }, 'rain'],
		['thick haze', { haze: 1.5 }, 'hazy']
	] as const)('%s all night means skip', (_, hour, reason) => {
		expect(judge(night, weather(() => hour), NOON)).toEqual({ known: true, verdict: 'skip', best: null, reasons: [reason], hazeKnown: true });
	});
	test.each([
		[30, 'worth-it'],
		[31, 'maybe'],
		[60, 'maybe'],
		[61, 'skip']
	])('%i%% cloud all night gives %s', (cloudPct, verdict) => {
		expect(judge(night, weather(() => ({ cloudPct })), NOON)).toMatchObject({ verdict });
	});
	test('finds the clear gap in a cloudy evening', () => {
		const result = judge(night, weather((h) => ({ cloudPct: h >= 3 && h < 5 ? 10 : 95 })), NOON);
		expect(result).toMatchObject({ verdict: 'worth-it', best: { from: ist('2026-12-19T20:30'), until: ist('2026-12-19T22:30') } });
	});
	test('one clear hour is not enough', () => {
		expect(judge(night, weather((h) => ({ cloudPct: h === 4 ? 10 : 95 })), NOON)).toMatchObject({ verdict: 'skip' });
	});
	test('a sky that only clears after 1 am is a maybe', () => {
		const result = judge(night, weather((h) => ({ cloudPct: h >= 9 ? 5 : 95 })), NOON);
		expect(result).toMatchObject({ verdict: 'maybe', best: { from: ist('2026-12-20T02:30') } });
		expect(result.known && result.reasons[0]).toBe('late');
	});
});

describe('looking partway through the night', () => {
	test('hours already gone do not count', () => {
		expect(judge(night, weather((h) => ({ cloudPct: h < 5 ? 0 : 95 })), ist('2026-12-19T23:00'))).toMatchObject({ verdict: 'skip' });
	});
	test.each(['2026-12-19T23:50', '2026-12-20T00:40', '2026-12-20T02:15'])('a clear sky at %s is not called late', (now) => {
		expect(judge(night, weather(), ist(now))).toMatchObject({ verdict: 'worth-it', reasons: ['clear', expect.anything()] });
	});
	test('just before sunrise there is no verdict', () => {
		expect(judge(night, weather(), ist('2026-12-20T05:30'))).toEqual({ known: false, reason: 'nearly-over' });
	});
});

describe('missing weather is never guessed', () => {
	test('no forecast', () => expect(judge(night, [], NOON)).toEqual({ known: false, reason: 'no-forecast' }));
	test('half a forecast', () => {
		expect(judge(night, weather(undefined, undefined, 5), NOON)).toEqual({ known: false, reason: 'no-forecast' });
	});
	test('unknown haze is reported, not treated as clean air', () => {
		expect(judge(night, weather(() => ({ haze: null })), NOON)).toMatchObject({ verdict: 'worth-it', hazeKnown: false });
	});
});

test('every verdict that needs a reason has one, for every hour of the night', () => {
	const levels = [0, 45, 90];
	for (let seed = 0; seed < 400; seed++) {
		const hours = weather((h) => ({ cloudPct: levels[(seed * (h + 3) * 7 + h * h + (seed >> 3)) % 3]! }));
		const now = new Date(ist('2026-12-19T17:00').getTime() + (seed % 25) * 30 * 60_000);
		const result = judge(night, hours, now);
		if (!result.known) continue;
		expect(result.reasons.length).toBeGreaterThan(0);
		expect(result.best === null).toBe(result.verdict === 'skip');
		if (result.best) expect(result.best.from.getTime()).toBeGreaterThanOrEqual(now.getTime());
	}
});

test('knows when the Moon is up', () => {
	expect(moonIsUp(night, ist('2026-12-19T21:00'))).toBe(true);
	expect(moonIsUp(night, ist('2026-12-20T05:00'))).toBe(false);
});
