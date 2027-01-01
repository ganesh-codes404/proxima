<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { deletePlan, keep, type Plan } from '#lib/keep/store.svelte.ts';
	import { clock, fullDate } from '#lib/tonight/words.ts';

	// One saved plan: the night, the place, the steps, and what to check before going. The verdict is the one Cosmos
	// gave when the plan was made, and the page says so: the place's own page has the latest forecast.

	let id = $state<string | null>(null);
	let canShare = $state(false);
	afterNavigate(() => (id = new URLSearchParams(location.hash.slice(1)).get('id')));
	onMount(() => (canShare = typeof navigator.share === 'function'));

	const plan = $derived<Plan | null>(keep.plans.find((p) => p.id === id) ?? null);
	const placeLink = $derived(plan ? `${plan.place.href}${plan.place.href.includes('#') ? '&' : '#'}date=${plan.date}` : '/');

	/** A calendar entry for the night, made on this device and handed to the calendar app. */
	function addToCalendar(p: Plan) {
		const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
		const from = p.best ? new Date(new Date(p.best.from).getTime() - 45 * 60_000).toISOString() : `${p.date}T14:30:00.000Z`;
		const until = p.best?.until ?? `${p.date}T18:30:00.000Z`;
		const text = (value: string) => value.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
		const body = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Cosmos//Plans//EN',
			'BEGIN:VEVENT',
			`UID:${p.id}@cosmos`,
			`DTSTAMP:${stamp(new Date().toISOString())}`,
			`DTSTART:${stamp(from)}`,
			`DTEND:${stamp(until)}`,
			`SUMMARY:${text(`Stargazing at ${p.place.name}`)}`,
			`DESCRIPTION:${text(p.steps.map((s) => `${s.time ?? ''} ${s.title}`).join('\n'))}`,
			`GEO:${p.place.at.lat};${p.place.at.lon}`,
			'END:VEVENT',
			'END:VCALENDAR'
		].join('\r\n');
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
		link.download = `cosmos-${p.date}.ics`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 1000);
	}
	async function share(p: Plan) {
		try {
			await navigator.share({ title: `Stargazing at ${p.place.name}`, text: `${fullDate(p.date)}${p.best ? `, best from ${clock(new Date(p.best.from))}` : ''}`, url: new URL(placeLink, location.href).href });
		} catch {
			// Closing the share sheet is not a failure.
		}
	}
	function remove(p: Plan) {
		if (!confirm(`Delete the plan for ${p.place.name}?`)) return;
		deletePlan(p.id);
		void goto('/plans');
	}
</script>

<svelte:head><title>{plan ? `${plan.place.name}, ${fullDate(plan.date)} | Cosmos` : 'A plan | Cosmos'}</title></svelte:head>

<main class="page narrow">
	<p class="back"><a href="/plans">Plans</a></p>
	{#if !keep.ready}
		<div class="loading-block" style:height="16rem" aria-hidden="true"></div>
	{:else if !plan}
		<h1>This plan is not on this device</h1>
		<p class="lede">Plans are kept only on the device they were made on, so a plan made elsewhere, or deleted, cannot open here.</p>
		<a class="btn" href="/plans/new">Plan a night</a>
	{:else}
		<header class="head">
			<div class="picture stays-dark">{#if plan.place.photo}<img src={plan.place.photo} alt="" />{/if}</div>
			<div class="words">
				<p class="date">{fullDate(plan.date)}</p>
				<h1>{plan.place.name}</h1>
				{#if plan.place.line}<p class="quiet">{plan.place.line}</p>{/if}
				{#if plan.event}<p class="quiet">For the {plan.event.name}</p>{/if}
			</div>
		</header>

		<section class="verdict">
			<p class="answer tone-{plan.verdict.tone}">{plan.verdict.answer}</p>
			<p>{plan.verdict.line}</p>
			<p class="quiet small">Cosmos said this on {fullDate(plan.madeAt.slice(0, 10))}. Forecasts change: <a href={placeLink}>see the latest for this night</a>.</p>
		</section>

		<section aria-labelledby="steps-heading">
			<h2 id="steps-heading">The night</h2>
			<ol class="itinerary">
				{#each plan.steps as s, i (i)}
					<li><span class="time tabular">{s.time ?? ''}</span><div><strong>{s.title}</strong><p class="quiet">{s.text}</p></div></li>
				{/each}
			</ol>
		</section>

		<section aria-labelledby="check-heading">
			<h2 id="check-heading">Before you go</h2>
			<ul class="cautions">{#each plan.cautions as c (c)}<li>{c}</li>{/each}</ul>
		</section>

		<div class="actions">
			<a class="btn" href={placeLink}>Open the place</a>
			<button type="button" class="btn quiet-btn" onclick={() => addToCalendar(plan)}>Add to calendar</button>
			{#if canShare}<button type="button" class="btn quiet-btn" onclick={() => share(plan)}>Share</button>{/if}
			<button type="button" class="text-button danger" onclick={() => remove(plan)}>Delete plan</button>
		</div>
	{/if}
</main>

<style>
	main {
		display: grid;
		gap: var(--space-6);
		align-content: start;
		padding-top: calc(5.5rem + env(safe-area-inset-top));
	}
	.back a {
		font-weight: 500;
		text-decoration: none;
	}
	.back a::before {
		content: '‹ ';
	}
	.lede {
		color: var(--quiet);
		font-size: var(--type-title-3);
	}
	.head {
		display: grid;
		gap: var(--space-4);
	}
	.picture {
		overflow: hidden;
		aspect-ratio: 21 / 9;
		border-radius: var(--radius-l);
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
		gap: var(--space-1);
	}
	.date {
		color: var(--accent);
		font-weight: 600;
	}
	.verdict {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-5);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.answer {
		font: 600 var(--type-title-1) / 1.1 var(--sans);
		letter-spacing: -0.02em;
	}
	.answer.tone-plain {
		color: var(--text);
	}
	section h2 {
		margin-bottom: var(--space-4);
	}
	.itinerary {
		display: grid;
		gap: var(--space-4);
		padding: 0;
		list-style: none;
	}
	.itinerary li {
		display: grid;
		grid-template-columns: 5.5rem 1fr;
		gap: var(--space-3);
	}
	.time {
		font-weight: 600;
	}
	.itinerary p {
		font-size: var(--type-subhead);
	}
	.cautions {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4) var(--space-3) var(--space-6);
		border-radius: var(--radius-m);
		background: color-mix(in srgb, var(--sodium) 7%, transparent);
	}
	.cautions li::marker {
		color: var(--sodium);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.danger {
		margin-left: auto;
		color: var(--quiet);
	}
</style>
