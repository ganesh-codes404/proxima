<script lang="ts">
	import { dev } from '$app/env';
	import type { RegionDarkness } from '#lib/map/darkness.ts';
	import Header from '#lib/ui/Header.svelte';

	// The development server hands these over straight from the source files. The build never sees them, so the
	// finished site carries none of it: the bundler would keep files imported in the usual way, even here.
	const REGION = '/src/content/regions/bengaluru';
	const parts = dev ? load() : null;

	async function load() {
		const source = (path: string) => import(/* @vite-ignore */ path);
		const [map, record] = await Promise.all([source('/src/lib/ui/DarknessMap.svelte'), source(`${REGION}/darkness.json`)]);
		const DarknessMap: typeof import('#lib/ui/DarknessMap.svelte').default = map.default;
		return { DarknessMap, darkness: record.default as RegionDarkness, url: `${REGION}/darkness.pmtiles` };
	}
</script>

<svelte:head>
	<title>Developer map | Cosmos</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Header />
<main>
	<h1>Developer map: Bengaluru</h1>
	<p class="note" role="note">Only you can see this, because the app is running in development. It shows region data that is not in the app yet.</p>
	{#if parts}
		{#await parts then { DarknessMap, darkness, url }}
			<DarknessMap {darkness} {url} name="Bengaluru" />
		{/await}
	{/if}
</main>

<style>
	main {
		width: 100%;
		max-width: 72rem;
		margin: 0 auto;
		padding: 1rem 1.25rem 3rem;
	}
	.note {
		margin: 0.75rem 0 1rem;
		padding: 0.75rem 1rem;
		border: 2px dashed var(--warn);
	}
</style>
