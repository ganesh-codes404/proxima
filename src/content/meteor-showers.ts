import type { MeteorShower } from '#lib/core/contracts.ts';

// The yearly showers with an ideal-sky rate of 10 or more that can be seen at night.
//
// Peak position, radiant and rate: International Meteor Organization (IMO),
// 2027 Meteor Shower Calendar, edited by Jürgen Rendtel.
// Active range: worked out from the start and end dates in the same calendar.
//
// How fast a shower fades: Jenniskens 1994, Astronomy and Astrophysics 287, 990-1013, as listed by the
// Dutch Meteor Society. The copy found has no usable figure for the other five, so they are left without
// one and may be rated slightly too high when their peak falls in daytime.
//
// No dates are stored here. The sky engine calculates them for any year.
// Check these values against the new IMO calendar once a year.
const imo2027 = 'https://www.imo.net/meteor-shower-calendar-2027/';

export const meteorShowers: MeteorShower[] = [
	{
		id: 'quadrantids',
		name: 'Quadrantids',
		peakSolarLongitudeJ2000: 283.15,
		activeSolarLongitudeJ2000: [276.4, 291.7],
		radiant: { ra: 230, dec: 49 },
		hourlyRate: 80,
		fadesPerDegree: 1.8,
		sourceUrl: imo2027
	},
	{
		id: 'lyrids',
		name: 'Lyrids',
		peakSolarLongitudeJ2000: 32.32,
		activeSolarLongitudeJ2000: [23.9, 39.5],
		radiant: { ra: 271, dec: 34 },
		hourlyRate: 18,
		sourceUrl: imo2027
	},
	{
		// The calendar's peak time and peak position differ by about 6 hours for this shower.
		// Its peak is broad, so show the best night and never an exact hour.
		id: 'eta-aquariids',
		name: 'Eta Aquariids',
		peakSolarLongitudeJ2000: 45.5,
		activeSolarLongitudeJ2000: [28.8, 66.6],
		radiant: { ra: 338, dec: -1 },
		hourlyRate: 50,
		sourceUrl: imo2027
	},
	{
		id: 'southern-delta-aquariids',
		name: 'Southern Delta Aquariids',
		peakSolarLongitudeJ2000: 128,
		activeSolarLongitudeJ2000: [109.6, 149.8],
		radiant: { ra: 340, dec: -16 },
		hourlyRate: 25,
		sourceUrl: imo2027
	},
	{
		id: 'perseids',
		name: 'Perseids',
		peakSolarLongitudeJ2000: 140,
		activeSolarLongitudeJ2000: [114.3, 150.7],
		radiant: { ra: 48, dec: 58 },
		hourlyRate: 110,
		fadesPerDegree: 0.35,
		sourceUrl: imo2027
	},
	{
		id: 'orionids',
		name: 'Orionids',
		peakSolarLongitudeJ2000: 208,
		activeSolarLongitudeJ2000: [188.7, 224.5],
		radiant: { ra: 95, dec: 16 },
		hourlyRate: 20,
		sourceUrl: imo2027
	},
	{
		id: 'leonids',
		name: 'Leonids',
		peakSolarLongitudeJ2000: 235.27,
		activeSolarLongitudeJ2000: [223.5, 247.7],
		radiant: { ra: 152, dec: 22 },
		hourlyRate: 15,
		sourceUrl: imo2027
	},
	{
		id: 'geminids',
		name: 'Geminids',
		peakSolarLongitudeJ2000: 262.2,
		activeSolarLongitudeJ2000: [251.7, 268],
		radiant: { ra: 112, dec: 33 },
		hourlyRate: 150,
		fadesPerDegree: 0.59,
		sourceUrl: imo2027
	},
	{
		id: 'ursids',
		name: 'Ursids',
		peakSolarLongitudeJ2000: 270.7,
		activeSolarLongitudeJ2000: [264.9, 274.1],
		radiant: { ra: 217, dec: 76 },
		hourlyRate: 10,
		fadesPerDegree: 0.9,
		sourceUrl: imo2027
	}
];
