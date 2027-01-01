<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { tick } from 'svelte';
	import { homeRegion } from '#lib/regions/regions.ts';
	import { loadCatalogue, loadPhotos, type Photos, type Place } from '#lib/places/catalogue.ts';
	import { choose, filters, readChoices, writeChoices, type FilterId, type Sort } from '#lib/places/filters.ts';
	import { fullDate } from '#lib/tonight/words.ts';
	import { glowLegend } from '#lib/map/glow.ts';
	import { MAP } from '#lib/map/style.ts';
	import ExploreMap from '#lib/ui/ExploreMap.svelte';
	import PlaceCard from '#lib/ui/PlaceCard.svelte';
	import PlaceSearch from '#lib/ui/PlaceSearch.svelte';
	import { place as here } from '#lib/ui/place.svelte.ts';

	// Explore: every dark place Cosmos found, as photographs and on a map, with filters in everyday words. Nobody has
	// checked any of them; the list says so once at the top, and each card and page says it again.

	const PAGE = 24;
	let catalogue = $state.raw<Place[] | null>(null);
	let photos = $state.raw<Record<string, Photos>>({});
	let failed = $state(false);
	let chosen = $state<FilterId[]>([]);
	let sort = $state<Sort>('best');
	let date = $state<string | null>(null);
	let glow = $state(true);
	let selected = $state<string | null>(null);
	let showing = $state(PAGE);
	let read = false;

	function load() {
		failed = false;
		void loadCatalogue().then((all) => (catalogue = all), () => (failed = true));
		void loadPhotos().then((all) => (photos = all), () => {});
	}
	onMount(load);
	afterNavigate(() => {
		const choices = readChoices(location.hash);
		chosen = choices.chosen;
		sort = choices.sort;
		date = choices.date;
		glow = choices.glow;
		read = true;
	});
	// The choices live in the address after "#", so the back button and a shared link keep them.
	$effect(() => {
		const next = writeChoices({ chosen, sort, date, glow });
		untrack(() => {
			if (!read) return;
			const hash = next ? `#${next}` : '';
			if (location.hash !== hash) void goto(`${location.pathname}${hash}`, { replace: true, shallow: true, state: {} });
		});
	});

	const results = $derived(catalogue ? choose(catalogue, here.city.at, chosen, sort, (id) => !!photos[id]) : []);
	const shown = $derived(results.slice(0, showing));
	const rules = $derived(filters.filter(({ id }) => chosen.includes(id)));
	const region = $derived(homeRegion(here.city.at));

	function toggle(id: FilterId) {
		chosen = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id];
		// Nearby and a weekend away cannot both be true of one place.
		if (id === 'nearby' && chosen.includes('nearby')) chosen = chosen.filter((c) => c !== 'weekend');
		if (id === 'weekend' && chosen.includes('weekend')) chosen = chosen.filter((c) => c !== 'nearby');
		showing = PAGE;
		selected = null;
	}
	async function pick(id: string) {
		selected = id;
		const at = results.findIndex(({ place }) => place.id === id);
		if (at >= showing) showing = at + 1;
		await tick();
		const card = document.getElementById(`card-${id}`);
		card?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
	}
</script>

<svelte:head>
	<title>Explore dark places | Cosmos</title>
	<meta name="description" content="Dark places to see the stars in six Indian states, with photographs, a map of town light, and filters for beginners." />
</svelte:head>

