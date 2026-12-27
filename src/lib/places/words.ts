import type { Confirmed, Destination, Fact, NightAccess, SkyGlow } from '../core/contracts.ts';

// Everything Cosmos says about a place, so that nothing unknown is ever left out or softened.

export const NOT_CONFIRMED = 'Not confirmed';

export function driveTime(minutes: number): string {
	const rounded = Math.round(minutes / 5) * 5;
	const [hours, rest] = [Math.floor(rounded / 60), rounded % 60];
	const parts = [hours && `${hours} hour${hours > 1 ? 's' : ''}`, rest && `${rest} minutes`].filter(Boolean);
	return parts.join(' ') || 'A few minutes';
}
/** Empty roads are the best case, so the time is always "at least". */
export const driveLine = ({ drive }: Destination, city: string) =>
	drive ? `At least ${driveTime(drive.value.minutes)} from the middle of ${city}` : 'Drive time not known';

const access: Record<NightAccess | 'closed', [short: string, long: string]> = {
	open: ['Open at night', 'You can arrive and leave at night.'],
	'stay-required': ['Stay the night', 'Yes, as an overnight guest. Do not turn up without a booking.'],
	'booking-required': ['Book first', 'Yes, if you have booked. Do not turn up without a booking.'],
	closed: ['Closed at night', 'Closed at night.']
};
export const accessShort = ({ value }: Fact<NightAccess | 'closed'>) => (value ? access[value][0] : 'Night access not confirmed');
export const accessLong = ({ value }: Fact<NightAccess | 'closed'>) => (value ? access[value][1] : NOT_CONFIRMED);

export const skyViewShort = ({ value }: Fact<boolean>) => (value ? 'Open area for looking up' : 'Ask if guests can watch the sky, as this is not confirmed');

export const glowShort: Record<SkyGlow['band'], string> = {
	1: 'Very dark sky',
	2: 'Dark sky',
	3: 'Some town glow',
	4: 'Strong town glow',
	5: 'City-bright sky'
};
export const glowLong: Record<SkyGlow['band'], string> = {
	1: 'Almost no light from towns. On a clear night with no Moon, the Milky Way should be plain to see.',
	2: 'Little light from towns. On a clear night with no Moon, the Milky Way should be easy to see.',
	3: 'Some light from towns. On a clear night with no Moon, you may see the Milky Way overhead, but not near the horizon.',
	4: 'A lot of light from the city. The Milky Way is lost in it. The Moon, planets and bright stars still show.',
	5: 'As bright as a city. Only the Moon, planets and brightest stars show.'
};

export const yesNo = ({ value }: Fact<boolean>, yes = 'Yes', no = 'No') => (value === null ? NOT_CONFIRMED : value ? yes : no);
const roads = { paved: 'Paved all the way', rough: 'Rough in parts', 'walk-required': 'You walk the last part' };
export const roadWord = ({ value }: Destination['road']) => (value ? roads[value] : NOT_CONFIRMED);
const signals = { good: 'Good', patchy: 'Comes and goes', none: 'None. Download your route first' };
export const signalWord = ({ value }: Destination['phoneSignal']) => (value ? signals[value] : NOT_CONFIRMED);

export const shortDate = (date: string) =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

const methods: Record<Confirmed<unknown>['method'], string> = {
	visited: 'Visited',
	phoned: 'Confirmed by phone',
	'official-source': 'Read on an official page'
};
/** "Read on an official page, 19 December 2026". Empty for an unknown fact. */
export const howChecked = (fact: Fact<unknown>) => ('method' in fact ? `${methods[fact.method]}, ${shortDate(fact.checkedOn)}` : '');
export const wasVisited = (destination: Destination) =>
	Object.values(destination).some((fact) => typeof fact === 'object' && fact !== null && 'method' in fact && fact.method === 'visited');
/** The official pages behind a destination, each once. */
export const sourcesOf = (destination: Destination) => [
	...new Set(Object.values(destination).flatMap((fact) => (typeof fact === 'object' && fact !== null && 'sourceUrl' in fact && fact.sourceUrl ? [fact.sourceUrl] : [])))
];
