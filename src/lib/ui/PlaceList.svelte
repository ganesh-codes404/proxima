<script lang="ts">
	import { tick } from 'svelte';
	import { regions } from '#content/regions.ts';
	import type { Destination, Region } from '#lib/core/contracts.ts';
	import { shownDestinations } from '#lib/destinations/shown.ts';
	import { GLOW_RAMP, GLOW_YEAR } from '#lib/map/glow.ts';
	import { byDrive, pinsFor, withinDrive } from '#lib/places/near.ts';
	import * as words from '#lib/places/words.ts';
	import DraftNote from './DraftNote.svelte';
	import PlaceMap from './PlaceMap.svelte';

	// The list of checked places near a city, for regions that have no starting neighbourhoods yet, so the planner
	// cannot plan there. Until December 2026 this was the Places screen.

	type Props = {
		places: Destination[];
		/** The region to list, or null when the town is far from every region. */
		home: Region | null;
		townName: string;
		now: Date | null;
		/** Another region to look at, or to plan from. */
		onlook: (regionId: string) => void;
	};
	let { places, home, townName, now, onlook }: Props = $props();

	const limits = [
		{ minutes: null, name: 'Any drive' },
		{ minutes: 90, name: 'Up to 1½ hours' },
		{ minutes: 120, name: 'Up to 2 hours' }
	];
	let limit = $state<number | null>(null);
	let chosen = $state<string | null>(null);

	const all = $derived(now && home ? shownDestinations(places, home.id, now).toSorted(byDrive) : []);
	const list = $derived(withinDrive(all, limit));
	const pins = $derived(pinsFor(list));
	const elsewhere = $derived(
		now ? regions.filter(({ id, origins }) => id !== home?.id && (origins.length > 0 || shownDestinations(places, id, now).length > 0)) : []
	);
	const ramp = `linear-gradient(90deg, #070910, rgb(${GLOW_RAMP.from.join(' ')}) 25%, rgb(${GLOW_RAMP.to.join(' ')}))`;

	async function showInList(ids: string[]) {
		chosen = ids[0]!;
		await tick();
		const item = document.getElementById(`place-${chosen}`);
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		item?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
		item?.querySelector('a')?.focus({ preventScroll: true });
	}
</script>

