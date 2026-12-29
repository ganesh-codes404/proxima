<script lang="ts">
	import { onMount } from 'svelte';
	import { regions } from '#content/regions.ts';
	import { destinationWeather } from '#lib/plan/sources.ts';
	import { regionFiles } from '#lib/regions/files.ts';
	import { homeRegion, planningRegions } from '#lib/regions/regions.ts';
	import { regionForecasts } from '#lib/weather/destinations.ts';
	import Header from '#lib/ui/Header.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import PlaceList from '#lib/ui/PlaceList.svelte';
	import PlanScreen from '#lib/ui/PlanScreen.svelte';

	let { data } = $props();

	let lookingAt = $state<string | null>(null); // a region picked on this screen only, leaving the town alone
	$effect(() => {
		void place.city.id; // choosing a town in the header always wins
		lookingAt = null;
	});

	// A link that names a starting neighbourhood opens that neighbourhood's region, wherever the town is, until the
	// person chooses another town. The remembered town is read at start-up, before the clock starts, so it does not count.
	let linked = $state<string | null>(null);
	let townAtStart: string | null = null;
	onMount(() => {
		const start = new URLSearchParams(location.hash.slice(1)).get('start');
		linked = planningRegions().find(({ origins }) => origins.some(({ id }) => id === start))?.id ?? null;
	});
	$effect(() => {
		const town = place.city.id;
		if (!place.now) return;
		if (townAtStart === null) townAtStart = town;
		else if (town !== townAtStart) linked = null;
	});

	const home = $derived(regions.find(({ id }) => id === (lookingAt ?? linked)) ?? homeRegion(place.city.at));
	// The planner needs starting neighbourhoods and the region's files. Elsewhere the screen lists checked places.
	const files = $derived(home && home.origins.length && home.mapBox ? regionFiles(home.id) : null);
	const weather = destinationWeather();
</script>

<svelte:head>
	<title>Discover: dark skies you can reach | Cosmos</title>
	<meta name="description" content="Checked places to see the stars near Indian cities, the best nights to go, and a plan for the trip." />
</svelte:head>

<Header />
{#if home && files && place.now}
	{#key home.id}
		<PlanScreen
			region={home}
			destinations={data.places.filter(({ regionId }) => regionId === home.id)}
			{files}
			forecasts={() => regionForecasts(home.id, weather)}
			now={place.now}
			onregion={(id) => (lookingAt = id)}
		/>
	{/key}
{:else if home && files}
	<main class="page">
		<h1>Plan a night out</h1>
		<p class="lead">Getting the planner ready…</p>
		<noscript><p>This screen needs JavaScript, so it can work out the sky and the trip on your device.</p></noscript>
	</main>
{:else}
	<PlaceList places={data.places} {home} townName={place.city.name} now={place.now} onlook={(id) => (lookingAt = id)} />
{/if}

<style>
	.lead {
		margin-top: 0.6rem;
		font-size: var(--type-title-3);
	}
</style>
