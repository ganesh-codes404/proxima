// The five screens. Each answers one question, and its drawing says which, for people who read pictures first. The
// drawings follow the look of Apple's symbols (a 24-point grid, round ends), drawn for Cosmos: Apple's own symbols
// may only be used in native apps.

export type Screen = {
	path: string;
	name: string;
	question: string;
	icon: string;
	/** Other addresses that belong to this screen, such as its articles. */
	also?: string[];
};

export const screens: Screen[] = [
	{ path: '/', name: 'Home', question: 'Is tonight worth it?', icon: 'M15.5 4.5a8 8 0 1 0 4 12.6A6.5 6.5 0 0 1 15.5 4.5Z M18.5 3.5v3 M17 5h3' },
	{
		path: '/explore',
		name: 'Explore',
		question: 'What am I looking at?',
		icon: 'M2.9 18.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M6.4 9.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M14.4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M17.9 4.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M5.37 16.26L7.13 11.74 M10.29 10.22L13.71 11.28 M17.01 9.83L18.49 6.67',
		also: ['/learn', '/closer']
	},
	{ path: '/discover', name: 'Discover', question: 'Where should I go?', icon: 'M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2Z M9 4.5v13 M15 6.5v13' },
	{
		path: '/planner',
		name: 'Planner',
		question: 'How will the night go?',
		icon: 'M4.4 5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M4.4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M4.4 19a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0 M6 7.4v2.2 M6 14.4v2.2 M10.5 5h9 M10.5 12h7 M10.5 19h8'
	},
	{
		path: '/events',
		name: 'Events',
		question: 'What is worth waiting for?',
		icon: 'M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4 M12 12.4l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z'
	}
];

/** Which screen an address belongs to, or -1 for pages outside the five, such as the developer's own. */
export function screenAt(pathname: string): number {
	const path = pathname || '/';
	const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
	return screens.findIndex((screen) => (screen.path === '/' ? path === '/' : [screen.path, ...(screen.also ?? [])].some(under)));
}
