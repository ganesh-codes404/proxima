<script lang="ts">
	import { goto } from '$app/navigation';
	import { loadCatalogue, placeHref, placeLine, spotHref, type Place } from '#lib/places/catalogue.ts';
	import { placeFile, placeIndex } from '#lib/spot/files.ts';
	import { coordinatesIn, findPlaces, fold, type FoundPlace } from '#lib/spot/search.ts';

	// Where do you want to stargaze? Dark places Cosmos found come first, then any hill, village or district in the
	// six states, however it is spelled, or coordinates. Searching happens on this device: what is typed is never sent.
	type Props = {
		label?: string;
		large?: boolean;
		id?: string;
		/** Where a choice leads: a place's page, or another page that reads the same place after "#". */
		base?: string;
	};
	let { label = 'Where do you want to stargaze?', large = false, id = 'where', base = '/place' }: Props = $props();

	let text = $state('');
	let ours = $state.raw<Place[]>([]);
	let found = $state.raw<FoundPlace[]>([]);
	let searching = $state(false);
	let failed = $state(false);
	let asked = $state('');
	let open = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let catalogue: Place[] = [];

	const point = $derived(coordinatesIn(text));

	function changed() {
		clearTimeout(timer);
		open = true;
		const query = text.trim();
		if (!query || coordinatesIn(query)) {
			ours = found = [];
			asked = '';
			return;
		}
		timer = setTimeout(() => search(query), 140);
	}

	async function search(query: string) {
		searching = true;
		failed = false;
		try {
			if (!catalogue.length) catalogue = await loadCatalogue();
			const wanted = fold(query);
			const mine = catalogue.filter((place) => fold(`${place.name} ${place.alsoCalled ?? ''} ${place.district ?? ''}`).includes(wanted)).slice(0, 4);
			const result = await findPlaces(query, await placeIndex(), placeFile, 6);
			if (text.trim() !== query) return;
			ours = mine;
			// A place already among ours is not listed twice.
			found = result.filter((place) => !mine.some((p) => Math.abs(p.at.lat - place.at.lat) < 0.01 && Math.abs(p.at.lon - place.at.lon) < 0.01));
			asked = query;
		} catch {
			failed = true;
		} finally {
			searching = false;
		}
	}

	const kindLine = (place: FoundPlace) =>
		[`${place.kind[0]!.toUpperCase()}${place.kind.slice(1)}`, [place.district, place.state].filter(Boolean).join(', ')].join(' · ');

	function go(href: string) {
		text = '';
		ours = found = [];
		open = false;
		void goto(href.replace(/^\/place/, base));
	}
	const pickFound = (place: FoundPlace) =>
		go(spotHref({ name: place.name, alsoCalled: place.alsoCalled, kind: place.kind, at: place.at, heightM: place.heightM, district: place.district, state: place.state }));
	function pickPoint() {
		if (!point) return;
		const name = `${Math.abs(point.lat).toFixed(4)}° N, ${Math.abs(point.lon).toFixed(4)}° E`;
		go(spotHref({ name, alsoCalled: null, kind: null, at: point, heightM: null, district: null, state: null }));
	}
	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (point) pickPoint();
		else if (ours[0]) go(placeHref(ours[0].id));
		else if (found[0]) pickFound(found[0]);
	}
	const showing = $derived(open && !!text.trim());
</script>

<form class={['search', { large }]} role="search" onsubmit={submit} onfocusout={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && (open = false)}>
	<label for={id} class="unseen">{label}</label>
	<div class="field">
		<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>
		<input
			{id}
			type="search"
			bind:value={text}
			oninput={changed}
			onfocus={() => (open = true)}
			onkeydown={(event) => event.key === 'Escape' && (open = false)}
			placeholder={label}
			autocomplete="off"
			autocapitalize="words"
			spellcheck="false"
			enterkeyhint="search"
			aria-describedby="{id}-status"
		/>
	</div>

	{#if showing}
		<div class="results">
			{#if point}
				<button type="button" class="result" onclick={pickPoint}>
					<strong class="tabular">{point.lat.toFixed(4)}, {point.lon.toFixed(4)}</strong>
					<span>See the night at these coordinates</span>
				</button>
			{/if}
			{#if ours.length}
				<p class="group">Dark places Cosmos found</p>
				<ul>
					{#each ours as place (place.id)}
						<li>
							<button type="button" class="result" onclick={() => go(placeHref(place.id))}>
								<strong>{place.name}</strong>
								<span>{placeLine(place)}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if found.length}
				<p class="group">On the map</p>
				<ul>
					{#each found as place (`${place.name}${place.at.lat}${place.at.lon}`)}
						<li>
							<button type="button" class="result" onclick={() => pickFound(place)}>
								<strong>{place.name}{#if place.alsoCalled}<em>, also called {place.alsoCalled}</em>{/if}</strong>
								<span>{kindLine(place)}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			<p class="status" id="{id}-status" role="status">
				{#if failed}
					The place names did not load. Check your connection and try again.
				{:else if searching && !ours.length && !found.length}
					Searching…
				{:else if asked && !ours.length && !found.length && !point}
					Nothing called “{asked}” in the six states Cosmos maps. Try another spelling, a nearby village, or paste coordinates.
				{/if}
			</p>
		</div>
	{/if}
</form>

<style>
	.search {
		position: relative;
		width: 100%;
	}
	.field {
		position: relative;
	}
	.field svg {
		position: absolute;
		top: 50%;
		left: 1.1rem;
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: var(--quiet);
		stroke-width: 1.8;
		stroke-linecap: round;
		translate: 0 -50%;
		pointer-events: none;
	}
	input {
		width: 100%;
		min-height: 3.25rem;
		padding: 0 1.25rem 0 3rem;
		border: 1px solid var(--line);
		border-radius: var(--round);
		background: var(--raised);
		color: var(--text);
		font-size: var(--type-body);
		-webkit-appearance: none;
		appearance: none;
	}
	.large input {
		min-height: 3.75rem;
		font-size: var(--type-callout);
		box-shadow: var(--shadow-float);
	}
	input::placeholder {
		color: var(--quiet);
		opacity: 1;
	}
	input:focus {
		border-color: var(--accent);
		outline: none;
		box-shadow: 0 0 0 4px var(--accent-soft);
	}
	input::-webkit-search-cancel-button {
		-webkit-appearance: none;
	}
	.results {
		position: absolute;
		z-index: 8;
		inset: calc(100% + 0.5rem) 0 auto;
		display: grid;
		max-height: min(26rem, 60svh);
		padding: var(--space-2);
		overflow-y: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		box-shadow: var(--shadow-float);
		color: var(--text);
		text-align: left;
		text-shadow: none;
	}
	.group {
		padding: var(--space-2) var(--space-3) var(--space-1);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	ul {
		padding: 0;
		list-style: none;
	}
	.result {
		display: grid;
		gap: 0.1rem;
		width: 100%;
		min-height: 3rem;
		padding: var(--space-2) var(--space-3);
		border: 0;
		border-radius: var(--radius-s);
		background: none;
		text-align: left;
	}
	.result:hover,
	.result:focus-visible {
		background: var(--elevated);
		outline: none;
	}
	.result strong {
		font-weight: 600;
	}
	.result em {
		color: var(--quiet);
		font-style: normal;
		font-weight: 400;
	}
	.result span {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.status {
		padding: var(--space-2) var(--space-3);
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.status:empty {
		display: none;
	}
</style>
