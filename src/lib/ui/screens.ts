// The four places in Cosmos, along the tab bar. Everything else lives inside one of them: a place's page and the
// events belong to where people find them. The drawings follow the look of Apple's symbols (a 24-point grid, round
// ends), drawn for Cosmos: Apple's own symbols may only be used in native apps.

export type Screen = {
	path: string;
	name: string;
	icon: string;
	/** Other addresses that belong to this screen. */
	also?: string[];
};

export const screens: Screen[] = [
	{
		path: '/',
		name: 'Home',
		icon: 'M15.5 4.5a8 8 0 1 0 4 12.6A6.5 6.5 0 0 1 15.5 4.5Z M18.5 3.5v3 M17 5h3',
		also: ['/events', '/event']
	},
	{
		path: '/explore',
		name: 'Explore',
		icon: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z M15.4 8.6l-2 4.8-4.8 2 2-4.8z',
		also: ['/place', '/discover']
	},
	{
		path: '/plans',
		name: 'Plans',
		icon: 'M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4 M12 12.4l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z'
	},
	{
		path: '/saved',
		name: 'Saved',
		icon: 'M7 4h10a1 1 0 0 1 1 1v15l-6-3.8L6 20V5a1 1 0 0 1 1-1Z'
	}
];

/** Which screen an address belongs to, or -1 for pages outside the four, such as the developer's own. */
export function screenAt(pathname: string): number {
	const path = pathname || '/';
	const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
	return screens.findIndex((screen) => (screen.path === '/' ? path === '/' || (screen.also ?? []).some(under) : [screen.path, ...(screen.also ?? [])].some(under)));
}
