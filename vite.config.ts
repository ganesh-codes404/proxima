import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			prerender: {
				// Until the first place is published there are no place pages to build. Any other missing page is a mistake.
				handleUnseenRoutes: ({ routes, message }) => {
					if (routes.some((route) => route !== '/discover/[id]')) throw new Error(message);
				},
				// Cosmos keeps a page's choices after "#" (a place, a night, filters), never sent to any host. Those are not anchors.
				// Any other link to a missing anchor is a mistake.
				handleMissingId: ({ id, message }) => {
					if (!id.includes('=')) throw new Error(message);
				},
				// The developer's own pages under /dev answer "not found" outside development, so they are left out of the
				// finished site (src/routes/dev). Any other page that fails is a mistake.
				handleHttpError: ({ path, status, message }) => {
					if (!(status === 404 && path.startsWith('/dev/'))) throw new Error(message);
				}
			}
		})
	],
	build: {
		chunkSizeWarningLimit: 1200, // the map library, loaded only on Discover
		// The six states' data stays in files of its own, fetched when needed: never folded into a page's code, which would
		// make every page carry it and hide it from the build's check (scripts/check-build.mjs).
		assetsInlineLimit: (file) => (file.replaceAll('\\', '/').includes('/src/content/states/') ? false : undefined)
	},
	// The weather service runs beside the site during development. See scripts/dev.mjs
	server: { proxy: { '/api': 'http://localhost:8787' } },
	test: { include: ['tests/**/*.test.ts'] }
});
