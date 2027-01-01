<script lang="ts">
	import { nightOf } from '#lib/core/night.ts';
	import { forgetRecent, keep, plansBy, toggleKept, type Kept } from '#lib/keep/store.svelte.ts';
	import { fullDate } from '#lib/tonight/words.ts';
	import { place } from '#lib/ui/place.svelte.ts';

	// Saved: the places and events a person kept, the next plan, and the places they looked at lately. All of it stays
	// on this device.

	const places = $derived(keep.kept.filter(({ kind }) => kind === 'place'));
	const events = $derived(keep.kept.filter(({ kind }) => kind === 'event'));
	const next = $derived(place.now ? (plansBy(nightOf(place.now)).coming[0] ?? null) : null);
	const recent = $derived(keep.recent.filter(({ id }) => !keep.kept.some((k) => k.id === id)));
</script>

<svelte:head><title>Saved | Cosmos</title></svelte:head>

{#snippet item(kept: Kept, removable: boolean)}
	<li class="item">
		<a href={kept.href}>
			<span class="thumb stays-dark">{#if kept.photo}<img src={kept.photo} alt="" loading="lazy" />{/if}</span>
			<span class="words"><strong class="serif">{kept.name}</strong>{#if kept.line}<small>{kept.line}</small>{/if}</span>
		</a>
		{#if removable}
			<button type="button" class="remove" aria-label="Remove {kept.name} from Saved" onclick={() => toggleKept(kept)}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.8L6 20V5a1 1 0 0 1 1-1Z" /></svg>
			</button>
		{/if}
	</li>
{/snippet}

<main class="page">
	<header class="intro">
		<h1>Saved</h1>
		<p class="lede">Places and events you kept, on this device.</p>
	</header>

	{#if !keep.ready}
		<div class="loading-block" style:height="12rem" aria-hidden="true"></div>
	{:else}
		{#if next}
			<a class="next" href="/plans/view#id={next.id}">
				<span class="quiet">Your next plan</span>
				<strong class="serif">{next.place.name}</strong>
				<span>{fullDate(next.date)}</span>
			</a>
		{/if}

		<section aria-labelledby="places-heading">
			<h2 id="places-heading">Places</h2>
			{#if places.length}
				<ul class="list">{#each places as kept (kept.id)}{@render item(kept, true)}{/each}</ul>
			{:else}
				<p class="empty">Tap the bookmark on any place to keep it here. <a href="/explore">Explore places</a></p>
			{/if}
		</section>

		<section aria-labelledby="events-heading">
			<h2 id="events-heading">Events</h2>
			{#if events.length}
				<ul class="list">{#each events as kept (kept.id)}{@render item(kept, true)}{/each}</ul>
			{:else}
				<p class="empty">Keep a meteor shower or an eclipse here, and come back nearer the night. <a href="/events">See what is coming up</a></p>
			{/if}
		</section>

		{#if recent.length}
			<section aria-labelledby="recent-heading">
				<div class="section-head">
					<h2 id="recent-heading">Looked at lately</h2>
					<button type="button" class="text-button" onclick={forgetRecent}>Clear</button>
				</div>
				<ul class="list">{#each recent as kept (kept.id)}{@render item(kept, false)}{/each}</ul>
			</section>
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
		display: grid;
		gap: var(--space-2);
	}
	.lede {
		color: var(--quiet);
		font-size: var(--type-title-3);
	}
	section h2 {
		margin-bottom: var(--space-4);
	}
	.section-head h2 {
		margin-bottom: 0;
	}
	.next {
		display: grid;
		gap: 0.2rem;
		max-width: 30rem;
		padding: var(--space-5);
		border: 1px solid var(--accent);
		border-radius: var(--radius-m);
		background: var(--accent-soft);
		color: var(--text);
		text-decoration: none;
	}
	.next strong {
		font-size: var(--type-serif-card);
		font-weight: 400;
		line-height: 1.05;
	}
	.list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
		gap: var(--space-3);
		padding: 0;
		list-style: none;
	}
	.item {
		position: relative;
		display: flex;
		align-items: center;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.item a {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--space-4);
		min-width: 0;
		padding: var(--space-3);
		color: var(--text);
		text-decoration: none;
	}
	.thumb {
		flex: none;
		width: 4.5rem;
		height: 4.5rem;
		overflow: hidden;
		border-radius: var(--radius-s);
		background:
			radial-gradient(120% 70% at 50% 120%, #1d2c46 0%, transparent 60%),
			linear-gradient(180deg, #0b1220, #121d31);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.words {
		display: grid;
		gap: 0.15rem;
		min-width: 0;
	}
	.words strong {
		font-size: var(--type-title-2);
		font-weight: 400;
		line-height: 1.1;
	}
	.words small {
		overflow: hidden;
		color: var(--quiet);
		font-size: var(--type-footnote);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.remove {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		margin-right: var(--space-2);
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--accent);
	}
	.remove svg {
		width: 1.25rem;
		height: 1.25rem;
		fill: currentColor;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linejoin: round;
	}
	.empty {
		max-width: var(--measure);
		padding: var(--space-5);
		border: 1px dashed var(--line);
		border-radius: var(--radius-m);
		color: var(--quiet);
	}
</style>
