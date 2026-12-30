<script lang="ts">
	import { onMount } from 'svelte';
	import { meteorShowers } from '#content/meteor-showers.ts';
	import { months, nextGood, yearAhead } from '#lib/coming-up/calendar.ts';
	import { CLEAR_NIGHTS_SOURCE, loadClearNights, type ClearNights } from '#lib/coming-up/clear-nights.ts';
	import * as words from '#lib/coming-up/words.ts';
	import { indiaDate } from '#lib/core/night.ts';
	import BigAnswer from '#lib/ui/BigAnswer.svelte';
	import EventRow from '#lib/ui/EventRow.svelte';
	import Header from '#lib/ui/Header.svelte';
	import SkyPanel from '#lib/ui/SkyPanel.svelte';
	import MoonStrip from '#lib/ui/MoonStrip.svelte';
	import { place } from '#lib/ui/place.svelte.ts';

	let records = $state.raw<ClearNights | null>(null);
	let recordsFailed = $state(false);
	onMount(async () => {
		try {
			records = await loadClearNights();
		} catch {
			recordsFailed = true;
		}
	});

	const town = $derived(place.city.name);
	// Once a day is often enough for a calendar, so it does not redraw every minute.
	const today = $derived(place.now && indiaDate(place.now));
	const entries = $derived.by(() => {
		if (!today || !(records || recordsFailed)) return null;
		return yearAhead(place.city.at, new Date(), records);
	});
	const calendar = $derived(entries && months(entries, new Date()));
	const best = $derived(entries && nextGood(entries));
	// The sky for that night, at the middle of the best hours.
	const shower = $derived(best?.event.kind === 'meteor-shower' ? meteorShowers.find(({ id }) => best.event.kind === 'meteor-shower' && id === best.event.showerId) : undefined);
	const bestTime = $derived(best ? new Date((best.from.getTime() + best.until.getTime()) / 2) : null);
	const gaze = { ids: ['radiant', 'Moon'] };
	/** Every event worth a look this year, for the short list above the calendar. */
	const marked = $derived(entries ? entries.filter(({ rating }) => rating !== 'skip').map((entry) => ({ entry, date: words.dayAndMonth(entry) })) : []);
	const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
	/** Each month folds to one row naming its events; the link to a month opens it on the way. */
	const monthEvents = (month: NonNullable<typeof calendar>[number]) =>
		month.entries.length ? month.entries.map((entry) => words.eventName(entry.event)).join(', ') : 'Only the Moon';
	const openMonth = (id: string) => {
		const fold = document.getElementById(id);
		if (fold instanceof HTMLDetailsElement) fold.open = true;
	};
</script>

<svelte:head>
	<title>Events: the next 12 months in the sky | Cosmos</title>
	<meta name="description" content="Meteor showers, eclipses and Moon phases for the next 12 months, rated for your Indian town." />
</svelte:head>

