<script lang="ts">
	import { onMount } from 'svelte';
	import { dev } from '$app/env';
	import type { PublishedDestination } from '#lib/core/contracts.ts';
	import type { RegionFiles } from '#lib/regions/files.ts';
	import { regionFiles } from '#lib/regions/files.ts';
	import { regionById } from '#lib/regions/regions.ts';
	import type { Forecasts } from '#lib/weather/destinations.ts';
	import Header from '#lib/ui/Header.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import YourTrip from '#lib/ui/YourTrip.svelte';

	// One invented place's trip, as its own page would show it. The invented places come straight from their source
	// file through the development server, a path the build never follows.
	const region = regionById('bengaluru');
	type Loaded = { spot: PublishedDestination | null; files: RegionFiles; forecasts: (now: Date) => Forecasts };
	let loaded = $state.raw<Loaded | null>(null);
	let hash = $state('');

	onMount(() => {
		if (!dev) return;
		const read = () => (hash = location.hash);
		read();
		addEventListener('hashchange', read);
		void (async () => {
			const source = (path: string) => import(/* @vite-ignore */ path);
			const invented: typeof import('#lib/dev/invented-plan.ts') = await source('/src/lib/dev/invented-plan.ts');
			const id = new URLSearchParams(location.hash.slice(1)).get('place');
			const spot = invented.inventedPlaces(region.id, new Date()).find((candidate) => candidate.id === id) ?? null;
			loaded = { spot, files: invented.inventedFiles(regionFiles(region.id)!, region), forecasts: invented.inventedForecasts };
		})();
		return () => removeEventListener('hashchange', read);
	});
	const back = $derived(`/dev/plan${hash.replace(/&place=[a-z0-9-]+/, '')}`);
</script>

<svelte:head>
	<title>Developer preview: a trip | Cosmos</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Header />
<main class="page">
	<p><a href={back}>Back to the preview</a></p>
	<p class="note" role="note">
		<strong>An invented place.</strong> Only you can see this, because the app is running in development. The place, its trip, darkness, hills and weather
		are invented.
	</p>
	{#if loaded && place.now}
		{#if loaded.spot}
			<h1>{loaded.spot.name}</h1>
			<YourTrip spot={loaded.spot} {region} files={loaded.files} forecasts={async () => loaded!.forecasts(place.now!)} now={place.now} planPath="/dev/plan" />
		{:else}
			<h1>No such invented place</h1>
		{/if}
	{/if}
</main>

<style>
	.note {
		margin: 0.75rem 0 1rem;
		padding: 0.75rem 1rem;
		border: 2px dashed var(--warn);
	}
	h1 {
		margin-top: 0.5rem;
	}
</style>
