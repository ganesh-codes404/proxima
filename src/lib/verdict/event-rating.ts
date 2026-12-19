import type { SkyEvent } from '../core/contracts.ts';

// How worthwhile an event is for someone in one Indian town. Like tonight's verdict, these are simple
// published rules with cut-offs chosen by judgement. See docs/verdict.md
export const EVENT_RULES = {
	// Most meteors an hour under a perfect sky, after allowing for height, moonlight and the time since the
	// peak. Real people under a good rural sky see perhaps half of this.
	busyShower: 30,
	quietShower: 10,
	brightMoon: 0.5, // a Moon this lit, and up, means a shower is never "worth it"
	deepSolarEclipse: 50, // percent of the Sun covered
	slightSolarEclipse: 10,
	oftenCloudy: 30, // percent of nights that are clear. Below this, one step down
	nearlyAlwaysCloudy: 10 // below this, skip
};

export type Rating = 'worth-it' | 'maybe' | 'skip';
export type RatedEvent = Exclude<SkyEvent, { kind: 'moon-phase' }>;

const oneDown = (rating: Rating): Rating => (rating === 'worth-it' ? 'maybe' : 'skip');

/** `clearPct` is how often the sky is clear here at that time of year. Null means unknown, and changes nothing. */
export function rateEvent(event: RatedEvent, clearPct: number | null): Rating {
	let rating = beforeCloud(event);
	if (clearPct !== null && clearPct < EVENT_RULES.oftenCloudy) rating = oneDown(rating);
	if (clearPct !== null && clearPct < EVENT_RULES.nearlyAlwaysCloudy) rating = 'skip';
	return rating;
}

function beforeCloud(event: RatedEvent): Rating {
	switch (event.kind) {
		case 'lunar-eclipse':
			// The faint outer shadow barely changes the Moon, so a penumbral eclipse is not worth planning for.
			return !event.seen || event.type === 'penumbral' ? 'skip' : 'worth-it';
		case 'solar-eclipse':
			if (!event.seen || event.coveredPct < EVENT_RULES.slightSolarEclipse) return 'skip';
			return event.coveredPct >= EVENT_RULES.deepSolarEclipse ? 'worth-it' : 'maybe';
		case 'meteor-shower': {
			const moonlit = event.moonUp && event.moonLit >= EVENT_RULES.brightMoon;
			if (event.mostPerHour >= EVENT_RULES.busyShower) return moonlit ? 'maybe' : 'worth-it';
			return event.mostPerHour >= EVENT_RULES.quietShower ? 'maybe' : 'skip';
		}
	}
}