<main class="explore">
	<div class="list">
		<header class="intro">
			<h1>Explore</h1>
			<p class="lede">Dark places in Telangana, Andhra Pradesh, Karnataka, Tamil Nadu, Maharashtra and Kerala, found from maps and satellite data.</p>
			<PlaceSearch id="explore-where" label="Search a hill, village or district" />
			<div class="filters" role="group" aria-label="Filters">
				{#each filters as filter (filter.id)}
					<button type="button" class="chip" aria-pressed={chosen.includes(filter.id)} onclick={() => toggle(filter.id)}>{filter.label}</button>
				{/each}
			</div>
			{#if rules.length}
				<ul class="rules">
					{#each rules as rule (rule.id)}<li><strong>{rule.label}:</strong> {rule.rule}</li>{/each}
				</ul>
			{/if}
		</header>

		<div class="bar">
			<p class="count" role="status">
				{#if catalogue}
					{results.length === 0 ? 'No places' : results.length === 1 ? 'One place' : `${results.length} places`}{date ? `, for the night of ${fullDate(date)}` : ''}
				{/if}
			</p>
			<label class="sort">
				<span>Order</span>
				<select bind:value={sort}>
					<option value="best">Recommended</option>
					<option value="near">Nearest to {here.city.name}</option>
					<option value="dark">Darkest first</option>
				</select>
			</label>
		</div>
		<p class="unchecked-note">Nobody has checked these places yet. Each one’s page says what to ask before you go.</p>

		{#if failed}
			<div class="empty">
				<p>The places did not load. Check your connection and try again.</p>
				<button type="button" class="btn quiet-btn" onclick={load}>Try again</button>
			</div>
		{:else if !catalogue}
			<div class="grid" aria-hidden="true">{#each [0, 1, 2, 3] as i (i)}<div class="loading-block" style:aspect-ratio="4 / 5"></div>{/each}</div>
		{:else if !results.length}
			<div class="empty">
				<p>No place matches all of these filters. Try taking one away.</p>
				<button type="button" class="btn quiet-btn" onclick={() => (chosen = [])}>Clear filters</button>
			</div>
		{:else}
			<ul class="grid">
				{#each shown as { place: p, km }, i (p.id)}
					<li><PlaceCard place={p} photos={photos[p.id] ?? null} {km} eager={i < 4} selected={selected === p.id} onselect={(id) => (selected = id)} {date} /></li>
				{/each}
			</ul>
			{#if results.length > showing}
				<p class="more"><button type="button" class="btn quiet-btn" onclick={() => (showing += PAGE)}>Show {Math.min(PAGE, results.length - showing)} more</button></p>
			{/if}
		{/if}

		{#if region?.origins.length}
			<a class="reach" href="/discover">
				<strong>Plan by drive time from your neighbourhood</strong>
				<span>For {region.name}: the darkest areas within 45 minutes, 90 minutes and 3 hours, by car or two-wheeler, with the best night for each.</span>
			</a>
		{/if}
	</div>

	<div class="map-side">
		<div class="map-wrap">
			{#if catalogue}
				<ExploreMap places={results.map(({ place: p }) => p)} {selected} onselect={pick} start={here.city.at} {glow} />
			{/if}
			<label class="glow-toggle stays-light">
				<input type="checkbox" bind:checked={glow} />
				<span>Town light</span>
			</label>
		</div>
		{#if glow}
			<p class="legend"><span class="ramp" style:background={glowLegend(MAP.land)} aria-hidden="true"></span>The deeper the orange, the more town light washes out the stars (2025 estimate).</p>
		{/if}
	</div>
</main>

<style>
	.explore {
		display: grid;
		gap: var(--space-6);
		width: 100%;
		max-width: calc(var(--page) + 2 * var(--gutter));
		margin: 0 auto;
		padding: calc(5.5rem + env(safe-area-inset-top)) var(--gutter) var(--space-8);
	}
	.list {
		display: grid;
		gap: var(--space-4);
		align-content: start;
		min-width: 0;
	}
	.intro {
		display: grid;
		gap: var(--space-4);
		margin-bottom: var(--space-2);
	}
	.lede {
		max-width: var(--measure);
		color: var(--quiet);
		font-size: var(--type-title-3);
		line-height: 1.4;
	}
	.filters {
		display: flex;
		gap: var(--space-2);
		margin: 0 calc(-1 * var(--gutter));
		padding: 0.15rem var(--gutter);
		overflow-x: auto;
		scrollbar-width: none;
	}
	.filters::-webkit-scrollbar {
		display: none;
	}
	.rules {
		display: grid;
		gap: 0.2rem;
		padding: 0;
		color: var(--quiet);
		font-size: var(--type-subhead);
		list-style: none;
	}
	.rules strong {
		color: var(--text);
		font-weight: 500;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.count {
		font-weight: 600;
	}
	.sort {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.sort select {
		min-height: 2.5rem;
		padding: 0 2rem 0 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--round);
		background: var(--raised) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2395a3bc' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E") no-repeat right 0.6rem center / 1rem;
		color: var(--text);
		-webkit-appearance: none;
		appearance: none;
	}
	.unchecked-note {
		margin-top: calc(-1 * var(--space-2));
		color: var(--sodium);
		font-size: var(--type-footnote);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--space-6) var(--space-5);
		padding: 0;
		list-style: none;
	}
	/* Phones: two to a row, so more places fit on a screen. */
	@media (max-width: 35.99rem) {
		.grid {
			grid-template-columns: 1fr 1fr;
			gap: var(--space-5) var(--space-3);
		}
		.grid :global(h3) {
			font-size: var(--type-title-2);
		}
		.grid :global(.line),
		.grid :global(.unchecked) {
			font-size: var(--type-footnote);
		}
	}
	.more {
		display: flex;
		justify-content: center;
		padding-top: var(--space-4);
	}
	.empty {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
		padding: var(--space-5);
		border: 1px dashed var(--line);
		border-radius: var(--radius-m);
	}
	.reach {
		display: grid;
		gap: var(--space-1);
		margin-top: var(--space-6);
		padding: var(--space-5);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		color: var(--text);
		text-decoration: none;
	}
	.reach:hover {
		border-color: var(--accent);
	}
	.reach span {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	/* The map: above the list on phones, beside it and fixed in place on wide screens. */
	.map-side {
		order: -1;
		display: grid;
		gap: var(--space-2);
	}
	.map-wrap {
		position: relative;
		height: 44svh;
		min-height: 18rem;
		overflow: hidden;
		border-radius: var(--radius-l);
	}
	.glow-toggle {
		position: absolute;
		z-index: 2;
		top: var(--space-3);
		left: var(--space-3);
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 2.5rem;
		padding: 0 0.9rem 0 0.7rem;
		border-radius: var(--round);
		background: var(--raised);
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.28);
		font: 500 var(--type-subhead) / 1 var(--sans);
		cursor: pointer;
	}
	.glow-toggle input {
		width: 1.1rem;
		height: 1.1rem;
		margin: 0;
		accent-color: var(--accent);
	}
	.legend {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.ramp {
		flex: none;
		width: 3.5rem;
		height: 0.5rem;
		border-radius: var(--round);
	}
	@media (min-width: 64rem) {
		.explore {
			grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr);
			align-items: start;
			gap: var(--space-7);
		}
		.map-side {
			order: 0;
			position: sticky;
			top: calc(5rem + env(safe-area-inset-top));
		}
		.map-wrap {
			height: calc(100svh - 8rem);
		}
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		}
	}
</style>
