import { error } from '@sveltejs/kit';
import { worlds } from '#lib/closer/worlds.ts';
import type { EntryGenerator, PageLoad } from './$types.js';

export const entries: EntryGenerator = () => [...worlds.map(({ id }) => ({ id })), { id: 'orion-nebula' }];

export const load: PageLoad = ({ params }) => {
	const { id } = params;
	if (id !== 'orion-nebula' && !worlds.some((world) => world.id === id)) error(404, 'Not found');
	return { id };
};
