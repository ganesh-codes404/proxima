<script lang="ts">
	import { cities, type City } from '#content/cities.ts';
	import { loadTowns, nearestTown, searchTowns, type Town } from '#lib/towns.ts';

	let { city, onchoose }: { city: City; onchoose: (city: City) => void } = $props();

	let dialog: HTMLDialogElement;
	let towns = $state.raw<Town[]>([]);
	let text = $state('');
	let message = $state('');
	let locating = $state(false);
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

<button type="button" class="text-button town" onclick={open} aria-haspopup="dialog" aria-label="{city.name}. Change city">{city.name}</button>

<dialog bind:this={dialog} aria-labelledby="pick-city">
	<form method="dialog">
		<h2 id="pick-city">Where are you?</h2>
		<button class="text-button">Close</button>
	</form>
	<input type="search" bind:value={text} placeholder="Search for a town or city" aria-label="Search for a town or city" autocomplete="off" />
	<p class="message" role="status">
		{#if message}{message}{:else if text.trim() && towns.length && !found.length}No town matches "{text.trim()}". Try a larger town nearby.{/if}
	</p>
	<ul>
		{#each found as town (town.id)}
			<li><button type="button" onclick={() => choose(town)}>{town.name} <span>{town.state}</span></button></li>
		{/each}
	</ul>
	<button type="button" class="text-button" onclick={locate} disabled={locating}>
		{locating ? 'Finding your town…' : 'Use my location'}
	</button>
	<p class="note">Your exact location stays on this device. Cosmos only uses it to pick the nearest town.</p>
</dialog>

<style>
	.town {
		min-width: 2.75rem;
		text-align: right;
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
		background: rgb(7 9 16 / 0.8);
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
		border: 1px solid var(--quiet);
		border-radius: var(--radius-s);
		background: var(--ground);
	}
	input::placeholder {
		color: var(--quiet);
	}
	ul {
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
