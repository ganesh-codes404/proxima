<script lang="ts">
	import type { Month } from '#lib/coming-up/calendar.ts';
	import { monthName, phaseSentence } from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import MoonFace from './MoonFace.svelte';

	let { month }: { month: Month } = $props();
	const marked = $derived(new Set(month.entries.filter(({ rating }) => rating !== 'skip').map(({ from }) => indiaDate(from))));
	const label = $derived(`The Moon on each night of ${monthName(month.id)}. ${phaseSentence(month.phases)}`);
</script>

<div class="strip" role="img" aria-label={label}>
	{#each month.moons as { date, lit, growing, over } (date)}
		<span class={{ over }}>
			<MoonFace {lit} {growing} />
			{#if marked.has(date)}<b>{Number(date.slice(8))}</b>{/if}
		</span>
	{/each}
</div>

<style>
	.strip {
		display: grid;
		grid-template-columns: repeat(31, 1fr);
		gap: 0.15rem 0;
		margin-bottom: 0.6rem;
	}
	/* Three rows on phones, so each Moon is big enough to read. */
	@media (max-width: 40rem) {
		.strip {
			grid-template-columns: repeat(11, 1fr);
		}
	}
	span {
		display: block;
		min-width: 0;
	}
	.over {
		opacity: 0.25;
	}
	b {
		display: flex;
		justify-content: center;
		font: 500 var(--type-caption-1) var(--numbers);
		line-height: 1.5;
	}
</style>