{#if all.length && home}
	<main class="split">
		<div class="map"><PlaceMap {pins} {chosen} onchoose={showInList} /></div>
		<div class="panel">
			<h1>Places near {home.name}</h1>
			<p class="lead">Every place here says how it was checked, and what we still do not know.</p>
			{#if all.some(({ status }) => status === 'draft')}<DraftNote />{/if}

			<fieldset>
				<legend>Longest drive, on empty roads</legend>
				<div>
					{#each limits as { minutes, name } (name)}
						<label>
							<input type="radio" name="drive" checked={limit === minutes} onchange={() => ((limit = minutes), (chosen = null))} />
							<span>{name}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<p class="quiet" role="status">
				{#if !list.length}No place is that close. Try a longer drive.{:else}{list.length} {list.length === 1 ? 'place' : 'places'}, nearest first.{/if}
			</p>
			<ol>
				{#each list as item, i (item.id)}
					<li id="place-{item.id}" class={{ chosen: chosen === item.id }}>
						<span class="number" aria-hidden="true">{i + 1}</span>
						<div>
							<h2><a href="/discover/{item.id}">{item.name}</a></h2>
							<p>{words.accessShort(item.nightAccess)}. {item.skyGlow ? words.glowShort[item.skyGlow.value.band] : 'Darkness not known'}.</p>
							<p>{words.skyViewShort(item.openSky)}.</p>
							<p class="quiet">{words.driveLine(item, home.name)}</p>
							<p class="quiet">{words.howChecked(item.nightAccess) || words.NOT_CONFIRMED}</p>
						</div>
					</li>
				{/each}
			</ol>

			<section class="about">
				<h2>Reading the map</h2>
				<div class="ramp" style:background={ramp} aria-hidden="true"></div>
				<div class="ends"><span>Darker sky</span><span>More town light</span></div>
				<p class="quiet">
					Town light in {GLOW_YEAR}: the <a href="https://doi.org/10.5880/GFZ.1.4.2016.001">World Atlas of Artificial Night Sky Brightness</a>
					(<a href="https://doi.org/10.1126/sciadv.1600377">Falchi and others</a>, <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>),
					raised by the growth of NASA's Black Marble satellite light since 2014. Satellites miss some LED light, so the sky may be brighter still.
				</p>
				<p class="quiet">
					Drive times are for empty roads, from <a href="https://routing.openstreetmap.de/about.html">OSRM</a> and
					<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> data. Traffic will add to them. If a road is wrong, you can
					<a href="https://www.openstreetmap.org/fixthemap">fix the map</a>.
				</p>
			</section>
		</div>
	</main>
{:else}
	<main class="page">
		{#if !now}
			<h1>Places to see the stars</h1>
			<p class="lead">Looking for checked places…</p>
			<noscript><p>This screen needs JavaScript, so it can hide places whose checks are out of date.</p></noscript>
		{:else}
			<h1>No checked places near {home?.name ?? townName} yet</h1>
			<p class="lead">We only list a place once someone has confirmed that you can be there at night, and a second person has read the proof.</p>
			{#if elsewhere.length}
				<ul class="elsewhere">
					{#each elsewhere as region (region.id)}
						<li><button type="button" class="text-button" onclick={() => onlook(region.id)}>{region.origins.length ? `Plan a trip from ${region.name}` : `See places near ${region.name}`}</button></li>
					{/each}
				</ul>
			{/if}
			<section>
				<h2>If you already have a spot in mind</h2>
				<p>Call ahead, and ask:</p>
				<ul>
					<li>Can visitors be there after 9 pm, or only overnight guests?</li>
					<li>Is there an open area to look at the sky, and can lights near it be turned off?</li>
					<li>Is someone on site all night?</li>
					<li>What is the road like after dark, and is there phone signal?</li>
				</ul>
				<p>Your own terrace is a fine start too. <a href="/learn/without-a-telescope">See what you can spot without a telescope</a></p>
			</section>
		{/if}
	</main>
{/if}

<style>
	.lead {
		margin-top: 0.6rem;
		font-size: var(--type-title-3);
	}
	h1 {
		font-size: var(--type-display);
	}
	.page h2,
	.about h2 {
		margin-bottom: 0.7rem;
	}
	section {
		margin-top: 2.75rem;
	}
	.page ul {
		margin: 0.5rem 0 1rem;
		padding-left: 1.25rem;
	}
	.page li + li {
		margin-top: 0.35rem;
	}
	/* One link for each region, side by side where they fit. */
	.page .elsewhere {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		padding-left: 0;
		list-style: none;
	}
	.page .elsewhere li + li {
		margin-top: 0;
	}

	/* On a phone the map stays put and the list slides up over it. */
	.map {
		position: sticky;
		top: 0;
		height: 46svh;
		min-height: 15rem;
		margin-top: 0.5rem;
		--credit-up: 1.1rem;
	}
	.panel {
		position: relative;
		margin-top: -1rem;
		padding: 1.5rem 1.25rem 3rem;
		border-top: 1px solid var(--line);
		background: var(--ground);
	}
	fieldset {
		margin: 1.5rem 0 1rem;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		color: var(--quiet);
	}
	fieldset div {
		display: flex;
		flex-wrap: wrap;
		column-gap: 1.25rem;
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2.75rem;
		cursor: pointer;
	}
	input {
		width: 1.15rem;
		height: 1.15rem;
		margin: 0;
		accent-color: var(--accent);
	}
	ol {
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}
	ol li {
		display: flex;
		gap: 0.9rem;
		padding: 1.1rem 0;
		border-bottom: 1px solid var(--line);
	}
	ol li.chosen {
		box-shadow: -0.75rem 0 0 var(--ground), -0.95rem 0 0 var(--accent);
	}
	ol h2 {
		font-size: var(--type-title-1);
	}
	ol h2 a {
		display: inline-block;
		padding-block: 0.2rem;
	}
	.number {
		flex: none;
		min-width: 1.5rem;
		color: var(--quiet);
		font: 500 var(--type-callout) / 2 var(--numbers);
		text-align: right;
	}
	.ramp {
		height: 0.75rem;
		border: 1px solid var(--line);
	}
	.ends {
		display: flex;
		justify-content: space-between;
		margin-top: 0.25rem;
	}
	.about p {
		margin-top: 0.75rem;
	}
	@media (min-width: 60rem) {
		.split {
			display: grid;
			grid-template-columns: minmax(24rem, 34rem) 1fr;
			margin-top: 0.75rem;
		}
		.map {
			order: 1;
			height: 100svh;
			margin: 0;
			--credit-up: 0;
		}
		.panel {
			margin: 0;
			padding: 1.5rem 2rem 3rem;
			border: 0;
		}
	}
</style>
