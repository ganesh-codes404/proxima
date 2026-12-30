<script lang="ts">
	import type { Origin, Region } from '#lib/core/contracts.ts';
	import { START_KM_NOTE } from '#lib/plan/words.ts';
	import { nearestOrigin, PLAN_FROM_KM, planningRegions } from '#lib/regions/regions.ts';

	type Props = { region: Region; origin: Origin | null; onchoose: (regionId: string, originId: string) => void };
	let { region, origin, onchoose }: Props = $props();

	let dialog: HTMLDialogElement;
	let text = $state('');
	let message = $state('');
	let locating = $state(false);

	const plain = (words: string) => words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
	const sorted = $derived(region.origins.toSorted((a, b) => a.name.localeCompare(b.name, 'en-IN')));
	const found = $derived.by(() => {
		const wanted = plain(text);
		if (!wanted) return sorted;
		const starts = sorted.filter(({ name }) => plain(name).startsWith(wanted));
		return [...starts, ...sorted.filter((o) => !starts.includes(o) && plain(o.name).includes(wanted))];
	});

	function open() {
		text = message = '';
		dialog.showModal();
	}
	function choose(regionId: string, originId: string) {
		dialog.close();
		onchoose(regionId, originId);
	}
	// The exact position is used here, on the device, to pick a starting neighbourhood. It is not kept or sent.
	function locate() {
		message = '';
		if (!navigator.geolocation) {
			message = 'This browser cannot share a location. Choose a neighbourhood from the list instead.';
			return;
		}
		locating = true;
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				locating = false;
				const nearest = nearestOrigin({ lat: coords.latitude, lon: coords.longitude }, planningRegions());
				if (nearest) choose(nearest.region.id, nearest.origin.id);
				else message = `You seem to be more than ${PLAN_FROM_KM} km from every starting neighbourhood Cosmos knows. Choose the nearest one from the list.`;
			},
			() => {
				locating = false;
				message = 'Your location is not available. Choose a neighbourhood from the list instead.';
			},
			{ maximumAge: 600_000, timeout: 10_000 }
		);
	}
</script>

<button type="button" class={['choice', { none: !origin }]} onclick={open} aria-haspopup="dialog">
	<span>Where do you start?</span>
	<strong>{origin ? origin.name : 'Choose your neighbourhood'}</strong>
</button>

<dialog bind:this={dialog} aria-labelledby="pick-start">
	<form method="dialog">
		<h2 id="pick-start">Where do you start?</h2>
		<button class="text-button">Close</button>
	</form>
	<button type="button" class="text-button" onclick={locate} disabled={locating}>
		{locating ? 'Finding the nearest neighbourhood…' : 'Use my location'}
	</button>
	<p class="note">{START_KM_NOTE}</p>
	<input type="search" bind:value={text} placeholder="Search {region.origins.length} neighbourhoods in {region.name}" aria-label="Search neighbourhoods" autocomplete="off" />
	<p class="message" role="status">
		{#if message}{message}{:else if text.trim() && !found.length}No neighbourhood matches "{text.trim()}". Try a larger area nearby.{/if}
	</p>
	<ul>
		{#each found as item (item.id)}
			<li>
				<button type="button" onclick={() => choose(region.id, item.id)} aria-current={item.id === origin?.id ? 'true' : undefined}>{item.name}</button>
			</li>
		{/each}
	</ul>
</dialog>

<style>
	.choice {
		display: grid;
		justify-items: start;
		gap: 0.1rem;
		width: 100%;
		min-height: 3.5rem;
		padding: 0.55rem 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
		text-align: left;
	}
	.choice span {
		color: var(--text);
		font-weight: 600;
	}
	.choice strong {
		font-size: var(--type-title-3);
	}
	/* Before anything is chosen, this is the one thing to do. */
	.choice.none {
		border-color: var(--accent);
		background: var(--accent);
	}
	.choice.none,
	.choice.none span,
	.choice.none strong {
		color: var(--on-accent);
	}
	.choice strong {
		color: var(--accent-ink);
		font-weight: 600;
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.22em;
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
	}
	dialog::backdrop {
		background: rgb(7 9 16 / 0.8);
	}
	form {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 0.5rem;
	}
	h2 {
		font-size: var(--type-title-1);
	}
	.note,
	.message {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.message:empty {
		display: none;
	}
	.message {
		margin-top: 0.5rem;
	}
	input {
		width: 100%;
		min-height: 2.75rem;
		margin-top: 1rem;
		padding: 0 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		background: var(--ground);
	}
	ul {
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}
	li button {
		width: 100%;
		min-height: 2.75rem;
		padding: 0 0.25rem;
		border: 0;
		border-bottom: 1px solid var(--line-soft);
		background: none;
		text-align: left;
	}
	li button[aria-current] {
		color: var(--accent-ink);
		font-weight: 600;
	}
	li button:hover {
		background: var(--accent-soft);
	}
</style>
