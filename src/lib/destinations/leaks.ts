import type { Destination } from '../core/contracts.ts';

// Used by scripts/check-build.mjs after every build, and by the tests.

/** Words that must never reach the finished site: the id and name of every destination that is not published. */
export const hiddenWords = (destinations: Destination[]) =>
	destinations.filter(({ status }) => status !== 'published').flatMap(({ id, name }) => [id, name]);

/** A lead, as the pipeline writes it in research/generated/<region>/leads.json. The app itself never reads that file. */
export interface Lead {
	id: string;
	name: string;
}

/**
 * Words that must never reach the app: the id and name of every lead that is not yet in the destination list.
 * Once a lead is added there, as a draft, its status decides instead.
 */
export const leadWords = (leads: Lead[], destinations: Destination[]) => {
	const listed = new Set(destinations.map(({ id }) => id));
	return leads.filter(({ id }) => !listed.has(id)).flatMap(({ id, name }) => [id, name]);
};

/** Every place a hidden word appears. A file's path counts too, because pages are named after ids. */
export const leaksIn = (files: { path: string; text: string }[], words: string[]) =>
	files.flatMap(({ path, text }) => words.filter((word) => `${path}\n${text}`.includes(word)).map((word) => `${word} in ${path}`));
