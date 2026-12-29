<script lang="ts">
	import { categoryAbout, emptyGroup, bestFrom, nightName } from '#lib/plan/words.ts';
	import { PLAN_RULES } from '#lib/planner/rules.ts';
	import type { Category, Exclusion, Plan } from '#lib/planner/types.ts';
	import { categoryName } from '#lib/planner/words.ts';

	type Props = {
		plan: Extract<Plan, { ok: true }>;
		/** The address of each place's own page, carrying the choices. */
		linkTo: (id: string) => string;
		longest: number;
		chosen: string | null;
		onchoose: (id: string) => void;
	};
	let { plan, linkTo, longest, chosen, onchoose }: Props = $props();

	const CATEGORIES: Category[] = ['quick-escape', 'worth-the-drive', 'destination-experience'];
	const groups = $derived(CATEGORIES.map((category) => ({ category, items: plan.recommendations.filter((r) => r.category === category) })));
	/** Numbered in the order shown, as on the map. */
	const numbers = $derived(new Map(plan.recommendations.map(({ destinationId }, i) => [destinationId, i + 1])));

	/** One entry per place. Nights with the same reason are told once. */
	const whyNot = $derived.by(() => {
		const byPlace = new Map<string, { name: string; lines: Exclusion[] }>();
		for (const exclusion of plan.whyNot) {
			const entry = byPlace.get(exclusion.destinationId) ?? { name: exclusion.name, lines: [] };
			entry.lines.push(exclusion);
			byPlace.set(exclusion.destinationId, entry);
		}
		return [...byPlace].map(([id, { name, lines }]) => {
			const reasons = new Set(lines.map(({ reason }) => reason));
			const told = reasons.size === 1 ? [{ night: undefined, reason: lines[0]!.reason }] : lines;
			return { id, name, told };
		});
	});
	const travelSentence = (factors: (typeof plan.recommendations)[number]['factors']) => factors.find(({ name }) => name === 'travel')?.sentence ?? '';
</script>

{#each groups as { category, items } (category)}
	<section class="group" aria-labelledby="group-{category}">
		<h2 id="group-{category}">{categoryName[category]}</h2>
		<p class="quiet about">{categoryAbout[category]}</p>
		{#if items.length}
			<ol>
				{#each items as item (item.destinationId)}
					<li id="plan-{item.destinationId}" class={{ chosen: chosen === item.destinationId }}>
						<span class="number" aria-hidden="true">{numbers.get(item.destinationId)}</span>
						<div>
							<h3><a href={linkTo(item.destinationId)}>{item.name}</a></h3>
							<p class="when">{nightName(item.night)}. {bestFrom(item)}.</p>
							<p>{travelSentence(item.factors)}</p>
							<p class="reasons">{item.reasons.join('. ')}.</p>
							{#if item.limitations.length}
								<ul class="limits" aria-label="What could make it worse">
									{#each item.limitations as limitation (limitation)}<li>{limitation}</li>{/each}
								</ul>
							{/if}
							<button type="button" class="text-button" aria-pressed={chosen === item.destinationId} onclick={() => onchoose(item.destinationId)}>
								Show on the map<span class="unseen">: {item.name}</span>
							</button>
						</div>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="empty">{emptyGroup(category, longest, PLAN_RULES.rank.quickUpTo, PLAN_RULES.travel.stayFrom)}</p>
		{/if}
	</section>
{/each}

{#if whyNot.length}
	<details class="why-not">
		<summary>Why not other places? ({whyNot.length})</summary>
		<ul>
			{#each whyNot as { id, name, told } (id)}
				<li>
					<a href={linkTo(id)}>{name}</a>
					<ul>
						{#each told as { night, reason }, i (i)}<li>{night ? `${nightName(night)}: ${reason}` : reason}</li>{/each}
					</ul>
				</li>
			{/each}
		</ul>
	</details>
{/if}

<details class="details">
	<summary>Details</summary>
	<ul>
		{#each plan.details as line (line)}<li>{line}</li>{/each}
	</ul>
</details>

<style>
	.group {
		margin-top: 2.25rem;
	}
	h2 {
		font-size: var(--type-large-title);
	}
	.about {
		margin-top: 0.35rem;
	}
	ol {
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}
	ol > li {
		display: flex;
		gap: 0.9rem;
		padding: 1.1rem 0 0.6rem;
		border-bottom: 1px solid var(--line);
	}
	ol > li.chosen {
		box-shadow: -0.75rem 0 0 var(--ground), -0.95rem 0 0 var(--accent);
	}
	ol > li > div {
		min-width: 0;
	}
	h3 {
		font: 600 var(--type-title-3) / 1.3 var(--body);
	}
	h3 a {
		display: inline-block;
		padding-block: 0.2rem;
	}
	.number {
		flex: none;
		min-width: 1.5rem;
		color: var(--quiet);
		font: 500 var(--type-callout) / 2 var(--numbers);
		text-align: right;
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
	ol button[aria-pressed='true'] {
		color: var(--text);
		text-decoration-color: var(--accent);
		text-decoration-thickness: 3px;
	}
	.empty {
		margin-top: 0.75rem;
		padding: 0.9rem 0;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
		color: var(--quiet);
	}
	details {
		margin-top: 2rem;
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
	details ul {
		margin: 0.25rem 0 0.75rem;
		padding-left: 1.25rem;
	}
	details li + li {
		margin-top: 0.4rem;
	}
	details ul ul {
		color: var(--quiet);
	}
	.details li {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
</style>
