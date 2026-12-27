import type { Destination } from '../core/contracts.ts';

// Used by scripts/check-build.mjs after every build, and by the tests.

/** Words that must never reach the finished site: the id and name of every destination that is not published. */
export const hiddenWords = (destinations: Destination[]) =>
	destinations.filter(({ status }) => status !== 'published').flatMap(({ id, name }) => [id, name]);

/** Every place a hidden word appears. A file's path counts too, because pages are named after ids. */
export const leaksIn = (files: { path: string; text: string }[], words: string[]) =>
	files.flatMap(({ path, text }) => words.filter((word) => `${path}\n${text}`.includes(word)).map((word) => `${word} in ${path}`));
