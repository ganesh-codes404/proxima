import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit({ adapter: adapter() })],
	// The weather service runs beside the site during development. See scripts/dev.mjs
	server: { proxy: { '/api': 'http://localhost:8787' } },
	test: { include: ['tests/**/*.test.ts'] }
});
