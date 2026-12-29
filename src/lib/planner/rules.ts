// Every number the planner uses to judge, in one place, like the verdict's RULES. Numbers marked "by judgement"
// are starting points: change them only together with their tests. See docs/PLANNING_ENGINE.md

export type Weights = { darkness: number; weather: number; travel: number; horizon: number };

export const PLAN_RULES = {
	darkness: {
		/** The natural sky, mcd per square metre: the 2015 atlas's own figure, 22.0 magnitudes per square arcsecond. */
		naturalSky: 0.174,
		naturalSkyMagnitude: 22.0,
		/**
		 * Crumey's field factor F. He calls 2 "a notional value" for ordinary viewing and gives 1.4 to 2.4 as the
		 * usual spread. Chosen once here, to be checked against what visitors report.
		 */
		fieldFactor: 2,
		/**
		 * How much the air dims light, in magnitudes for each thickness of air. Krisciunas and Schaefer's table uses
		 * 0.172, from Mauna Kea at 2,800 m. They give 0.30 as an example for a dark-sky site, which is closer to
		 * the low, often hazy country around Indian cities.
		 */
		extinction: 0.3,
		/**
		 * Haze (approved 29 December 2026, docs/reports/darkness-haze.md). Air dims starlight by k magnitudes overhead:
		 * 0.107 for the air itself (Rayleigh scattering at 550 nm, sea level) and 0.02 for ozone, plus 1.086 for each
		 * unit of aerosol optical depth, the standard relation. The night's own k also replaces `extinction` above
		 * in the moonlight model; `extinction` is kept only for when no haze is given.
		 */
		cleanAirExtinction: 0.127,
		hazeExtinction: 1.086,
		/** "A truly dark sky": a natural sky in clean air, haze 0.05. Ten in ten stars is that sky's share. */
		referenceHaze: 0.05,
		/** Outside the typical-haze map and the forecast: the haze the old k of 0.30 stood for. */
		assumedHaze: 0.16,
		/** Haze lies low. Above the ground around it, a hilltop has less over it: e^(−height / 1.5 km). Metres. */
		hazeHeight: 1500,
		/**
		 * Where people start, in town, nearby lights and eyes not yet used to the dark cost more stars: magnitudes at
		 * atlas levels 1 to 5. The middle shortfall of 27,218 clean-air Globe at Night places outside South Asia,
		 * after haze (0.03, 0.34, 0.99 and 1.38), rounded. Not used for the dark places people travel to.
		 */
		townPenalty: [0, 0.3, 1.0, 1.4, 1.4],
		/** The model's stated error, up to about 23%. The range carries it both ways. */
		moonlightError: 0.23,
		/** Within 7 degrees of full, the Moon can be up to 35% brighter than the model says. */
		oppositionWithin: 7,
		oppositionUpTo: 1.35,
		/** Below this, Krisciunas and Schaefer's scattering formula breaks down near the Moon itself. Degrees. */
		closestToMoon: 5,
		/** Crumey's approximations hold for skies no brighter than this, magnitudes per square arcsecond. */
		brightestModelled: 18.9,
		/** Moonlight that leaves half the stars or fewer gets "Moonlight may interfere". */
		moonInterferes: 0.5,
		/**
		 * The words, by judgement: the factor at the edges of the atlas authors' levels, for a sky with no Moon
		 * (src/lib/map/glow.ts). Levels 1 and 2 read "Excellent", 3 "Good", 4 "Some glow", and 5, beyond the
		 * brightest sky the model covers, "Bright sky". The proposal's 0.6, 0.3 and 0.1 called a sky with the
		 * Milky Way lost "Excellent".
		 */
		excellent: 0.817,
		good: 0.472,
		someGlow: 0.287
	},
	weather: {
		/** A mixed hour counts this much of a good one, by judgement. */
		mixedCounts: 0.5,
		/** Haze is forecast about five days ahead. A good hour without it counts as mixed at the low end, by judgement. */
		goodWithoutHaze: 0.5,
		/** Older forecasts show their age, as on Tonight. */
		staleAfterHours: 3
	},
	travel: {
		/** The travel factor falls in a straight line from 1 for no travel to this at the person's limit, by judgement. */
		atLimit: 0.4,
		/** Each unconfirmed road surface or parking lowers the low end by this much, by judgement. */
		unknownCosts: 0.1,
		/** Trips this long need a confirmed overnight stay (decision D8). Minutes. */
		stayFrom: 180,
		/**
		 * Decision D10. TomTom's 2025 Bengaluru figures: 36 min 9 s for 10 km on average, 45 min 27 s in the
		 * evening rush, so 9.3 minutes more for every 10 km inside the city. TomTom does not publish fixed rush
		 * hours, so weekdays 5 pm to 8 pm is by judgement. Always labelled an estimate.
		 */
		rush: { from: '17:00', until: '20:00', weekdaysOnly: true, extraMinutesPerKm: 0.93, source: 'https://www.tomtom.com/traffic-index/bengaluru-traffic' }
	},
	horizon: {
		/** A target counts as clear this many degrees above the land in its direction, by judgement. */
		targetClearance: 5,
		/** With no target, the share of the sky above this height that the land leaves open. Degrees. */
		openSkyAbove: 15
	},
	window: {
		/** The shortest viewing window worth a trip, by judgement. Minutes. */
		shortestMinutes: 60,
		/** Eyes take about 20 to 30 minutes to adjust to the dark. */
		settleMinutes: 30,
		/** The inputs are not more precise than this. Minutes. */
		roundTo: 5,
		/** Hours shorter than this at either end of the dark are left out, as on Tonight. Minutes. */
		shortestHour: 15
	},
	rank: {
		presets: {
			balanced: { darkness: 0.35, weather: 0.3, travel: 0.2, horizon: 0.15 },
			darkest: { darkness: 0.5, weather: 0.25, travel: 0.1, horizon: 0.15 },
			shorter: { darkness: 0.25, weather: 0.3, travel: 0.35, horizon: 0.1 },
			/** For the Moon and planets darkness matters little, by judgement. */
			moonAndPlanets: { darkness: 0.1, weather: 0.4, travel: 0.3, horizon: 0.2 }
		} satisfies Record<string, Weights>,
		/** An event goal gives the event this weight and shrinks the others in proportion. */
		eventWeight: 0.25,
		/** Each group shows at most this many places. */
		perCategory: 3,
		/** Decision D8: quick escape up to 45 minutes, worth the drive to 3 hours, then destination experience. */
		quickUpTo: 45
	},
	request: {
		/** The most nights one plan looks at, by judgement, to keep it quick on a phone. */
		longestNights: 31
	},
	/** What an event rating is worth as a factor, by judgement. */
	eventValue: { 'worth-it': 1, maybe: 0.5, skip: 0 }
} as const;
