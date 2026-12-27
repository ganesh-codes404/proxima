import type { ClearNights } from '../coming-up/clear-nights.ts';
import type { Destination, GeoPoint, HourWeather, MeteorShower, Mode, Region } from '../core/contracts.ts';
import type { DarknessAt } from '../map/darkness.ts';
import type { HorizonAt } from '../regions/horizon.ts';
import type { Weights } from './rules.ts';

export type { Weights };
export type Goal = 'any' | 'milky-way' | 'meteors' | 'moon-and-planets' | { eventId: string };
export type Category = 'quick-escape' | 'worth-the-drive' | 'destination-experience';

export type PlanRequest = {
	regionId: string;
	/** A starting neighbourhood. */
	originId: string;
	mode: Mode;
	/** Evening dates, YYYY-MM-DD. */
	timeline: { from: string; to: string };
	/** From the chosen time bands, on clear roads. */
	maxMinutes: number;
	goal: Goal;
	overnight: 'yes' | 'no' | 'either';
	/** A preset, or adjusted by the person. Missing weights come from the goal's preset. */
	weights?: Partial<Weights>;
	now: Date;
};

/** A road on the route that the map marks as closed at certain hours. India time, 24-hour clock. */
export type RouteClosure = { road: string; from: string; until: string };

/** The trip from one starting neighbourhood to one destination, from the pipeline's travel files. */
export type Trip = {
	/** On clear roads, never a traffic prediction. */
	minutes: number;
	km: number;
	/** The part inside the built-up city, where the rush-hour allowance applies (decision D10). */
	cityKm: number;
	/** What the map data says about the last stretch, in plain words: unpaved, a ford, a track. */
	warnings: string[];
	closures: RouteClosure[];
};

export type Forecast = { fetchedAt: Date; hours: HourWeather[] };

/**
 * Everything the planner reads. Loading it is a separate step: the planner itself never touches the network,
 * so the same request and the same world always give the same plan.
 */
export type PlanWorld = {
	region: Region;
	/** Every destination of the region. The planner applies the publishing rules itself, and never names the unpublished. */
	destinations: Destination[];
	/** trips[originId][destinationId][mode]. A missing trip means no route was found. */
	trips: Record<string, Record<string, Partial<Record<Mode, Trip>>>>;
	/** The atlas at each destination. A missing entry makes darkness unknown. */
	darkness: Record<string, DarknessAt>;
	/** The land around each destination. A missing entry makes the horizon unknown. */
	horizons: Record<string, HorizonAt>;
	/** The latest forecast for each destination. A missing one, or missing hours, make the weather unknown. */
	forecasts: Record<string, Forecast>;
	clearNights: ClearNights | null;
	showers: MeteorShower[];
};

export type FactorName = 'darkness' | 'weather' | 'travel' | 'horizon' | 'event';
export type Factor = {
	name: FactorName;
	/** 0 to 1. Equal when known. */
	range: [low: number, high: number];
	known: 'measured' | 'modelled' | 'forecast' | 'typical' | 'unknown';
	source: string;
	/** Plain words. */
	sentence: string;
	/** For "Details": the numbers and terms behind the sentence. The only place technical words appear. */
	details: string[];
};

export type Step = {
	kind: 'leave' | 'arrive' | 'look' | 'head-back' | 'stay' | 'home' | 'before-you-go';
	/** Rounded to 5 minutes. */
	time: Date | null;
	text: string;
	items: string[];
	/** Opens the person's own maps app, with live traffic, to this point. */
	liveTraffic?: GeoPoint;
};

export type Recommendation = {
	destinationId: string;
	name: string;
	category: Category;
	/** The evening's date. */
	night: string;
	/** Best viewing hours. */
	window: { from: Date; until: Date };
	/** 0 to 1, from the worst case to the best. Ranking uses the low end. */
	score: { low: number; high: number };
	factors: Factor[];
	reasons: string[];
	limitations: string[];
	itinerary: Step[];
};

/** Shown under "Why not…?". */
export type Exclusion = { destinationId: string; name: string; night?: string; reason: string };

export type Plan =
	| {
			ok: true;
			recommendations: Recommendation[];
			whyNot: Exclusion[];
			/** About the plan as a whole, such as the weights used. Technical words may appear here. */
			details: string[];
	  }
	| { ok: false; problems: string[] };
