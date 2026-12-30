import { eventName } from '../coming-up/words.ts';
import type { Destination, Mode } from '../core/contracts.ts';
import { accessLong, driveTime, howChecked, NOT_CONFIRMED } from '../places/words.ts';
import { clock } from '../tonight/words.ts';
import type { Reason } from '../verdict/verdict.ts';
import type { DarknessLevel } from './darkness.ts';
import { indianMonth } from './haze.ts';
import type { Category, FactorName, SiteKind } from './types.ts';

// Everything the planner says, in one place. Plain words only: limiting magnitudes, magnitudes per square
// arcsecond, aerosol optical depth and the like appear only in a factor's "Details" (docs/PLANNING_ENGINE.md, 13).

/** Words that belong only under "Details". Tested against everything else the planner says. */
export const TECHNICAL = [
	'magnitude',
	'arcsec',
	'mcd',
	'cd/m',
	'nanolambert',
	'aerosol',
	'optical depth',
	'extinction',
	'airmass',
	'air mass',
	'scotopic',
	'field factor',
	'radiant',
	'krisciunas',
	'crumey',
	'zenith',
	'azimuth',
	'altitude'
];

/** "about 85%". Shares are rounded to 5%, because the inputs are not more precise. */
const percent = (share: number) => `${Math.round((share * 100) / 5) * 5}%`;
const share = ([low, high]: [number, number]) =>
	percent(low) === percent(high) ? `about ${percent(low)}` : `between ${percent(low)} and ${percent(high)}`;
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const by: Record<Mode, string> = { car: 'by car', 'two-wheeler': 'by two-wheeler' };
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthOf = (date: string) => months[Number(date.slice(5, 7)) - 1]!;
/** The month of a moment in India, as a word. */
export const monthName = (moment: Date) => months[indianMonth(moment) - 1]!;

export const darknessWord: Record<DarknessLevel, string> = {
	excellent: 'Excellent darkness',
	good: 'Good darkness',
	'some-glow': 'Some glow from towns',
	bright: 'Bright sky'
};

export const phrases = {
	goodVisibility: 'Good visibility',
	moonlight: 'Moonlight may interfere',
	clouds: 'Clouds could affect viewing',
	easyToReach: 'Easy to reach',
	longerButDarker: 'Longer journey, but darker skies',
	weatherUnknown: 'Weather not known yet',
	parkingUnknown: 'Parking not confirmed',
	roadUnknown: 'Road surface not confirmed',
	brighter: 'Towns nearby have grown fast since 2014: counted, but the sky may be brighter still',
	lateStart: 'The best hours start after 1 am',
	lateHome: 'You would be driving home after 1 am',
	stayInstead: 'An overnight stay here is confirmed: think about staying the night',
	noStayHere: 'No overnight stay is confirmed here, so this plan is a return trip',
	hazeUnknown: 'Haze is not forecast this far ahead',
	weatherPartlyUnknown: 'Weather not known yet for part of the night',
	hoursUnknown: 'Opening hours not confirmed',
	monthsUnknown: 'Months it closes are not confirmed',
	balance: 'The best balance of darkness, weather and travel among the places within your limit',
	areaUnchecked: 'Nobody has checked a place to stop here',
	spotUnchecked: 'Cosmos has not checked this spot',
	spotRoute: 'The route is not worked out for your own spot: look for roads closed at night before you go',
	yourSpot: 'The spot you chose'
};

/** Every factor that is not known says so among the limitations, in these words. */
export const unknownFactor: Record<FactorName, string> = {
	darkness: 'Darkness not known: our map of town light has no value here',
	weather: phrases.weatherUnknown,
	travel: 'Travel time not known',
	horizon: 'Hills could block part of the view: not worked out here yet',
	event: 'How much of the event shows here is not known'
};

/** An unknown horizon, in the words that fit what is planned for. */
export const horizonUnknownFor: Record<SiteKind, string> = {
	checked: unknownFactor.horizon,
	area: 'Hills could block part of the view: it depends where you stop',
	spot: 'Hills could block part of the view: not worked out for your own spot'
};

const lowerFirst = (text: string) => text[0]!.toLowerCase() + text.slice(1);

