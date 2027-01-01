<script lang="ts">
	import type { City } from '#content/cities.ts';
	import majorCities from '#content/major-cities.json' with { type: 'json' };
	import { loadTowns, nearestTown, searchTowns, type Town } from '#lib/towns.ts';

	let { city, onchoose }: { city: City; onchoose: (city: City) => void } = $props();

	let dialog: HTMLDialogElement;
	let towns = $state.raw<Town[]>([]);
	let text = $state('');
	let message = $state('');
	let locating = $state(false);
	// Until something is typed: the 63 major cities of the six states Cosmos maps, by state, from GeoNames.
	const cities = (majorCities as unknown as { cities: (City & { formerName?: string })[] }).cities.toSorted((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name));
	const found = $derived(text.trim() ? searchTowns(towns, text) : cities);

	async function open() {
		text = message = '';
		dialog.showModal();
		await load();
	}
	async function load() {
		if (towns.length) return true;
		try {
			towns = await loadTowns();
			return true;
		} catch {
			message = 'The list of towns did not load. Check your connection and try again.';
			return false;
		}
	}
	function choose(chosen: City) {
		dialog.close();
		onchoose(chosen);
	}
	// The exact position is used here, on the device, to pick a town. It is not kept or sent.
	function locate() {
		message = '';
		if (!navigator.geolocation) {
			message = 'This browser cannot share a location. Search for your town instead.';
			return;
		}
		locating = true;
		navigator.geolocation.getCurrentPosition(
			async ({ coords }) => {
				const loaded = await load();
				locating = false;
				if (!loaded) return;
				const town = nearestTown(towns, { lat: coords.latitude, lon: coords.longitude });
				if (town) choose(town);
				else message = 'Cosmos only covers India for now. Search for an Indian town instead.';
			},
			() => {
				locating = false;
				message = 'Your location is not available. Search for your town instead.';
			},
			{ maximumAge: 600_000, timeout: 10_000 }
		);
	}
</script>

<button type="button" class="town" onclick={open} aria-haspopup="dialog" aria-label="{city.name}. Change where you start">
	<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></svg>
	<span>{city.name}</span>
	<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
</button>

<dialog bind:this={dialog} aria-labelledby="pick-city">
	<form method="dialog">
		<h2 id="pick-city">Where do you start from?</h2>
		<button class="text-button">Close</button>
	</form>
	<input type="search" bind:value={text} placeholder="Search for a town or city" aria-label="Search for a town or city" autocomplete="off" />
	{#if !text.trim()}<p class="list-name">Major cities in the six states</p>{/if}
	<p class="message" role="status">
		{#if message}{message}{:else if text.trim() && towns.length && !found.length}No town matches "{text.trim()}". Try a larger town nearby.{/if}
	</p>
	<ul>
		{#each found as town (town.id)}
			<li><button type="button" onclick={() => choose({ id: town.id, name: town.name, state: town.state, at: town.at })}>{town.name} <span>{town.state}</span></button></li>
		{/each}
	</ul>
	<button type="button" class="text-button" onclick={locate} disabled={locating}>
		{locating ? 'Finding your town…' : 'Use my location'}
	</button>
	<p class="note">Your exact location stays on this device. Cosmos only uses it to pick the nearest town.</p>
</dialog>

<style>
	.town {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 2.5rem;
		max-width: 12rem;
		padding: 0 0.7rem 0 0.6rem;
		border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
		border-radius: var(--round);
		background: none;
		color: inherit;
		font: 500 var(--type-subhead) / 1 var(--sans);
	}
	.town span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.town svg {
		flex: none;
		width: 1.05rem;
		height: 1.05rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.town .chevron {
		width: 0.9rem;
		opacity: 0.7;
	}
	.town:hover {
		border-color: color-mix(in srgb, currentColor 45%, transparent);
	}
	dialog {
		width: min(28rem, calc(100vw - 1.5rem));
		max-height: 85svh;
		margin: calc(4svh + env(safe-area-inset-top)) auto auto;
		padding: 1.25rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-l);
		background: var(--raised);
		color: var(--text);
		text-shadow: none;
	}
	dialog::backdrop {
		background: rgb(8 13 24 / 0.72);
	}
	form {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	h2 {
		font-size: var(--type-large-title);
	}
	input {
		width: 100%;
		min-height: 3rem;
		margin-top: 0.5rem;
		padding: 0 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--round);
		background: var(--ground);
	}
	input::placeholder {
		color: var(--quiet);
	}
	.list-name {
		margin-top: var(--space-4);
		color: var(--quiet);
		font-size: var(--type-footnote);
	}
	ul {
		max-height: 50svh;
		overflow-y: auto;
		margin: 0.25rem 0 0.5rem;
		padding: 0;
		list-style: none;
	}
	li button {
		width: 100%;
		min-height: 3rem;
		padding: 0.5rem 0;
		border: 0;
		border-bottom: 1px solid var(--line);
		background: none;
		text-align: left;
	}
	li span,
	.note {
		color: var(--quiet);
	}
	.message:not(:empty) {
		margin-top: 0.75rem;
	}
	.note {
		font-size: var(--type-subhead);
	}
</style>
