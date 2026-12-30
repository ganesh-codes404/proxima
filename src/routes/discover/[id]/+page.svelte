<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { HourWeather, Result } from '#lib/core/contracts.ts';
	import { destinationWeather } from '#lib/plan/sources.ts';
	import { regionFiles } from '#lib/regions/files.ts';
	import { regionForecasts } from '#lib/weather/destinations.ts';
	import YourTrip from '#lib/ui/YourTrip.svelte';
	import { roundPoint } from '#lib/core/location.ts';
	import { shownDestinations } from '#lib/destinations/shown.ts';
	import * as words from '#lib/places/words.ts';
	import { regionById } from '#lib/regions/regions.ts';
	import { tonight } from '#lib/sky/engine.ts';
	import { ago, bestHours, clock, conditions, explain, verdictWord, weatherTrouble } from '#lib/tonight/words.ts';
	import DraftNote from '#lib/ui/DraftNote.svelte';
	import Header from '#lib/ui/Header.svelte';
	import { place as shared } from '#lib/ui/place.svelte.ts';
	import { judge, viewingHours } from '#lib/verdict/verdict.ts';
	import { createWeatherProvider } from '#lib/weather/client.ts';

	let { data } = $props();
	const spot = $derived(data.place);
	const region = $derived(regionById(spot.regionId));
	const now = $derived(shared.now);
	const current = $derived(now !== null && shownDestinations([spot], spot.regionId, now).length > 0);

	const weatherProvider = createWeatherProvider();
	let weather = $state.raw<Result<HourWeather[]> | null>(null);
	async function ask() {
		const asked = spot;
		weather = null;
		const answer = await weatherProvider.forecast(roundPoint(asked.at));
		if (asked.id === spot.id) weather = answer;
	}
	$effect(() => {
		void spot.id;
		if (current) untrack(ask);
	});

	const night = $derived(now && tonight(spot.at, now));
	const hours = $derived(weather?.ok ? weather.data : []);
	const outlook = $derived(night && now && judge(night, hours, now));
	const span = $derived(outlook?.known ? (outlook.best ?? viewingHours(night!)) : null);
	const seen = $derived(span && conditions(hours, span));
	const facts = $derived([
		{ name: 'At night', text: words.accessLong(spot.nightAccess), fact: spot.nightAccess },
		{ name: 'Open sky', text: words.yesNo(spot.openSky, 'Yes, visitors may use an open area late at night', 'No open view of the sky'), fact: spot.openSky },
		{ name: 'Road', text: words.roadWord(spot.road), fact: spot.road },
		{ name: 'Room or tent', text: words.yesNo(spot.stay), fact: spot.stay },
		{ name: 'Food', text: words.yesNo(spot.food), fact: spot.food },
		{ name: 'Toilets', text: words.yesNo(spot.toilets), fact: spot.toilets },
		{ name: 'Phone signal', text: words.signalWord(spot.phoneSignal), fact: spot.phoneSignal }
	]);
	// The choices from the Plan screen ride along after "#", so the way back keeps them.
	let hash = $state('');
	onMount(() => {
		const read = () => (hash = location.hash);
		read();
		addEventListener('hashchange', read);
		return () => removeEventListener('hashchange', read);
	});
	const weatherForTrips = destinationWeather();
	const files = $derived(regionFiles(region.id));

	const osm = $derived(`https://www.openstreetmap.org/?mlat=${spot.at.lat}&mlon=${spot.at.lon}#map=15/${spot.at.lat}/${spot.at.lon}`);
</script>

<svelte:head>
	<title>{spot.name} | Cosmos</title>
	<meta name="description" content="Night access, facilities, darkness and tonight's forecast for {spot.name}, with how and when each fact was checked." />
</svelte:head>

