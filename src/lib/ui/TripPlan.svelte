<script lang="ts">
	import type { Mode } from '#lib/core/contracts.ts';
	import { trafficLinks } from '#lib/plan/traffic.ts';
	import { bestFrom, nightName } from '#lib/plan/words.ts';
	import type { FactorName, Recommendation } from '#lib/planner/types.ts';
	import { categoryName } from '#lib/planner/words.ts';
	import { clock } from '#lib/tonight/words.ts';

	type Props = {
		recommendation: Recommendation;
		mode: Mode;
		onApple: boolean;
		/** Copernicus's notice, shown wherever a horizon made from its heights is used. */
		horizonNotice: string | null;
	};
	let { recommendation: item, mode, onApple, horizonNotice }: Props = $props();

	const factorWords: Record<FactorName, string> = {
		darkness: 'Darkness',
		weather: 'Weather',
		travel: 'Getting there',
		horizon: 'The view',
		event: 'The event'
	};
	const knownWords = { measured: 'measured', modelled: 'worked out', forecast: 'forecast', typical: 'typical, not a forecast', unknown: 'not known' } as const;
	const usesHorizon = $derived(item.factors.some(({ name, known }) => name === 'horizon' && known === 'modelled'));
	const percent = (value: number) => `${Math.round(value * 100)}`;
	const destination = $derived(item.itinerary.find(({ liveTraffic }) => liveTraffic)?.liveTraffic ?? null);
	const links = $derived(destination ? trafficLinks(destination, mode, onApple) : null);
</script>

<p class="when">{nightName(item.night)}. {bestFrom(item)}.</p>
<p class="quiet">{categoryName[item.category]}</p>

<h3>Why go</h3>
<ul>
	{#each item.reasons as reason (reason)}<li>{reason}</li>{/each}
</ul>

{#if item.limitations.length}
	<h3>What could make it worse</h3>
	<ul>
		{#each item.limitations as limitation (limitation)}<li>{limitation}</li>{/each}
	</ul>
{/if}

<h3>How it adds up</h3>
<dl>
	{#each item.factors as factor (factor.name)}
		<div>
			<dt>{factorWords[factor.name]}</dt>
			<dd>{factor.sentence}</dd>
		</div>
	{/each}
</dl>

<h3>The plan</h3>
<ol class="steps">
	{#each item.itinerary as step (step.kind)}
		<li>
			{#if step.time}<span class="time">{clock(step.time)}</span>{/if}
			<div>
				<p class="step">{step.text}</p>
				{#if step.items.length}
					<ul>
						{#each step.items as line (line)}<li>{line}</li>{/each}
					</ul>
				{/if}
				{#if step.liveTraffic && links}
					<p class="links">
						<a class="btn" href={links.google} target="_blank" rel="noopener external">Check live traffic in Google Maps</a>
						{#if links.apple}<a class="text-button" href={links.apple} target="_blank" rel="noopener external">Directions in Apple Maps</a>{/if}
					</p>
					<p class="quiet small">The maps app starts from wherever you are. Cosmos sends it only this place.</p>
				{/if}
			</div>
		</li>
	{/each}
</ol>

{#if usesHorizon && horizonNotice}
	<p class="quiet small">Hills and the view: {horizonNotice}.</p>
{/if}

<details>
	<summary>Details</summary>
	<ul>
		<li>Score {percent(item.score.low)} to {percent(item.score.high)} out of 100, from the worst case to the best. Places are ranked by the low end.</li>
		{#each item.factors as factor (factor.name)}
			<li>
				{factorWords[factor.name]}: {percent(factor.range[0])} to {percent(factor.range[1])} out of 100, {knownWords[factor.known]}. Source: {factor.source}.
				{#each factor.details as line (line)}<br />{line}{/each}
			</li>
		{/each}
	</ul>
</details>

<style>
	.when {
		font: 500 var(--type-title-2) / 1.3 var(--body);
	}
	h3 {
		margin: 1.5rem 0 0.4rem;
	}
	ul {
		margin: 0;
		padding-left: 1.25rem;
	}
	li + li {
		margin-top: 0.3rem;
	}
	dl {
		margin: 0;
	}
	dl div {
		display: grid;
		grid-template-columns: minmax(6.5rem, 9rem) 1fr;
		gap: 1rem;
		padding: 0.55rem 0;
		border-bottom: 1px solid var(--line);
	}
	dt {
		color: var(--quiet);
	}
	dd {
		margin: 0;
		font-family: var(--body);
	}
	.steps {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.steps > li {
		display: grid;
		grid-template-columns: 5.5rem 1fr;
		gap: 0.75rem;
		padding: 0.75rem 0;
		border-bottom: 1px solid var(--line);
	}
	.steps > li > div {
		grid-column: 2;
	}
	.time {
		grid-column: 1;
		color: var(--quiet);
		font: 500 var(--type-callout) / 1.55 var(--numbers);
	}
	.step {
		font-weight: 500;
	}
	.steps ul {
		margin-top: 0.35rem;
		color: var(--quiet);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.25rem;
		margin-top: 0.9rem;
	}
	.small {
		margin-top: 0.5rem;
		font-size: var(--type-subhead);
	}
	details {
		margin-top: 1.5rem;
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
	details li {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	@media (max-width: 30rem) {
		.steps > li {
			grid-template-columns: 1fr;
			gap: 0.15rem;
		}
		.steps > li > div,
		.time {
			grid-column: 1;
		}
	}
</style>
