<script lang="ts">
	import type { Mode } from '#lib/core/contracts.ts';
	import { bestFrom, nightName } from '#lib/plan/words.ts';
	import type { Exclusion, Recommendation } from '#lib/planner/types.ts';
	import { phrases } from '#lib/planner/words.ts';
	import StarMeter from './StarMeter.svelte';
	import TripPlan from './TripPlan.svelte';

	// One area or spot from planOpen: its best night, or why it has none. It has no page of its own, because it is
	// not a place anyone has checked, so the whole plan opens here. What Cosmos cannot vouch for is said at the top,
	// and restricted land nearby is never folded away (docs/decisions.md, Phase 11).

	type Props = {
		id: string;
		kind: 'area' | 'spot';
		name: string;
		/** The letter on the map, for an area. */
		label: string | null;
		item: Recommendation | null;
		/** Restricted land the map marks nearby, in words. */
		cautions: string[];
		/** Why it has no night, when item is null. */
		reasons: Exclusion[];
		chosen: boolean;
		onchoose: (id: string) => void;
		mode: Mode;
		onApple: boolean;
	};
	let { id, kind, name, label, item, cautions, reasons, chosen, onchoose, mode, onApple }: Props = $props();

	const unchecked = $derived(kind === 'area' ? phrases.areaUnchecked : phrases.spotUnchecked);
	const travel = $derived(item?.factors.find(({ name }) => name === 'travel')?.sentence ?? '');
	const darkness = $derived(item?.factors.find(({ name }) => name === 'darkness') ?? null);
	/** Said in full on the card: cautions, and that a spot's route is not checked for night closures. */
	const mustSay = $derived(item ? [...cautions, ...item.limitations.filter((line) => line === phrases.spotRoute)] : []);
	const more = $derived(item ? item.limitations.filter((line) => line !== unchecked && !mustSay.includes(line)) : []);
	/** Nights with the same reason are told once. */
	const told = $derived.by(() => {
		const unique = new Set(reasons.map(({ reason }) => reason));
		return unique.size === 1 ? [reasons[0]!.reason] : reasons.map(({ night, reason }) => (night ? `${nightName(night)}: ${reason}` : reason));
	});
</script>

<li id="plan-{id}" class={['card', { chosen }]}>
	<div class="top">
		{#if label}<span class="label" aria-hidden="true">{label}</span>{/if}
		<h3>{name}</h3>
	</div>
	<p class="trust">{unchecked}</p>
	{#if item}
		<p class="night" aria-hidden="true">{nightName(item.night).split(',')[0]}</p>
		<p class="when">{nightName(item.night)}. {bestFrom(item)}.</p>
		<p class="travel">{travel}</p>
		{#if darkness}<StarMeter range={darkness.range} known={darkness.known !== 'unknown'} />{/if}
		{#if mustSay.length}
			<ul class="must" aria-label="Take care">
				{#each mustSay as line (line)}<li>{line}</li>{/each}
			</ul>
		{/if}
		{#if item.reasons.length}<p class="reasons">{item.reasons.join('. ')}.</p>{/if}
		{#if more.length}
			<details class="more">
				<summary>{more.length === 1 ? 'One more thing to know' : `${more.length} more things to know`}<span class="unseen">, {name}</span></summary>
				<ul aria-label="What could make it worse">
					{#each more as line (line)}<li>{line}</li>{/each}
				</ul>
			</details>
		{/if}
		<details class="plan">
			<summary>The plan for {nightName(item.night)}<span class="unseen">, {name}</span></summary>
			<TripPlan recommendation={item} {mode} {onApple} horizonNotice={null} />
		</details>
	{:else}
		<p class="night none">No night</p>
		<ul class="must">
			{#each told as line (line)}<li>{line}</li>{/each}
		</ul>
	{/if}
	<button type="button" class="text-button" aria-pressed={chosen} onclick={() => onchoose(id)}>
		Show on the map<span class="unseen">: {name}</span>
	</button>
</li>

<style>
	.card {
		display: grid;
		justify-items: start;
		gap: 0.5rem;
		padding: 1.4rem 0 0.5rem;
		border-bottom: 1px solid var(--line);
	}
	.card.chosen {
		box-shadow: -0.75rem 0 0 var(--ground), -0.95rem 0 0 var(--accent);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	h3 {
		font: 600 var(--type-title-3) / 1.25 var(--body);
	}
	/* Outlined, not filled like a checked place's number: nothing here has been checked. */
	.label {
		flex: none;
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 1.5px dashed var(--quiet);
		border-radius: var(--radius-s);
		font: 600 var(--type-title-3) / 1 var(--display);
	}
	.night {
		margin-top: 0.4rem;
		font: 700 clamp(2.25rem, 1.8rem + 2vw, 3rem) / 1 var(--display);
		letter-spacing: -0.035em;
	}
	.night.none {
		color: var(--faint);
	}
	.when {
		font-family: var(--body);
		font-weight: 500;
	}
	.travel,
	.reasons {
		color: var(--quiet);
	}
	.must {
		margin: 0.2rem 0 0;
		padding-left: 1.1rem;
		color: var(--sodium);
	}
	details {
		justify-self: stretch;
		border-top: 1px solid var(--line);
	}
	details ul {
		margin: 0 0 0.75rem;
		padding-left: 1.1rem;
		color: var(--quiet);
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
