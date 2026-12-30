<script lang="ts">
	import { placeFile, placeIndex } from '#lib/spot/files.ts';
	import type { Spot } from '#lib/spot/load.ts';
	import { coordinatesIn, findPlaces, type FoundPlace } from '#lib/spot/search.ts';

	// Where are you going? A name, however it is spelled, or coordinates or a map link. Searching happens on this
	// device: what is typed is never sent anywhere. Only the file for a name's first letters is fetched.

	let { onchoose }: { onchoose: (spot: Spot) => void } = $props();

	let text = $state('');
	let found = $state.raw<FoundPlace[]>([]);
	let searching = $state(false);
	let failed = $state(false);
	let asked = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	const point = $derived(coordinatesIn(text));

	function changed() {
		clearTimeout(timer);
		const query = text.trim();
		if (!query || coordinatesIn(query)) {
			found = [];
			asked = '';
			return;
		}
		timer = setTimeout(() => search(query), 160);
	}

	async function search(query: string) {
		searching = true;
		failed = false;
		try {
			const result = await findPlaces(query, await placeIndex(), placeFile);
			if (text.trim() === query) {
				found = result;
				asked = query;
			}
		} catch {
			failed = true;
		} finally {
			searching = false;
		}
	}

	function pick(place: FoundPlace) {
		onchoose({ name: place.name, alsoCalled: place.alsoCalled, kind: place.kind, at: place.at, heightM: place.heightM, district: place.district, state: place.state });
		text = '';
		found = [];
	}

	function pickPoint() {
		if (!point) return;
		const name = `${Math.abs(point.lat).toFixed(4)}° ${point.lat >= 0 ? 'N' : 'S'}, ${Math.abs(point.lon).toFixed(4)}° ${point.lon >= 0 ? 'E' : 'W'}`;
		onchoose({ name, alsoCalled: null, kind: null, at: point, heightM: null, district: null, state: null });
		text = '';
	}

	const kindLine = (place: FoundPlace) =>
		[`${place.kind[0]!.toUpperCase()}${place.kind.slice(1)}${place.heightM ? `, ${place.heightM.toLocaleString('en-IN')} m` : ''}`, [place.district, place.state].filter(Boolean).join(', ')].join('. ');
</script>

<form class="search" role="search" onsubmit={(event) => (event.preventDefault(), point ? pickPoint() : found[0] && pick(found[0]))}>
	<label for="spot">Where are you going?</label>
	<input
		id="spot"
		type="search"
		bind:value={text}
		oninput={changed}
		placeholder="A hill, a village, a district, or coordinates"
		autocomplete="off"
		autocapitalize="words"
		spellcheck="false"
		enterkeyhint="search"
	/>
	<p class="hint">Telangana, Andhra Pradesh, Karnataka, Tamil Nadu, Maharashtra and Kerala. Spellings can be rough. A map link works too.</p>

	{#if point}
		<button type="button" class="result point" onclick={pickPoint}>
			<strong>{point.lat.toFixed(4)}, {point.lon.toFixed(4)}</strong>
			<span>Plan the night at these coordinates</span>
		</button>
	{:else if found.length}
		<ul aria-label="Places that match">
			{#each found as place (`${place.name}${place.at.lat}${place.at.lon}`)}
				<li>
					<button type="button" class="result" onclick={() => pick(place)}>
						<strong>{place.name}</strong>
						{#if place.alsoCalled}<em>also called {place.alsoCalled}</em>{/if}
						<span>{kindLine(place)}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="status" role="status">
		{#if failed}
			The place names did not load. Check your connection and try again.
		{:else if searching}
			Searching…
		{:else if asked && !found.length && !point}
			Nothing called “{asked}” on the map in these six states. Try another spelling or a nearby village, or paste coordinates or a map link.
		{/if}
	</p>
</form>

<style>
	.search {
		display: grid;
		gap: var(--space-2);
	}
	label {
		font: 600 var(--type-headline) / 1.3 var(--body);
	}
	input {
		min-height: 3.25rem;
		padding: 0 var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		font-size: var(--type-title-3);
	}
	input:focus {
		border-color: var(--accent);
		outline: none;
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
	.hint,
	.status {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	.status:empty {
		display: none;
	}
	ul {
		display: grid;
		margin: 0;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		list-style: none;
		overflow: hidden;
	}
	li + li {
		border-top: 1px solid var(--line-soft);
	}
	.result {
		display: grid;
		gap: 0.15rem;
		width: 100%;
		min-height: 3.25rem;
		padding: var(--space-3) var(--space-4);
		border: 0;
		background: none;
		text-align: left;
	}
	.result.point {
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.result:hover,
	.result:focus-visible {
		background: var(--elevated);
	}
	.result strong {
		font-weight: 600;
	}
	.result em {
		color: var(--text);
		font-style: normal;
		font-size: var(--type-subhead);
	}
	.result span {
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
</style>
