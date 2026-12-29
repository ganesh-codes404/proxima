<script lang="ts">
	import type { Mode } from '#lib/core/contracts.ts';
	import { bestFrom, nightName } from '#lib/plan/words.ts';
	import type { Exclusion, Recommendation } from '#lib/planner/types.ts';
	import TripPlan from './TripPlan.svelte';

	// One area or spot from planOpen: its best night, or why it has none. It has no page of its own, because it is
	// not a place anyone has checked, so the whole plan opens here.

	type Props = {
		id: string;
		name: string;
		/** The letter on the map, for an area. */
		label: string | null;
		item: Recommendation | null;
		/** Why it has no night, when item is null. */
		reasons: Exclusion[];
		chosen: boolean;
		onchoose: (id: string) => void;
		mode: Mode;
		onApple: boolean;
	};
	let { id, name, label, item, reasons, chosen, onchoose, mode, onApple }: Props = $props();

	const travel = $derived(item?.factors.find(({ name }) => name === 'travel')?.sentence ?? '');
	/** Nights with the same reason are told once. */
	const told = $derived.by(() => {
		const unique = new Set(reasons.map(({ reason }) => reason));
		return unique.size === 1 ? [reasons[0]!.reason] : reasons.map(({ night, reason }) => (night ? `${nightName(night)}: ${reason}` : reason));
	});
</script>

<li id="plan-{id}" class={["card", { chosen }]}>
	{#if label}<span class="label" aria-hidden="true">{label}</span>{/if}
	<div>
		<h3>{name}</h3>
		{#if item}
			<p class="when">{nightName(item.night)}. {bestFrom(item)}.</p>
			<p>{travel}</p>
			<p class="reasons">{item.reasons.join('. ')}.</p>
			{#if item.limitations.length}
				<ul class="limits" aria-label="What could make it worse">
					{#each item.limitations as limitation (limitation)}<li>{limitation}</li>{/each}
				</ul>
			{/if}
			<details>
				<summary>The plan for {nightName(item.night)}<span class="unseen">, {name}</span></summary>
				<TripPlan recommendation={item} {mode} {onApple} horizonNotice={null} />
			</details>
		{:else}
			<p class="when">No night that works</p>
			<ul class="limits">
				{#each told as line (line)}<li>{line}</li>{/each}
			</ul>
		{/if}
		<button type="button" class="text-button" aria-pressed={chosen} onclick={() => onchoose(id)}>
			Show on the map<span class="unseen">: {name}</span>
		</button>
	</div>
</li>

<style>
	.card {
		display: flex;
		gap: 0.9rem;
		padding: 1.1rem 0 0.6rem;
		border-bottom: 1px solid var(--line);
	}
	.card.chosen {
		box-shadow: -0.75rem 0 0 var(--ground), -0.95rem 0 0 var(--accent);
	}
	.card > div {
		min-width: 0;
	}
	h3 {
		font: 600 1.25rem/1.3 var(--body);
	}
	/* Outlined, not filled like a checked place's number: nothing here has been checked. */
	.label {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		border: 2px dashed var(--text);
		font: 500 0.9375rem/1 var(--numbers);
	}
	.when {
		margin: 0.15rem 0 0.35rem;
		font-family: var(--body);
		font-weight: 500;
	}
	.reasons {
		margin-top: 0.35rem;
	}
	.limits {
		margin: 0.4rem 0 0;
		padding-left: 1.1rem;
		color: var(--quiet);
	}
	details {
		margin-top: 0.6rem;
		border-top: 1px solid var(--line);
	}
	summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--accent-ink);
		font-weight: 500;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		color: var(--text);
		text-decoration-color: var(--accent);
		text-decoration-thickness: 3px;
	}
</style>
