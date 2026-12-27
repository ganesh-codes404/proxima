import type { GeoPoint, MeteorShower, SkyEvent } from '../core/contracts.ts';
import { nightOf, nightSpan } from '../core/night.ts';
import { createSkyEngine } from '../sky/events.ts';

// Events a trip can be planned around (docs/PLANNING_ENGINE.md, section 8): meteor showers and eclipses of the
// Moon. Eclipses of the Sun happen in daylight and need eye protection, so they stay on Coming Up.

export type NightEvent = Extract<SkyEvent, { kind: 'meteor-shower' | 'lunar-eclipse' }>;
export type PlannableEvent = { id: string; night: string; event: NightEvent };

/** A stable id: "meteor-shower:geminids:2026-12-13", "lunar-eclipse:2028-12-31". */
export const eventId = (event: NightEvent) =>
	event.kind === 'meteor-shower' ? `meteor-shower:${event.showerId}:${event.bestNight}` : `lunar-eclipse:${nightOf(event.peak)}`;

/** The night events whose best night falls within these evening dates, seen from one point. */
export function plannableEvents(from: string, to: string, at: GeoPoint, showers: MeteorShower[]): PlannableEvent[] {
	const engine = createSkyEngine({ meteorShowers: () => showers });
	// A shower's best night can be the evening before its peak, so look a day either side.
	const start = new Date(nightSpan(from).start.getTime() - 86_400_000);
	const end = new Date(nightSpan(to).end.getTime() + 86_400_000);
	return engine
		.events(start, end, at)
		.filter((event): event is NightEvent => event.kind === 'meteor-shower' || event.kind === 'lunar-eclipse')
		.map((event) => ({ id: eventId(event), night: event.kind === 'meteor-shower' ? event.bestNight : nightOf(event.peak), event }))
		.filter(({ night }) => night >= from && night <= to);
}
