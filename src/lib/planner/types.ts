import type { ClearNights } from '../coming-up/clear-nights.ts';
import type { Destination, GeoPoint, HourWeather, MeteorShower, Mode, PublishedDestination, Region } from '../core/contracts.ts';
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
	/** On clear roads, never a traffic prediction. For a spot the person chose, the most it takes. */
	minutes: number;
	/** Only for a spot the person chose, read from the reachable areas: the trip takes more than this. */
	fewestMinutes?: number;
	/** Null for a spot the person chose, whose route is not worked out. */
	km: number | null;
	/** The part inside the built-up city, where the rush-hour allowance applies (decision D10). Null as km is. */
	cityKm: number | null;
	/** What the map data says about the last stretch, in plain words: unpaved, a ford, a track. */
	warnings: string[];
	closures: RouteClosure[];
};

export type Forecast = { fetchedAt: Date; hours: HourWeather[] };

/**
 * What a plan is for: a checked destination; the darkest area a trip reaches, where nobody has checked a place to
 * stop; or a spot the person chose, which Cosmos knows nothing about (docs/PLANNING_ENGINE.md, section 15).
 */
export type SiteKind = 'checked' | 'area' | 'spot';

/** An area or a spot, for planOpen. Only checked destinations ever go through plan. */
export type OpenSite = {
	kind: 'area' | 'spot';
	/** The key of its trip, darkness and forecast in the world. Never a destination's id. */
	id: string;
	name: string;
	/** Where the sky and the weather are judged: the middle of an area, or the spot. */
	at: GeoPoint;
	/** Where the trip ends, for live traffic: the road nearest the middle of an area, or the spot. */
	road: GeoPoint;
	/** For an area: the longest trips, in minutes, that it is the darkest for. Empty for a spot. */
	within: number[];
	/** Restricted land the map marks nearby, in plain words. */
	cautions: string[];
};

export type Site = { kind: SiteKind; id: string; name: string; at: GeoPoint } & (
	| { kind: 'checked'; destination: PublishedDestination; open: null }
	| { kind: 'area' | 'spot'; destination: null; open: OpenSite }
);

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
	/** The 2025 sky glow at each destination. A missing entry makes darkness unknown. */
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
	/** The destination's id, or for planOpen the area's or the spot's. */
	destinationId: string;
	kind: SiteKind;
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

/** Shown under "Why not…?". `destinationId` is an area's or spot's id for planOpen. */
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
