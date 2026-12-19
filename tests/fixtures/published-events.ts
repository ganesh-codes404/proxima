// Event times published by others, used to check our own calculations. All times are UTC.

/** US Naval Observatory, https://aa.usno.navy.mil/data/MoonPhases */
export const moonPhases2027: [phase: string, time: string][] = [
	['new', '2027-01-07T20:24Z'],
	['first-quarter', '2027-01-15T20:34Z'],
	['full', '2027-01-22T12:17Z'],
	['last-quarter', '2027-01-29T10:55Z'],
	['new', '2027-02-06T15:56Z'],
	['first-quarter', '2027-02-14T07:58Z'],
	['full', '2027-02-20T23:23Z'],
	['last-quarter', '2027-02-28T05:16Z'],
	['new', '2027-03-08T09:29Z'],
	['first-quarter', '2027-03-15T16:25Z'],
	['full', '2027-03-22T10:44Z'],
	['last-quarter', '2027-03-30T00:54Z'],
	['new', '2027-04-06T23:51Z'],
	['first-quarter', '2027-04-13T22:56Z'],
	['full', '2027-04-20T22:27Z'],
	['last-quarter', '2027-04-28T20:18Z'],
	['new', '2027-05-06T10:58Z'],
	['first-quarter', '2027-05-13T04:44Z'],
	['full', '2027-05-20T10:59Z'],
	['last-quarter', '2027-05-28T13:58Z'],
	['new', '2027-06-04T19:40Z'],
	['first-quarter', '2027-06-11T10:56Z'],
	['full', '2027-06-19T00:44Z'],
	['last-quarter', '2027-06-27T04:54Z'],
	['new', '2027-07-04T03:02Z'],
	['first-quarter', '2027-07-10T18:39Z'],
	['full', '2027-07-18T15:45Z'],
	['last-quarter', '2027-07-26T16:55Z'],
	['new', '2027-08-02T10:05Z'],
	['first-quarter', '2027-08-09T04:54Z'],
	['full', '2027-08-17T07:29Z'],
	['last-quarter', '2027-08-25T02:27Z'],
	['new', '2027-08-31T17:41Z'],
	['first-quarter', '2027-09-07T18:31Z'],
	['full', '2027-09-15T23:03Z'],
	['last-quarter', '2027-09-23T10:20Z'],
	['new', '2027-09-30T02:36Z'],
	['first-quarter', '2027-10-07T11:47Z'],
	['full', '2027-10-15T13:47Z'],
	['last-quarter', '2027-10-22T17:29Z'],
	['new', '2027-10-29T13:36Z'],
	['first-quarter', '2027-11-06T08:00Z'],
	['full', '2027-11-14T03:26Z'],
	['last-quarter', '2027-11-21T00:48Z'],
	['new', '2027-11-28T03:24Z'],
	['first-quarter', '2027-12-06T05:22Z'],
	['full', '2027-12-13T16:09Z'],
	['last-quarter', '2027-12-20T09:11Z'],
	['new', '2027-12-27T20:12Z']
];

/** NASA, https://eclipse.gsfc.nasa.gov/LEdecade/LEdecade2021.html */
export const lunarEclipses: [type: string, peak: string][] = [
	['penumbral', '2027-02-20T23:14:06Z'],
	['penumbral', '2027-07-18T16:04:09Z'],
	['penumbral', '2027-08-17T07:14:59Z'],
	['partial', '2028-01-12T04:14:13Z'],
	['partial', '2028-07-06T18:20:57Z'],
	['total', '2028-12-31T16:53:15Z']
];

/**
 * IMO 2027 Meteor Shower Calendar, https://www.imo.net/meteor-shower-calendar-2027/
 * Solar longitude of the peak (year-2000 reference) and the published time.
 */
export const meteorPeaks2027: [shower: string, solarLongitude: number, peak: string][] = [
	['Quadrantids', 283.15, '2027-01-04T03:25Z'],
	['Lyrids', 32.32, '2027-04-23T01:40Z'],
	['Perseids', 140.0, '2027-08-13T08:00Z'],
	['Aurigids', 158.6, '2027-09-01T15:30Z'],
	['September Epsilon Perseids', 166.7, '2027-09-10T00:00Z'],
	['October Camelopardalids', 192.58, '2027-10-06T11:00Z'],
	['Draconids', 195.4, '2027-10-09T07:00Z'],
	['Leonids', 235.27, '2027-11-18T06:00Z'],
	['Geminids', 262.2, '2027-12-14T20:00Z'],
	['Ursids', 270.7, '2027-12-23T04:00Z']
];
