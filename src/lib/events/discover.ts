import type { Entry } from '../coming-up/calendar.ts';

// What a beginner wants to know about an event before going out for it: how hard it is to see, and where to watch
// it from. Both come from what the event is and how it is rated, never from a score of their own.

export type Ease = { word: 'Easy' | 'Some patience' | 'Hard' | 'Not from here'; line: string };

export function easeOf({ event, rating }: Pick<Entry, 'event' | 'rating'>): Ease {
	switch (event.kind) {
		case 'lunar-eclipse':
			if (!event.seen) return { word: 'Not from here', line: 'The Moon is below the horizon while it happens.' };
			if (event.type === 'penumbral') return { word: 'Hard', line: 'The Moon only dims a little. Most people would not notice.' };
			return { word: 'Easy', line: 'Watch with your eyes alone, from anywhere, even a city balcony.' };
		case 'solar-eclipse':
			if (!event.seen) return { word: 'Not from here', line: 'The Sun is below the horizon while it happens.' };
			return { word: 'Easy', line: 'Easy to see from anywhere, but only through certified eclipse glasses.' };
		case 'meteor-shower':
			if (rating === 'skip') {
				if (event.moonUp && event.moonLit >= 0.5) return { word: 'Hard', line: 'A bright Moon washes most of them out this time.' };
				if (event.mostPerHour < 20) return { word: 'Hard', line: 'Only a few meteors an hour, even from a dark place.' };
				return { word: 'Hard', line: 'Its best hours fall badly for this part of the world this time.' };
			}
			if (event.mostPerHour >= 40 && event.moonLit < 0.5) return { word: 'Easy', line: 'No telescope needed: lie back somewhere dark and give your eyes 20 minutes.' };
			return { word: 'Some patience', line: 'A dark place and an hour of looking up. No telescope needed.' };
	}
}

/** Where to watch it from, in a sentence, and whether a dark place is worth the drive. */
export function whereFor({ event }: Pick<Entry, 'event'>): { line: string; dark: boolean } {
	switch (event.kind) {
		case 'meteor-shower':
			return { line: 'Away from town lights: the darker the sky, the more meteors you will see. Face any open part of the sky.', dark: true };
		case 'lunar-eclipse':
			return { line: 'Anywhere with a clear view of the Moon. A city works; a dark place makes the red Moon look deeper.', dark: false };
		case 'solar-eclipse':
			return { line: 'Anywhere with a clear view of the Sun, wearing eclipse glasses.', dark: false };
	}
}

/** Which photograph shows this kind of event (src/content/sky-photos.json). */
export const photoKeyOf = ({ event }: Pick<Entry, 'event'>) =>
	event.kind === 'meteor-shower' ? 'meteors' : event.kind === 'lunar-eclipse' ? 'lunar-eclipse' : 'solar-eclipse';

export const eventHref = (id: string) => `/event#id=${encodeURIComponent(id)}`;
