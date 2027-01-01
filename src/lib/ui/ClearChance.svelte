<script lang="ts">
	import { chanceWords, windowWords, type Chance } from '#lib/tonight/chances.ts';

	// The chance of a clear sky, as "8 in 10", with the hours it is for and what it rests on. Never a promise.
	type Props = { chance: Chance; compact?: boolean };
	let { chance, compact = false }: Props = $props();

	const words = $derived(chanceWords(chance));
</script>

<div class={['chance', { compact }]}>
	<p class="odds"><span class="serif">{words.odds}</span> <span class="label">{words.label}, {windowWords[chance.window].hours}</span></p>
	{#if !compact}<p class="note">{words.note}</p>{/if}
</div>

<style>
	.chance {
		display: grid;
		gap: var(--space-1);
	}
	.odds {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2);
	}
	.odds .serif {
		font-size: var(--type-serif-card);
		line-height: 1;
	}
	.label {
		color: var(--text);
		font-weight: 500;
	}
	.note {
		max-width: var(--measure);
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.compact .label {
		color: var(--quiet);
		font-weight: 400;
		font-size: var(--type-subhead);
	}
</style>
