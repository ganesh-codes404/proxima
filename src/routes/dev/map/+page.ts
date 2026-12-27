import { error } from '@sveltejs/kit';
import { dev } from '$app/env';

// The developer's map: region data that is not in the finished app yet, such as the darkness overlay.
// It opens only while developing. Outside development it answers "not found", and the build leaves it out (vite.config.ts).
export const load = () => {
	if (!dev) error(404, 'Not found');
};