export const sentences = {
	darkness: (level: DarknessLevel, stars: [number, number]) =>
		`${darknessWord[level]}. On a moonless night it shows ${share(stars)} of the stars a truly dark sky shows.`,
	darknessTonight: (stars: [number, number], moon: boolean, haze: 'forecast' | 'typical' | 'assumed', night: Date) => {
		const air = haze === 'forecast' ? 'the haze forecast' : haze === 'typical' ? `the haze usual in ${monthName(night)}` : 'some haze';
		return `On this night, with ${moon ? `the Moon and ${air}` : air}, ${share(stars)} of them, on average.`;
	},
	darknessUnknown: unknownFactor.darkness + '.',
	weather: (clear: [number, number]) => `Forecast: clear for ${share(clear)} of the dark hours.`,
	weatherTypical: (pct: number | null, date: string) =>
		pct === null
			? `${phrases.weatherUnknown}.`
			: `${phrases.weatherUnknown}. Usually about ${Math.round(pct)}% of nights here are clear in ${monthOf(date)} (typical, not a forecast).`,
	forecastAge: (ago: string) => `Forecast updated ${ago}`,
	closureLimits: (road: string, from: Date, until: Date) => `The route uses ${road}, closed from ${clock(from)} to ${clock(until)}: plan around it`,
	travel: (minutes: number, mode: Mode) => `About ${driveTime(minutes).toLowerCase()} on clear roads ${by[mode]}.`,
	travelBetween: (fewest: number, most: number, mode: Mode) =>
		fewest === 0
			? `Up to ${driveTime(most).toLowerCase()} on clear roads ${by[mode]}, read from the travel map.`
			: `Between ${driveTime(fewest).toLowerCase()} and ${driveTime(most).toLowerCase()} on clear roads ${by[mode]}, read from the travel map.`,
	rushUnknown: 'Leaving in the evening rush: allow extra time for traffic in the city, not worked out for your own spot.',
	overYourLimit: (most: number, limit: number) => `Up to ${driveTime(most).toLowerCase()} away, more than your limit of ${driveTime(limit).toLowerCase()}`,
	darkestWithin: (within: number[]) => `The darkest area within ${driveTime(Math.min(...within)).toLowerCase()}`,
	rush: (minutes: number) => `Includes about ${driveTime(minutes).toLowerCase()} for evening traffic in the city, an estimate.`,
	openSky: (hidden: number) =>
		hidden < 0.025 ? 'Hills hide almost none of the sky.' : `Hills hide ${share([hidden, hidden])} of the sky above low angles.`,
	targetClear: (target: string, part: number) => `${capital(target)} is clear of the hills for ${share([part, part])} of the dark hours.`,
	horizonUnknown: unknownFactor.horizon + '.',
	visitorsNoted: (note: string) => `A visitor noted: ${note}`,
	meteors: (rate: [number, number], rating: string) =>
		`At best ${rate[0] === rate[1] ? `about ${rate[0]}` : `${rate[0]} to ${rate[1]}`} meteors an hour here, allowing for the darkness and hills: ${rating.toLowerCase()}. Real numbers are usually lower.`,
	eclipseSeen: (rating: string) => `The eclipse can be seen from here, clear of the hills: ${rating.toLowerCase()}.`,
	eclipseHidden: 'The Moon is behind the hills for the whole eclipse.',
	eventGood: (name: string) => `A good night for ${name}`
};

export const targetName = {
	milkyWay: "the Milky Way's centre",
	shower: 'the point the meteors come from',
	moon: 'the Moon'
};

export const whyNot = {
	checkExpired: 'Its details are due to be checked again',
	reportOpen: 'A problem has been reported and is being looked into',
	afterDark: 'A confirmed source advises against being there after dark',
	notCurrent: 'Its details need checking again before Cosmos can suggest it',
	noRoute: (origin: string) => `No route found from ${origin}`,
	overLimit: (minutes: number, limit: number) => `About ${driveTime(minutes).toLowerCase()} away, more than your limit of ${driveTime(limit).toLowerCase()}`,
	stayUnconfirmed: '3 hours or more away, and no overnight stay is confirmed',
	spotNeedsStay: 'It may be 3 hours away, and a trip that long needs a stay. If you are staying the night there, choose “Yes, staying the night” under More choices',
	needsStay: 'You asked for no overnight stays, and this place needs one',
	closedMonth: (date: string) => `Closed in ${monthOf(date)}`,
	noDark: 'No properly dark hours that night',
	hoursLeaveNone: 'Its opening hours leave no dark hours',
	over: 'That night is already over',
	closure: (road: string, from: Date, until: Date) =>
		`The route uses ${road}, closed from ${clock(from)} to ${clock(until)}, which leaves no time to get there and back in the dark`,
	targetHidden: (target: string) => `${capital(target)} stays behind the hills or below the horizon in the dark hours`,
	allPoor: (cause: Reason | undefined) =>
		({ cloudy: 'Cloudy all night', rain: 'Rain likely all night', hazy: 'Too hazy all night' } as Partial<Record<Reason, string>>)[cause ?? 'cloudy'] ?? 'Poor weather all night',
	shortWindow: 'No clear stretch of an hour or more',
	rankedLower: 'Other places in this group did better for these dates'
};

