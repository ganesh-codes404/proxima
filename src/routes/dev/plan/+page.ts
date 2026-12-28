import { error } from '@sveltejs/kit';
import { dev } from '$app/env';

// The Plan screen with invented places, for checking it before any real place is published. It opens only while
// developing. Outside development it answers "not found", and the build leaves it out (vite.config.ts).
export const load = () => {
	if (!dev) error(404, 'Not found');
};
