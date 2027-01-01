import type { PlanStep } from '../keep/store.svelte.ts';
import type { NightReport } from '../spot/report.ts';
import { clock } from '../tonight/words.ts';

// A night out as a list of steps with times, from the same night report every place's page shows. Travel time is
// never invented: Cosmos has no live roads, so the plan says when to arrive and links to the person's maps app.

const MINUTE = 60_000;
/** Time to find a spot, set up and let eyes adjust before the best stretch starts. */
export const ARRIVE_BEFORE_MIN = 45;

const keep = new Set(['dark', 'moonrise', 'moonset', 'core-rise', 'core-set', 'planet-rise', 'event']);

export function stepsFor(report: NightReport, placeName: string): PlanStep[] {
	const steps: (PlanStep & { at: number })[] = [];
	const best = report.best;
	const start = best?.from ?? report.times.darkFrom ?? report.times.sunset;
	if (start) {
		const arrive = new Date(start.getTime() - ARRIVE_BEFORE_MIN * MINUTE);
		steps.push({
			at: arrive.getTime(),
			time: clock(arrive),
			title: `Arrive at ${placeName}`,
			text: 'Come while there is a little light to find a safe, open spot. Switch off torches and phone screens, or turn them red: eyes need about 20 minutes to adjust to the dark.'
		});
	}
	if (best) {
		steps.push({
			at: best.from.getTime(),
			time: clock(best.from),
			title: 'The best stretch begins',
			text: best.why.length ? `${best.why.join(' ')}` : 'The darkest, clearest hours of the night.'
		});
	}
	const from = start ? start.getTime() - ARRIVE_BEFORE_MIN * MINUTE : -Infinity;
	for (const moment of report.moments) {
		if (!keep.has(moment.kind)) continue;
		// Only what happens while the person is there.
		if (moment.time.getTime() < from || (best && moment.time > best.until)) continue;
		steps.push({ at: moment.time.getTime(), time: clock(moment.time), title: moment.title, text: moment.text });
	}
	if (best) {
		steps.push({
			at: best.until.getTime(),
			time: clock(best.until),
			title: 'Head home',
			text: 'The best of the sky is over. Drive carefully: roads are dark and you may be tired.'
		});
	}
	return steps
		.toSorted((a, b) => a.at - b.at)
		.filter((step, i, all) => i === 0 || !(all[i - 1]!.title === step.title && all[i - 1]!.time === step.time))
		.map(({ at: _at, ...step }) => step);
}

/** When to arrive, for the plan's summary line. */
export const arriveBy = (report: NightReport) => {
	const start = report.best?.from ?? report.times.darkFrom ?? report.times.sunset;
	return start ? new Date(start.getTime() - ARRIVE_BEFORE_MIN * MINUTE) : null;
};
