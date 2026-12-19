<script lang="ts">
	import type { Month } from '#lib/coming-up/calendar.ts';
	import { monthName, phaseSentence } from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import { litPath } from './moon.ts';

	let { month }: { month: Month } = $props();
	const marked = $derived(new Set(month.entries.filter(({ rating }) => rating !== 'skip').map(({ from }) => indiaDate(from))));
	const label = $derived(`The Moon on each night of ${monthName(month.id)}. ${phaseSentence(month.phases)}`);
</script>

<div class="strip" role="img" aria-label={label}>
	{#each month.moons as { date, lit, growing, over } (date)}
		<span class={{ over }}>
			<svg viewBox="-10 -10 20 20" aria-hidden="true">
				<circle r="8.5" fill="#202a4e" />
				{#if lit > 0.02}<path d={litPath(8.5, lit)} fill="#f4efe4" transform={growing ? undefined : 'scale(-1 1)'} />{/if}
			</svg>
			{#if marked.has(date)}<b>{Number(date.slice(8))}</b>{/if}
		</span>
	{/each}
</div>

<style>
	.strip {
		display: grid;
		grid-template-columns: repeat(31, 1fr);
		margin-bottom: 0.5rem;
	}
	/* Two rows on phones, so each Moon is big enough to read. */
	@media (max-width: 40rem) {
		.strip {
			grid-template-columns: repeat(16, 1fr);
		}
	}
	span {
		display: block;
		min-width: 0;
	}
	.over {
		opacity: 0.25;
	}
	svg {
		display: block;
		width: 100%;
	}
	b {
		display: flex;
		justify-content: center;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.5;
	}
</style>
