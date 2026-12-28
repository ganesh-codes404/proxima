<script lang="ts">
	import { dev } from '$app/env';
	import { regionById } from '#lib/regions/regions.ts';
	import { regionFiles } from '#lib/regions/files.ts';
	import Header from '#lib/ui/Header.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import PlanScreen from '#lib/ui/PlanScreen.svelte';

	// The invented places come straight from their source file through the development server. The build never
	// follows this path, so the finished site carries none of them.
	const region = regionById('bengaluru');
	const parts = dev ? load() : null;

	async function load() {
		const source = (path: string) => import(/* @vite-ignore */ path);
		const invented: typeof import('#lib/dev/invented-plan.ts') = await source('/src/lib/dev/invented-plan.ts');
		return { invented, files: invented.inventedFiles(regionFiles(region.id)!, region), places: invented.inventedPlaces(region.id, new Date()) };
	}
</script>

<svelte:head>
	<title>Developer preview: Plan | Cosmos</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Header />
<p class="note" role="note">
	<strong>Invented places.</strong> Only you can see this, because the app is running in development. The places, their trips, darkness, hills and weather
	are all invented, to check the Plan screen before any real place is published. The starting neighbourhoods, travel-time lines and darkness map are real.
</p>
{#if parts && place.now}
	{#await parts then { invented, files, places }}
		<PlanScreen {region} destinations={places} {files} forecasts={async () => invented.inventedForecasts(place.now!)} now={place.now} onregion={() => {}} placeLink={(id, hash) => `/dev/plan/trip#${hash}&place=${id}`} />
	{/await}
{/if}

<style>
	.note {
		max-width: 80rem;
		margin: 0.75rem auto 0;
		padding: 0.75rem 1rem;
		border: 2px dashed var(--warn);
	}
	@media (max-width: 47.99rem) {
		.note {
			margin: 0.75rem 1.25rem 0;
		}
	}
</style>
