import type { HourWeather, Night } from '../core/contracts.ts';
import type { Outlook, Reason, Span } from '../verdict/verdict.ts';
import type { ThingToSee } from './looking.ts';

// Everything Cosmos says about a night, in one place, so the tone stays consistent.

const india = { timeZone: 'Asia/Kolkata' } as const;

/** "7:05 pm", or "7 pm" on the hour. */
export const clock = (time: Date) =>
	time
		.toLocaleTimeString('en-IN', { ...india, hour: 'numeric', minute: '2-digit', hour12: true })
		.toLowerCase() // browsers disagree on "pm" or "PM"
		.replace(':00', '')
		.replace(/\s/g, '\u00a0');
/** Rounded to the nearest quarter hour, for advice that should not sound exact. */
export const roughly = (time: Date) => clock(new Date(Math.round(time.getTime() / 900_000) * 900_000));
export const weekday = (date: string, style: 'long' | 'short' = 'long') =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { ...india, weekday: style });
export const fullDate = (date: string) =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { ...india, weekday: 'long', day: 'numeric', month: 'long' });

const directions = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (azimuth: number) => directions[Math.round(azimuth / 45) % 8]!;

export function height(altitude: number): string {
	if (altitude < 20) return 'low';
	if (altitude < 45) return 'partway up';
	if (altitude < 70) return 'high up';
	return 'almost overhead';
}
/** "low in the south-west", or "almost overhead". */
export const whereabouts = ({ altitude, azimuth }: { altitude: number; azimuth: number }) =>
	altitude >= 70 ? height(altitude) : `${height(altitude)} in the ${compass(azimuth)}`;

export type NightName = { date: string; isTonight: boolean };
export const verdictWord = { 'worth-it': 'Worth it', maybe: 'Maybe', skip: 'Skip' } as const;

/** The answer in two parts: the verdict, and what it is for. */
export function headlineParts(outlook: Outlook, things: ThingToSee[], night: NightName): [string, string?] {
	const [verdict, what] = headline(outlook, things, night).split(', for ');
	return what ? [`${verdict},`, `for ${what}`] : [verdict!];
}

export function headline(outlook: Outlook, things: ThingToSee[], { date, isTonight }: NightName): string {
	const when = isTonight ? 'tonight' : `on ${weekday(date)}`;
	if (!outlook.known) {
		return outlook.reason === 'nearly-over' ? 'The night is nearly over.' : `No cloud forecast for ${isTonight ? 'tonight' : weekday(date)}.`;
	}
	if (outlook.verdict === 'skip') return `Skip ${isTonight ? 'tonight' : weekday(date)}.`;
	const names = things.slice(0, 2).map((thing) => thing.name.split(',')[0]!.replace(/^The /, 'the '));
	return `${verdictWord[outlook.verdict]} ${when}${names.length ? `, for ${names.join(' and ')}` : ''}.`;
}

/** The question the screen answers, for the night shown. */
export const askFor = ({ date, isTonight }: NightName) => (isTonight ? 'Is tonight worth it?' : `Is ${weekday(date)} worth it?`);

export type Tone = 'yes' | 'maybe' | 'no' | 'plain';

/** The answer in a word or two, drawn as large as the screen allows, and how good it is. */
export function shortAnswer(outlook: Outlook, { isTonight }: NightName): { answer: string; tone: Tone } {
	if (!outlook.known) return outlook.reason === 'nearly-over' ? { answer: 'Too late.', tone: 'plain' } : { answer: 'Not sure.', tone: 'plain' };
	if (outlook.verdict === 'worth-it') return { answer: 'Yes.', tone: 'yes' };
	if (outlook.verdict === 'maybe') return { answer: 'Maybe.', tone: 'maybe' };
	return { answer: isTonight ? 'Not tonight.' : 'Skip it.', tone: 'no' };
}

/** What makes it worth stepping out for, under the answer. */
export function forWhat(outlook: Outlook, things: ThingToSee[]): string | null {
	if (!outlook.known || outlook.verdict === 'skip') return null;
	const names = things.slice(0, 2).map((thing) => thing.name.split(',')[0]!.replace(/^The /, 'the '));
	return names.length ? `Go out for ${names.join(' and ')}.` : null;
}

