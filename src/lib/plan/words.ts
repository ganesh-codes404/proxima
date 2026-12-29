import { eventName } from '../coming-up/words.ts';
import type { Mode } from '../core/contracts.ts';
import { addDays } from '../core/night.ts';
import type { PlannableEvent } from '../planner/events.ts';
import type { Category, Recommendation } from '../planner/types.ts';
import { rounded } from '../planner/window.ts';
import { driveTime } from '../places/words.ts';
import { clock } from '../tonight/words.ts';
import type { Forecasts } from '../weather/destinations.ts';
import type { Overnight, Priority, When } from './choices.ts';

// What the Plan screen says, apart from the planner's own words (src/lib/planner/words.ts). Plain words only.

export const whenWords: Record<When, string> = {
	tonight: 'Tonight',
	tomorrow: 'Tomorrow night',
	weekend: 'This weekend',
	week: 'The next 7 nights',
	dates: 'Choose dates'
};

const india = { timeZone: 'UTC' } as const; // dates here are calendar dates, so no time zone shifts them
const dayMonth = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { ...india, weekday: 'short', day: 'numeric', month: 'long' });

/** "Sat, 2 January", "Fri, 1 January and Sat, 2 January", "Mon, 28 December to Sun, 3 January". */
export function nightsLine({ from, to }: { from: string; to: string }): string {
	if (from === to) return dayMonth(from);
	return addDays(from, 1) === to ? `${dayMonth(from)} and ${dayMonth(to)}` : `${dayMonth(from)} to ${dayMonth(to)}`;
}

/** "Saturday 2 January". */
export const nightName = (date: string) =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { ...india, weekday: 'long', day: 'numeric', month: 'long' });

/** A plan's night in a word, for the big answer: "Tonight", "Tomorrow" or the day of the week. */
export function nightWord(date: string, tonight: string): string {
	if (date === tonight) return 'Tonight';
	if (date === addDays(tonight, 1)) return 'Tomorrow';
	return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { ...india, weekday: 'long' });
}

/** Under the big answer, before anyone has chosen where they start. */
export const OUT_OF_TOWN = 'City lights hide most stars. Tell Cosmos where you start, and it finds the darkest sky you can reach and the best night to go.';

/** Under the big answer, when it is a dark area: areas are always under a trip that needs a stay. */
export const darkestWithin = (longest: number, stayFrom: number, name: string) =>
	`The darkest sky within ${driveTime(Math.min(longest, stayFrom)).toLowerCase()}: ${name}.`;

/** When no night works for any dark area. */
export const NO_NIGHT = 'None of these nights works for the darkest skies within reach. Try other nights, or a longer trip.';

export const modeWords: Record<Mode, string> = { car: 'Car', 'two-wheeler': 'Two-wheeler' };
export const byMode: Record<Mode, string> = { car: 'by car', 'two-wheeler': 'by two-wheeler' };

/** "Up to 45 minutes", "Up to 1 hour 30 minutes", "Up to 6 hours, staying the night". */
export function longestWords(minutes: number, stayFrom: number): string {
	const limit = `Up to ${driveTime(minutes).toLowerCase()}`;
	return minutes > stayFrom ? `${limit}, staying the night` : limit;
}

/** The label on the map, along each line. */
export const zoneLabel = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60} h` : minutes > 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`);

/** "45 minutes, 1 hour 30 minutes and 3 hours", for the lines drawn by src/lib/map/plan.ts */
export function zoneLegend(minutes: number[]): string {
	const times = minutes.map((m) => driveTime(m).toLowerCase());
	return times.length > 1 ? `${times.slice(0, -1).join(', ')} and ${times.at(-1)}` : (times[0] ?? '');
}

export const goalWords: Record<'any' | 'milky-way' | 'moon-and-planets', string> = {
	any: 'Anything worth seeing',
	'milky-way': 'The Milky Way',
	'moon-and-planets': 'The Moon and planets'
};

/** "Geminids meteor shower, best on Sun, 13 December", "Total eclipse of the Moon, Sat, 31 December". */
export function eventGoal({ event, night }: PlannableEvent): string {
	return event.kind === 'meteor-shower' ? `${eventName(event)} meteor shower, best on ${dayMonth(night)}` : `${eventName(event)}, ${dayMonth(night)}`;
}

export const overnightWords: Record<Overnight, string> = {
	either: 'Either is fine',
	yes: 'Yes, staying the night',
	no: 'No, home the same night'
};

export const priorityWords: Record<Priority, string> = {
	mix: 'A good mix',
	darkest: 'The darkest sky',
	shorter: 'A shorter trip'
};

export const categoryAbout: Record<Category, string> = {
	'quick-escape': 'Up to 45 minutes away',
	'worth-the-drive': 'From 45 minutes to 3 hours away',
	'destination-experience': '3 hours or more away, with a confirmed overnight stay'
};

/** "Best from 9:40 pm to 1:15 am", rounded to 5 minutes as the trip plan is. */
export const bestFrom = ({ window }: Recommendation) => `Best from ${clock(rounded(window.from))} to ${clock(rounded(window.until))}`;

/** Why a group is empty. */
export function emptyGroup(category: Category, longest: number, quickUpTo: number, stayFrom: number): string {
	if (category === 'worth-the-drive' && longest <= quickUpTo) return 'Choose a longer trip to see places more than 45 minutes away.';
	if (category === 'destination-experience' && longest < stayFrom) return 'Choose a longer trip to see places 3 hours or more away.';
	return 'No checked place in this group suits your choices.';
}

/** A line about destinations without a forecast, or null when every one has one. */
export function missingWeather(missing: Forecasts['missing']): string | null {
	const reasons = Object.values(missing);
	if (!reasons.length) return null;
	const some = reasons.length === 1 ? 'one place has no forecast' : `${reasons.length} places have no forecast`;
	const unknown = 'Their weather counts as not known yet.';
	if (reasons.includes('offline')) return `You are offline, so ${some}. ${unknown}`;
	if (reasons.includes('limit-reached')) return `Cosmos has used up today's free weather requests, so ${some}. They start again at 5:30 am. ${unknown}`;
	return `The weather service did not answer, so ${some}. ${unknown}`;
}

export const spotOutside = (region: string) => `That is outside the map around ${region}, where Cosmos has travel times. Choose a spot inside it.`;
export const spotUnreadable = (region: string) =>
	`Cosmos could not read that as a position near ${region}. Type the latitude, then the longitude, in degrees, such as 17.385, 78.487.`;
export const spotMissing = 'Type a position first, such as 17.385, 78.487.';

export const START_KM_NOTE = 'Your exact location stays on this device. Cosmos only uses it to pick the nearest starting neighbourhood.';
