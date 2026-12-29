// The four screens. Each answers one question, and its drawing says which, for people who read pictures first.

export type Screen = { path: string; name: string; question: string; icon: string };

export const screens: Screen[] = [
	{ path: '/', name: 'Tonight', question: 'Is tonight worth it?', icon: 'M15.5 4.5a8 8 0 1 0 4 12.6A6.5 6.5 0 0 1 15.5 4.5Z M18.5 3.5v3 M17 5h3' },
	{ path: '/plan', name: 'Where to go', question: 'Where should I go?', icon: 'M5 19c3-1 3-5 6-6s5 1 7-3 M18 10a2.5 2.5 0 1 0 0-.01 M5 19a1.2 1.2 0 1 0 0-.01' },
	{ path: '/coming-up', name: 'Coming up', question: 'What is worth waiting for?', icon: 'M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4 M12 15.2a1.6 1.6 0 1 0 0-.01' },
	{ path: '/learn', name: 'Learn', question: 'What am I looking at?', icon: 'M12 7c-2-1.6-4.6-2-7.5-1.6v12.4c2.9-.4 5.5 0 7.5 1.6 2-1.6 4.6-2 7.5-1.6V5.4C16.6 5 14 5.4 12 7Z M12 7v12.4' }
];
