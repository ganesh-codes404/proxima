import { meteorShowers } from '#content/meteor-showers.ts';
import type { SkyEvent } from '../core/contracts.ts';
import { indiaDate } from '../core/night.ts';
import { clock, fullDate, roughly } from '../tonight/words.ts';
import type { Rating } from '../verdict/event-rating.ts';
import type { Entry, MoonPhase } from './calendar.ts';

export const ratingWord: Record<Rating, string> = { 'worth-it': 'Worth planning for', maybe: 'Maybe', skip: 'Skip' };

export function eventName(event: SkyEvent): string {
	switch (event.kind) {
		case 'meteor-shower':
			return meteorShowers.find(({ id }) => id === event.showerId)!.name;
		case 'lunar-eclipse':
			return { total: 'Total eclipse of the Moon', partial: 'Partial eclipse of the Moon', penumbral: 'Faint eclipse of the Moon' }[event.type];
		case 'solar-eclipse':
			return event.coveredPct > 99.9 ? 'Total eclipse of the Sun' : 'Partial eclipse of the Sun';
		case 'moon-phase':
			return { new: 'New Moon', 'first-quarter': 'First quarter', full: 'Full Moon', 'last-quarter': 'Last quarter' }[event.phase];
	}
}
/** For use inside a sentence: "the Geminids", "the partial eclipse of the Sun". */
export const inSentence = (event: SkyEvent) => {
	const name = eventName(event);
	return `the ${event.kind === 'meteor-shower' ? name : name[0]!.toLowerCase() + name.slice(1)}`;
};

const hourInIndia = (time: Date) => new Date(time.getTime() + 5.5 * 3_600_000).getUTCHours();

/**
 * "Early Monday, 4 January, 3:30 am to 5:15 am." Uses the calendar date on the clock, because
 * "the night of 3 January" sends people out a day early or late.
 */
export function whenToLook({ from, until, event }: Pick<Entry, 'from' | 'until' | 'event'>): string {
	const say = event.kind === 'meteor-shower' ? roughly : clock;
	const day = fullDate(indiaDate(from));
	return `${hourInIndia(from) < 5 ? 'Early ' : ''}${day}, ${say(from)} to ${say(until)}`;
}
export const dayOnly = ({ from }: Pick<Entry, 'from'>) => `${hourInIndia(from) < 5 ? 'early on ' : ''}${fullDate(indiaDate(from))}`;
/** An event's date for the big answer: "4 Jan.", by the calendar date on the clock in India. */
export const shortDay = ({ from }: Pick<Entry, 'from'>) =>
	`${new Date(`${indiaDate(from)}T12:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })}.`;
/** The day of the month and the month, for the list of events worth marking. */
export const dayAndMonth = ({ from }: Pick<Entry, 'from'>) => {
	const date = new Date(`${indiaDate(from)}T12:00:00Z`);
	return { day: date.getUTCDate(), month: date.toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'short' }) };
};
export const monthName = (id: string) =>
	new Date(`${id}-15T12:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' });

/** 38 becomes "about 4 in 10". */
export function outOfTen(percent: number): string {
	if (percent < 8) return 'fewer than 1 in 10';
	if (percent > 94) return 'nearly all';
	return `about ${Math.round(percent / 10)} in 10`;
}

export function usualSky({ clearPct, from, event }: Entry): string | null {
	if (clearPct === null) return null;
	const month = new Date(from).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'long' });
	const hour = hourInIndia(from);
	if (event.kind === 'solar-eclipse' && hour >= 6) return `${month} skies: ${outOfTen(clearPct)} evenings here are usually clear.`;
	return `In ${month}, ${outOfTen(clearPct)} nights here are usually clear ${hour >= 1 && hour < 9 ? 'before dawn' : 'in the evening'}.`;
}

/** Short sentences on what to expect and why it earned its rating. */
export function whatToExpect({ event }: Entry, town: string): string[] {
	switch (event.kind) {
		case 'meteor-shower': {
			const most = event.mostPerHour;
			const count =
				most < 5
					? 'Only a few meteors an hour, even from a very dark place.'
					: `At most about ${Math.round(most / 5) * 5} meteors an hour from a very dark place, and far fewer from a city.`;
			const moon = `${Math.round(event.moonLit * 100)}% lit`;
			const light =
				event.moonLit < 0.25
					? 'Moonlight will not spoil it.'
					: event.moonUp
						? event.moonLit >= 0.5
							? `A bright Moon, ${moon}, hides most of them.`
							: `The Moon is up and ${moon}, so it hides some of them.`
						: `The Moon is ${moon}, but it is below the horizon during these hours.`;
			const hoursOff = Math.min(Math.abs(+event.peak - +event.best.from), Math.abs(+event.peak - +event.best.until)) / 3_600_000;
			const isDay = event.peak < event.best.from || event.peak > event.best.until;
			const fades = meteorShowers.find(({ id }) => id === event.showerId)!.fadesPerDegree ?? 0;
			// Worth saying only when missing the peak costs a third of the meteors or more.
			const missed = isDay && fades * hoursOff > 4.2 ? [`This shower is strongest for only a few hours, and that is at ${roughly(event.peak)}, outside dark hours here.`] : [];
			return [count, ...missed, light, ...(event.radiantAltitude < 30 ? [`They come from low in the sky as seen from ${town}, so many are missed.`] : [])];
		}
		case 'lunar-eclipse': {
			if (!event.seen) return [`Not visible from ${town}, because the Moon is below the horizon.`];
			if (event.type === 'penumbral') return ['The Moon only dims a little, and most people would not notice.'];
			const whole = event.type === 'total' ? "Earth's shadow covers the whole Moon, which often turns a deep red." : "Earth's shadow takes a bite out of the Moon.";
			return [whole, 'It is safe to watch with your eyes alone, and it looks good from a city.'];
		}
		case 'solar-eclipse': {
			if (!event.seen) return [`Not visible from ${town}, because the Sun is below the horizon.`];
			const peakSeen = event.peak >= event.seen.from && event.peak <= event.seen.until;
			const covered = Math.max(1, Math.round(event.coveredPct));
			return [
				peakSeen
					? `The Moon covers ${covered}% of the Sun at ${clock(event.peak)}.`
					: `The Moon covers up to ${covered}% of the Sun, but the deepest part happens while the Sun is down here.`
			];
		}
	}
}

export const EYE_SAFETY =
	'Never look at the Sun without certified eclipse glasses, marked ISO 12312-2. Sunglasses, phone cameras, X-ray film and smoked glass do not protect your eyes.';

export function sourceOf(event: SkyEvent): { text: string; url: string } {
	if (event.kind === 'meteor-shower') {
		return { text: 'Source: International Meteor Organization', url: meteorShowers.find(({ id }) => id === event.showerId)!.sourceUrl };
	}
	return event.kind === 'lunar-eclipse'
		? { text: "Compare with NASA's eclipse dates", url: 'https://eclipse.gsfc.nasa.gov/lunar.html' }
		: { text: "Compare with NASA's eclipse dates", url: 'https://eclipse.gsfc.nasa.gov/solar.html' };
}

export function phaseSentence(phases: MoonPhase[]): string {
	return phases
		.filter(({ phase }) => phase === 'new' || phase === 'full')
		.map((phase) => `${eventName(phase)} on ${fullDate(indiaDate(phase.time))}.`)
		.join(' ');
}