{#if best && bestTime}
	<SkyPanel city={place.city} time={bestTime} things={[]} {gaze} cloudPct={null} haze={null} radiant={shower?.radiant}>
		<Header />
		<div class="lead-in">
			<BigAnswer ask="What is worth waiting for?" answer={words.shortDay(best)} tone={best.rating === 'worth-it' ? 'yes' : 'maybe'} largest={140}>
				<p class="for">{capital(words.inSentence(best.event))}. {best.rating === 'worth-it' ? 'Worth planning for.' : 'Maybe worth it.'}</p>
				<p class="when">{words.whenToLook(best)}.</p>
			</BigAnswer>
		</div>
	</SkyPanel>
{:else}
	<Header />
{/if}
<div>
	<main class="page">
		{#if !calendar || !entries}
			<h1>What is worth waiting for?</h1>
			<p class="lead">Working out the next 12 months…</p>
			<noscript><p>Cosmos works out the sky in your browser, so it needs JavaScript.</p></noscript>
		{:else}
			{#if best}
				{#if best.rating !== 'worth-it'}<p class="quiet">No shower or eclipse in the next 12 months is a sure thing from {town}. This is the next that might be worth it.</p>{/if}
			{:else}
				<h1>A quiet year ahead.</h1>
				<p class="lead">No shower or eclipse in the next 12 months is worth planning for from {town}. The Moon and planets still are.</p>
			{/if}

			{#if marked.length}
				<section aria-labelledby="marked">
					<h2 id="marked">Worth a look this year</h2>
					<ol class="marked">
						{#each marked as { entry, date } (entry.id)}
							<li class={entry.rating}>
								<a href="#m{indiaDate(entry.from).slice(0, 7)}" onclick={() => openMonth(`m${indiaDate(entry.from).slice(0, 7)}`)}>
									<span class="date"><b>{date.day}</b>{date.month}</span>
									<span class="name">{words.eventName(entry.event)}</span>
									<span class="rating">{words.ratingWord[entry.rating]}</span>
								</a>
							</li>
						{/each}
					</ol>
				</section>
			{/if}

			<h2 class="year">Every night for a year</h2>
			<p class="key">
				Each night is shown as the Moon that evening. The dark gaps are the best times for faint stars.
			</p>

			<div class="months">
				{#each calendar as month, i (month.id)}
					<details class="fold month" id="m{month.id}" open={i === 0}>
						<summary><span>{words.monthName(month.id)}<small>{monthEvents(month)}</small></span></summary>
						<div class="inside">
							<MoonStrip {month} />
							{#if month.phases.length}<p class="quiet phases">{words.phaseSentence(month.phases)}</p>{/if}
							{#each month.entries as entry (entry.id)}
								<EventRow {entry} {town} />
							{/each}
						</div>
					</details>
				{/each}
			</div>

			<details class="fold rules">
				<summary>How these are rated</summary>
				<div class="inside">
				<p>
					A meteor shower is <strong>worth planning for</strong> if it could show 30 or more an hour from {town} under a perfect sky, after allowing
					for how high it climbs here, moonlight, and how close its peak falls to your night. Under a bright Moon it is <strong>maybe</strong> at best. Where fewer than 3 in 10
					nights are usually clear, every rating drops a step. Where fewer than 1 in 10 are, it is <strong>skip</strong>.
				</p>
				<p class="quiet">
					{#if records}
						"Usually clear" comes from satellite records for 2021 to 2025, from <a href={CLEAR_NIGHTS_SOURCE.url}>{CLEAR_NIGHTS_SOURCE.name}</a>. It
						is a record of the past and covers an area about 110 km wide. It is not a forecast.
					{:else}
						The record of how often skies are clear did not load, so ratings leave it out for now.
					{/if}
				</p>
				<p class="quiet">
					Dates and times are worked out on your device for {town}. Shower details come from the International Meteor Organization.
					How fast showers fade comes from a 1994 study by Peter Jenniskens.
				</p>
				{#if shower}<p class="quiet">The sky at the top is right for that night. The meteors in it are drawn, and come far more often than real ones.</p>{/if}
				<p><a href="/learn/meteor-showers">What is a meteor shower?</a></p>
				<p><a href="/learn/moon-phases">Why does the Moon change shape?</a></p>
				</div>
			</details>
		{/if}
	</main>
</div>

<style>
	.lead-in {
		width: 100%;
		max-width: 46rem;
		margin: 0 auto;
		padding: 0.35rem 1.25rem 0;
		text-shadow: 0 0 18px rgb(7 9 16 / 0.75);
	}
	.lead-in .for {
		font-size: var(--type-title-3);
		line-height: 1.35;
	}
	.lead-in .when {
		margin-top: 0.3rem;
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.marked {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.marked a {
		display: grid;
		grid-template-columns: 3.5rem 1fr auto;
		align-items: center;
		gap: 0 1rem;
		min-height: 4.25rem;
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--line-soft);
		color: var(--text);
		text-decoration: none;
	}
	.date {
		display: grid;
		justify-items: center;
		color: var(--quiet);
		font-size: var(--type-footnote);
		line-height: 1;
	}
	.date b {
		color: var(--text);
		font: 700 var(--type-large-title) / 0.95 var(--display);
		letter-spacing: -0.03em;
	}
	.name {
		font-weight: 500;
	}
	.rating {
		padding: 0.2rem 0.55rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		color: var(--quiet);
		font-size: var(--type-footnote);
		white-space: nowrap;
	}
	.worth-it .rating {
		border-color: color-mix(in srgb, var(--cyan) 55%, transparent);
		background: color-mix(in srgb, var(--cyan) 12%, transparent);
		color: var(--cyan);
	}
	.year {
		margin-top: 3rem;
	}
	.lead {
		margin-top: 0.6rem;
		font-size: var(--type-title-3);
	}
	.key {
		margin-top: 0.5rem;
	}
	/* The year as one row a month, and the rules as one more after a gap. */
	.months {
		margin-top: var(--space-4);
	}
	.rules {
		margin-top: 2.5rem;
	}
	section {
		margin-top: 2.75rem;
		padding-top: 1rem;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin-bottom: 0.9rem;
	}
</style>
