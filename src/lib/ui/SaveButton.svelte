<script lang="ts">
	import { tap } from '#lib/app.ts';
	import { isKept, toggleKept, type Kept } from '#lib/keep/store.svelte.ts';

	// Keeps a place or an event in Saved, on this device. Over a photo it is a round button; elsewhere it carries its word.
	type Props = { item: Omit<Kept, 'keptAt'>; over?: boolean; labelled?: boolean };
	let { item, over = false, labelled = false }: Props = $props();

	const saved = $derived(isKept(item.kind, item.id));
	let pulse = $state(false);

	function toggle(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		tap();
		pulse = toggleKept(item);
	}
</script>

<button
	type="button"
	class={['save', { over, labelled, saved, pulse }]}
	aria-pressed={saved}
	aria-label={labelled ? undefined : saved ? `Saved: ${item.name}. Remove from Saved` : `Save ${item.name}`}
	onclick={toggle}
	onanimationend={() => (pulse = false)}
>
	<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.8L6 20V5a1 1 0 0 1 1-1Z" /></svg>
	{#if labelled}<span>{saved ? 'Saved' : 'Save'}</span>{/if}
</button>

<style>
	.save {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-width: 2.75rem;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		border-radius: var(--round);
		background: none;
		color: var(--text);
		font: 500 var(--type-subhead) / 1 var(--sans);
	}
	.labelled {
		padding: 0 1rem 0 0.8rem;
		box-shadow: inset 0 0 0 1px var(--line);
	}
	.over {
		width: 2.5rem;
		min-width: 0;
		height: 2.5rem;
		min-height: 0;
		background: rgb(8 13 24 / 0.5);
		color: #e9edf5;
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
	}
	svg {
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linejoin: round;
		transition: fill 0.2s var(--ease);
	}
	.saved svg {
		fill: currentColor;
	}
	.saved:not(.over) {
		color: var(--accent);
	}
	.pulse svg {
		animation: pop 0.35s var(--spring);
	}
	@keyframes pop {
		50% {
			scale: 1.25;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pulse svg {
			animation: none;
		}
	}
</style>