<Header />
<main class="page">
	<p><a href="/discover{hash}">Back to Discover</a></p>
	<h1>{spot.name}</h1>
	{#if !now}
		<p class="lead">Checking that this page is still up to date…</p>
		<noscript><p>This page needs JavaScript, so it can hide a place whose check is out of date.</p></noscript>
	{:else if !current}
		<p class="lead">The last check of this place is out of date, so its details are hidden until someone checks again. Please do not rely on older information.</p>
	{:else}
		<p class="lead">{spot.about.value ?? words.NOT_CONFIRMED}</p>
		{#if spot.status === 'draft'}<DraftNote />{/if}
		<p class="quiet">
			{words.driveLine(spot, region.name)}.
			{#if spot.pin === 'exact'}<a href={osm}>See it on OpenStreetMap</a>{:else}The pin shows the area, not the gate. Ask for directions when you book.{/if}
		</p>

		<YourTrip {spot} {region} {files} forecasts={() => regionForecasts(region.id, weatherForTrips)} now={now} />

		<section>
			<h2>Tonight here</h2>
			{#if !weather}
				<p role="status">Checking the clouds…</p>
			{:else if !weather.ok}
				<p role="status">{weatherTrouble(weather.reason)}</p>
				<button type="button" class="text-button" onclick={ask}>Try again</button>
			{:else if outlook?.known && seen && night}
				<p class="verdict">{verdictWord[outlook.verdict]}</p>
				{#if outlook.best}<p>{bestHours(outlook.best, now)}</p>{/if}
				{#each outlook.reasons as reason (reason)}<p>{explain(reason, seen, night, outlook.best)}</p>{/each}
				<p class="quiet">This is about the sky only. It does not mean there is a room or a booking for tonight.</p>
			{:else}
				<p>{outlook && !outlook.known && outlook.reason === 'nearly-over' ? 'The night is nearly over.' : 'The forecast does not cover enough of tonight.'}</p>
			{/if}
			{#if night?.darkFrom && night.darkUntil}
				<p class="quiet">Fully dark from {clock(night.darkFrom)} to {clock(night.darkUntil)}.</p>
			{/if}
			{#if weather?.ok}
				<p class="quiet"><a href={weather.provenance.url}>Weather data by Open-Meteo.com</a>, fetched {ago(new Date(weather.provenance.asOf), now)}.</p>
			{/if}
		</section>

		<section>
			<h2>How dark is it?</h2>
			{#if spot.skyGlow}
				<p>{words.glowLong[spot.skyGlow.value.band]}</p>
				<p class="quiet">
					Estimated for {spot.skyGlow.value.dataYear}: the <a href="https://doi.org/10.5880/GFZ.1.4.2016.001">world atlas of sky brightness</a>, raised by the growth of
					satellite light since 2014. Satellites miss some LED light, so it may be brighter still, and lamps nearby are not counted.
				</p>
			{:else}
				<p>Not known.</p>
			{/if}
		</section>

		<section>
			<h2>What we know</h2>
			<dl>
				{#each facts as { name, text, fact } (name)}
					<div class={{ unknown: fact.value === null }}>
						<dt>{name}</dt>
						<dd>
							{text}
							{#if fact.value !== null}<small>{words.howChecked(fact)}</small>{/if}
						</dd>
					</div>
				{/each}
			</dl>
			<p class="quiet">Ask about anything marked "{words.NOT_CONFIRMED}" before you go.</p>
		</section>

		<section>
			<h2>Staying safe</h2>
			{#if spot.safetyNotes.value}
				<ul>{#each spot.safetyNotes.value as note (note)}<li>{note}</li>{/each}</ul>
				<p class="quiet">{words.howChecked(spot.safetyNotes)}. There may be risks we do not know about.</p>
			{:else}
				<p>{words.NOT_CONFIRMED}. Nobody has told us about risks here, which does not mean there are none.</p>
			{/if}
			<p>Anywhere you go: call ahead, do not go alone, tell someone where you will be, and leave if you feel uneasy.</p>
		</section>

		<section>
			<h2>How this was checked</h2>
			<p>
				{words.howChecked(spot.nightAccess)}.
				{#if !words.wasVisited(spot)}Nobody from Cosmos has been there.{/if}
				{#if spot.recheckBy}This page hides itself after {words.shortDate(spot.recheckBy)} unless someone checks again.{/if}
			</p>
			{#if words.sourcesOf(spot).length}
				<ul>{#each words.sourcesOf(spot) as url (url)}<li><a href={url}>{new URL(url).host}{new URL(url).pathname.replace(/\/$/, '')}</a></li>{/each}</ul>
			{/if}
			<p class="quiet">
				The drive time is for empty roads, from <a href="https://routing.openstreetmap.de/about.html">OSRM</a> and
				<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> data.
			</p>
		</section>
	{/if}
</main>

<style>
	h1 {
		margin-top: 0.5rem;
	}
	.lead {
		margin: 0.6rem 0;
		font-size: var(--type-title-3);
	}
	section {
		margin-top: 2.5rem;
	}
	h2 {
		margin-bottom: 0.6rem;
		font-size: var(--type-title-1);
	}
	section > p + p,
	ul + p {
		margin-top: 0.5rem;
	}
	.verdict {
		font: 500 var(--type-title-2) / 1.3 var(--body);
	}
	dl {
		margin: 0 0 0.75rem;
	}
	dl div {
		display: grid;
		grid-template-columns: minmax(6.5rem, 10rem) 1fr;
		gap: 1rem;
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--line);
	}
	dt,
	small,
	.unknown dd {
		color: var(--quiet);
	}
	dd {
		margin: 0;
	}
	.unknown dd {
		font-style: italic;
	}
	small {
		display: block;
		font-size: var(--type-subhead);
	}
	ul {
		margin: 0;
		padding-left: 1.25rem;
	}
	ul a {
		overflow-wrap: anywhere;
	}
</style>
