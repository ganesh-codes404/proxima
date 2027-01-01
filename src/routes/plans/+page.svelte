<script lang="ts">
	import { nightOf } from '#lib/core/night.ts';
	import { keep, plansBy, type Plan } from '#lib/keep/store.svelte.ts';
	import { clock, fullDate, weekday } from '#lib/tonight/words.ts';
	import { place } from '#lib/ui/place.svelte.ts';

	// Plans: the nights out a person has planned, soonest first, kept on this device. Past nights stay below, folded.

	const today = $derived(place.now ? nightOf(place.now) : null);
	const lists = $derived(today ? plansBy(today) : { coming: [], past: [] });
	const daysTo = (date: string) => (today ? Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : 0);
	const whenWords = (plan: Plan) => {
		const days = daysTo(plan.date);
		return days === 0 ? 'Tonight' : days === 1 ? 'Tomorrow night' : days < 7 ? `${weekday(plan.date)} night` : fullDate(plan.date);
	};
</script>

<svelte:head><title>Plans | Cosmos</title></svelte:head>

<main class="page">
	<header class="intro">
		<div>
			<h1>Plans</h1>
			<p class="lede">Your nights under the stars, kept on this device.</p>
		</div>
		<a class="btn" href="/plans/new">Plan a night</a>
	</header>

	{#if !keep.ready || !today}
		<div class="loading-block" style:height="12rem" aria-hidden="true"></div>
	{:else if !lists.coming.length && !lists.past.length}
		<section class="empty">
			<h2>No plans yet</h2>
			<p>Choose a dark place and a night, and Cosmos turns it into a plan: when the sky is best, when to arrive, and what to look for.</p>
			<div class="actions">
				<a class="btn" href="/explore">Find a dark place</a>
				<a class="btn quiet-btn" href="/events">See what is coming up</a>
			</div>
		</section>
	{:else}
		{#if lists.coming.length}
			<ol class="plans">
				{#each lists.coming as plan (plan.id)}
					<li>
						<a href="/plans/view#id={plan.id}" class="plan">
							<div class="picture stays-dark">{#if plan.place.photo}<img src={plan.place.photo} alt="" loading="lazy" />{/if}</div>
							<div class="words">
								<p class="when">{whenWords(plan)}</p>
								<h2 class="serif">{plan.place.name}</h2>
								{#if plan.event}<p class="quiet">For the {plan.event.name}</p>{/if}
								<p class="quiet tabular">{plan.best ? `Best ${clock(new Date(plan.best.from))} to ${clock(new Date(plan.best.until))}` : 'No long dark stretch that night'}</p>
							</div>
						</a>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="quiet">No plans for the nights ahead. <a href="/plans/new">Plan one</a>.</p>
		{/if}

		{#if lists.past.length}
			<details class="fold">
				<summary><span>Past nights<small>{lists.past.length === 1 ? 'One plan' : `${lists.past.length} plans`}</small></span></summary>
				<ul class="inside past">
					{#each lists.past as plan (plan.id)}
						<li><a href="/plans/view#id={plan.id}">{plan.place.name}</a> <span class="quiet">{fullDate(plan.date)}</span></li>
					{/each}
				</ul>
			</details>
		{/if}
	{/if}
</main>

<style>
	main {
		display: grid;
		gap: var(--space-7);
		align-content: start;
		padding-top: calc(5.5rem + env(safe-area-inset-top));
	}
	.intro {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: var(--space-4);
	}
	.lede {
		margin-top: var(--space-2);
		color: var(--quiet);
		font-size: var(--type-title-3);
	}
	.empty {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
		max-width: 36rem;
		padding: var(--space-6);
		border: 1px dashed var(--line);
		border-radius: var(--radius-l);
	}
	.empty h2 {
		font-size: var(--type-serif-card);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.plans {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
		gap: var(--space-5);
		padding: 0;
		list-style: none;
	}
	.plan {
		display: grid;
		gap: var(--space-3);
		color: var(--text);
		text-decoration: none;
	}
	.picture {
		overflow: hidden;
		aspect-ratio: 16 / 10;
		border-radius: var(--radius-m);
		background:
			radial-gradient(120% 70% at 50% 120%, #1d2c46 0%, transparent 60%),
			linear-gradient(180deg, #0b1220, #121d31);
	}
	.picture img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.words {
		display: grid;
		gap: 0.2rem;
	}
	.when {
		color: var(--accent);
		font-weight: 600;
	}
	.plan h2 {
		font-size: var(--type-serif-card);
		line-height: 1.05;
	}
	.plan:hover h2 {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.15em;
	}
	.past {
		padding-left: 0 !important;
		list-style: none;
	}
</style>