export const ratingWords = { 'worth-it': 'Worth planning for', maybe: 'Maybe', skip: 'Probably not worth it' } as const;

export const categoryName: Record<Category, string> = {
	'quick-escape': 'Quick escape',
	'worth-the-drive': 'Worth the drive',
	'destination-experience': 'Destination experience'
};

export const steps = {
	leave: (origin: string, time: Date) => `Leave ${origin} by ${clock(time)}`,
	arrive: (name: string, time: Date) => `Arrive at ${name} around ${clock(time)}, and give your eyes about 30 minutes to get used to the dark`,
	arriveArea: (name: string, time: Date) =>
		`Reach the area ${lowerFirst(name)} around ${clock(time)}. Stop only where you are allowed to be at night, then give your eyes about 30 minutes to get used to the dark`,
	arriveSpot: (time: Date) => `Arrive at your spot around ${clock(time)}, and give your eyes about 30 minutes to get used to the dark`,
	areaStop:
		'Nobody has checked this area. Stop only where you are allowed to be at night: a stay you have booked, or land whose owner has agreed. Never stop on a forest road or at a closed gate.',
	askFirst: 'If you plan to stop at a place there, call ahead and ask whether visitors can be there after 9 pm, and whether someone is there all night',
	spotAllowed: 'Cosmos has not checked your spot. Make sure you are allowed to be there at night, and that the road to it is safe after dark.',
	onTheWay: (warning: string) => `On the way: ${warning}`,
	look: (from: Date, until: Date) => `Look up from ${clock(from)} to ${clock(until)}`,
	milkyWay: (from: Date, until: Date) => `The Milky Way's bright centre is clear of the hills from ${clock(from)} to ${clock(until)}`,
	event: (name: string) => `${capital(name)}: the reason for this trip`,
	headBack: (time: Date) => `Head back by ${clock(time)}`,
	stay: 'Stay the night. An overnight stay here is confirmed.',
	home: (time: Date) => `Home around ${clock(time)}`,
	beforeYouGo: 'Before you go',
	liveTraffic: 'Check live traffic before you leave'
};

export const carry = [
	'Water and something to eat',
	'A warm layer for the small hours',
	'A torch with a red light, or your phone at its dimmest, so your eyes stay used to the dark',
	'A mat or folding chair, to look up in comfort',
	'A charged phone, with your route saved for use without signal'
];

/** The facts a person should ask about when they are not confirmed, in the order a caller would ask. */
const askAbout: [keyof Destination, string][] = [
	['hours', 'Opening hours'],
	['closedMonths', 'Months it closes'],
	['openSky', 'An open area to watch the sky'],
	['road', 'The road'],
	['parking', 'Parking'],
	['toilets', 'Toilets'],
	['water', 'Drinking water'],
	['food', 'Food'],
	['phoneSignal', 'Phone signal'],
	['safetyNotes', 'Wildlife, water or security concerns'],
	['horizonNotes', 'Trees or lights blocking the view']
];

export function notConfirmed(destination: Destination): string[] {
	return askAbout
		.filter(([key]) => (destination[key] as { value: unknown }).value === null)
		.map(([, label]) => `${label}: ${NOT_CONFIRMED}. Call ahead to ask.`);
}

const parkingWords = { 'on-site': 'on site', roadside: 'by the road', none: 'none, plan for this' };

/** What has been confirmed about the place, each with how and when. */
export function confirmedNotes(destination: Destination): string[] {
	const notes: string[] = [];
	const { nightAccess, hours, parking, safetyNotes, horizonNotes } = destination;
	if (nightAccess.value !== null) notes.push(`At night: ${accessLong(nightAccess)} (${howChecked(nightAccess)})`);
	if (hours.value !== null) notes.push(`Open to visitors from ${hours.value.from} to ${hours.value.until} (${howChecked(hours)})`);
	if (parking.value !== null) notes.push(`Parking: ${parkingWords[parking.value]} (${howChecked(parking)})`);
	for (const note of safetyNotes.value ?? []) notes.push(`${note} (${howChecked(safetyNotes)})`);
	if (horizonNotes.value !== null) notes.push(`The view: ${horizonNotes.value} (${howChecked(horizonNotes)})`);
	return notes;
}

export const eclipseName = eventName;
