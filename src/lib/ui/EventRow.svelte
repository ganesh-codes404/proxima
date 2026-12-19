<script lang="ts">
	import type { Entry } from '#lib/coming-up/calendar.ts';
	import * as words from '#lib/coming-up/words.ts';

	let { entry, town }: { entry: Entry; town: string } = $props();
	const { event, rating, from } = $derived(entry);
	const usual = $derived(words.usualSky(entry));
	const source = $derived(words.sourceOf(event));
	// Tonight's forecast covers seven nights.
	const isSoon = $derived(from.getTime() - Date.now() < 6 * 86_400_000);
</script>

<article class={rating}>
	<h3>{words.eventName(event)}</h3>
	<p class="rating">{words.ratingWord[rating]}</p>
	<p class="when">{words.whenToLook(entry)}</p>
	<p>{words.whatToExpect(entry, town).join(' ')}</p>
	{#if event.kind === 'solar-eclipse' && event.seen}
		<p class="warning" role="note">
			<strong>Protect your eyes.</strong>
			{words.EYE_SAFETY} <a href="https://science.nasa.gov/eclipses/safety/">How to watch safely</a>
		</p>
	{/if}
	{#if rating !== 'skip' || (usual && entry.clearPct! < 30)}
		<p class="quiet">
			{usual}
			{#if isSoon}<a href="/">Check the forecast on Tonight</a>{:else if rating !== 'skip'}It is too early for a forecast.{/if}
		</p>
	{/if}
	<p class="links">
		<a href={source.url}>{source.text}</a>
	</p>
</article>

<style>
	h3 {
		font-size: 1.25rem;
	}
	article {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.15rem 1rem;
		margin-top: 1.5rem;
	}
	article > :not(h3, .rating) {
		grid-column: 1 / -1;
	}
	.rating {
		align-self: baseline;
		font-weight: 600;
	}
	.skip h3,
	.skip .rating {
		color: var(--quiet);
		font-weight: 400;
	}
	.when {
		font-variant-numeric: tabular-nums;
	}
	.warning {
		margin: 0.5rem 0;
		padding-left: 1rem;
		border-left: 3px solid #e58b73;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
	}
	.links a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
	}
</style>