/** The three facts on the glance band, each a short word with its detail. */
export function glance(seen: Conditions, moonLit: number): { name: string; word: string; detail: string }[] {
	const high = seen.cloud[1];
	const cloud = high <= 10 ? 'Clear' : high <= 30 ? 'Light' : high <= 70 ? 'Patchy' : 'Cloudy';
	const lit = Math.round(moonLit * 100);
	const moon = moonLit < 0.05 ? 'None' : moonLit < 0.35 ? 'Thin' : moonLit < 0.65 ? 'Half' : moonLit < 0.95 ? 'Bright' : 'Full';
	const air = seen.haze === null ? 'Not known' : { 'Clear air': 'Clean', 'Slight haze': 'Light haze' }[hazeWord(seen.haze)] ?? hazeWord(seen.haze);
	return [
		{ name: 'Clouds', word: cloud, detail: `${range(seen.cloud)} of the sky${seen.rain >= 20 ? `, rain up to ${seen.rain}%` : ''}` },
		{ name: 'Moon', word: moon, detail: `${lit}% lit` },
		{ name: 'Air', word: air, detail: seen.haze === null ? 'No haze forecast yet' : hazeWord(seen.haze) }
	];
}

export const bestHours = ({ from, until }: Span, now: Date) =>
	from.getTime() - now.getTime() < 15 * 60_000
		? `Best from now until ${roughly(until)}.`
		: `Best from ${roughly(from)} to ${roughly(until)}.`;

export type Conditions = { cloud: [number, number]; rain: number; haze: number | null; pm25: number | null };

/** The range of weather across some hours, or null if none are forecast. */
export function conditions(weather: HourWeather[], { from, until }: Span): Conditions | null {
	const hours = weather.filter(({ time }) => Date.parse(time) + 3_600_000 > from.getTime() && Date.parse(time) < until.getTime());
	if (!hours.length) return null;
	const highest = (pick: (hour: HourWeather) => number | null) => {
		const values = hours.map(pick).filter((value) => value !== null);
		return values.length ? Math.max(...values) : null;
	};
	const cloud = hours.map((hour) => hour.cloudPct);
	return {
		cloud: [Math.min(...cloud), Math.max(...cloud)],
		rain: highest((hour) => hour.rainChancePct)!,
		haze: highest((hour) => hour.haze),
		pm25: highest((hour) => hour.pm25)
	};
}

export const range = ([low, high]: [number, number]) => (low === high ? `${low}%` : `${low}% to ${high}%`);

/** Plain names for aerosol optical depth, matched to the verdict's own cut-offs. */
export function hazeWord(haze: number): string {
	if (haze < 0.3) return 'Clear air';
	if (haze < 0.6) return 'Slight haze';
	if (haze < 1.2) return 'Hazy';
	return 'Thick haze';
}

export function explain(reason: Reason, seen: Conditions, night: Night, best: Span | null): string {
	switch (reason) {
		case 'clear':
			return seen.cloud[1] === 0 ? 'No cloud is expected.' : `Little cloud is expected, ${range(seen.cloud)} of the sky.`;
		case 'patchy-cloud':
			return `Cloud will come and go, covering up to ${seen.cloud[1]}% of the sky.`;
		case 'cloudy':
			return `Cloud is expected to cover up to ${seen.cloud[1]}% of the sky.`;
		case 'rain':
			return `The chance of rain reaches ${seen.rain}%.`;
		case 'hazy':
			return 'The air is hazy, so only the brighter things will show.';
		case 'late':
			return `The evening is poor, and the sky only clears around ${roughly(best!.from)}.`;
		case 'bright-moon':
			return `The Moon is ${Math.round(night.moonLit * 100)}% lit. It is lovely to look at, but its light hides faint stars and the Milky Way.`;
		case 'moonless':
			return 'Moonlight will not get in the way, so fainter stars have a better chance.';
	}
}

export type NightOutlook = NightName & { outlook: Outlook };

/** For a night to skip: which coming night to wait for. */
export function betterNight(nights: NightOutlook[], date: string): string | null {
	const later = nights.filter((night) => night.date > date && night.outlook.known);
	const first = (verdict: string) => later.find(({ outlook }) => outlook.known && outlook.verdict === verdict);
	const clear = first('worth-it');
	if (clear) return `${weekday(clear.date)} looks better.`;
	const mixed = first('maybe');
	if (mixed) return `${weekday(mixed.date)} might be better.`;
	return later.length ? 'The nights after it do not look better yet.' : null;
}

export function weatherTrouble(reason: 'offline' | 'limit-reached' | 'too-far-ahead' | 'unavailable'): string {
	const still = 'The Moon, planets and stars shown here are still right, because Cosmos works them out on your device.';
	switch (reason) {
		case 'offline':
			return `You are offline, so there is no cloud forecast. ${still}`;
		case 'limit-reached':
			return `Cosmos has used up today's free weather requests. They start again at 5:30 am. ${still}`;
		default:
			return `The weather service is not answering, so Cosmos cannot say if tonight is worth it. Look up before you head out. ${still}`;
	}
}

export function ago(then: Date, now: Date): string {
	const minutes = Math.round((now.getTime() - then.getTime()) / 60_000);
	if (minutes < 2) return 'just now';
	if (minutes < 60) return `${minutes} minutes ago`;
	const hours = Math.round(minutes / 60);
	return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
}
