<script lang="ts">
	import type { Entry } from '#lib/coming-up/calendar.ts';
	import { dayAndMonth, dayOnly, eventName } from '#lib/coming-up/words.ts';
	import { easeOf, eventHref, photoKeyOf } from '#lib/events/discover.ts';
	import { skyPhoto } from '#lib/places/sky-photos.ts';
	import SaveButton from './SaveButton.svelte';

	// One event: a photograph of that kind of sight, its name, when, and how hard it is to see. The photograph shows
	// what such an event looks like, never this one: it has not happened yet.
	// In a list of many, the photograph would only repeat, so a compact card shows the date in its place.
	type Props = { entry: Entry; town: string; wide?: boolean; compact?: boolean };
	let { entry, town, wide = false, compact = false }: Props = $props();
	const ratingLine = { 'worth-it': 'Worth planning for', maybe: 'Maybe worth it', skip: 'Not worth it this time' } as const;

	const photo = $derived(skyPhoto(photoKeyOf(entry)));
	const ease = $derived(easeOf(entry));
	const date = $derived(dayAndMonth(entry));
	const name = $derived(eventName(entry.event));
</script>

<article class={['event', entry.rating, { wide, compact }]}>
	{#if compact}
		<span class="day" aria-hidden="true"><b>{date.day}</b>{date.month}</span>
		<span class="save"><SaveButton item={{ kind: 'event', id: entry.id, name, href: eventHref(entry.id), line: dayOnly(entry), photo: photo?.card ?? null }} /></span>
	{:else}
		<div class="picture stays-dark">
			{#if photo}<img src={photo.card} alt="" loading="lazy" decoding="async" />{/if}
			<span class="date" aria-hidden="true"><b>{date.day}</b>{date.month}</span>
			<span class="save"><SaveButton over item={{ kind: 'event', id: entry.id, name, href: eventHref(entry.id), line: dayOnly(entry), photo: photo?.card ?? null }} /></span>
		</div>
	{/if}
	<div class="words">
		<p class="rating">{ratingLine[entry.rating]}, from {town}</p>
		<h3 class="serif"><a href={eventHref(entry.id)}>{name}</a></h3>
		<p class="when">{dayOnly(entry)[0]!.toUpperCase()}{dayOnly(entry).slice(1)}</p>
		<p class="ease"><b>{ease.word}.</b> {ease.line}</p>
	</div>
</article>

<style>
	.event {
		position: relative;
		display: grid;
		align-content: start;
		gap: var(--space-3);
	}
	.picture {
		position: relative;
		overflow: hidden;
		aspect-ratio: 16 / 10;
		border-radius: var(--radius-m);
		background: linear-gradient(180deg, #121d31, #0b1220);
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: scale 0.6s var(--ease);
	}
	.event:hover img {
		scale: 1.03;
	}
	.date {
		position: absolute;
		top: var(--space-3);
		left: var(--space-3);
		display: grid;
		place-items: center;
		min-width: 3.4rem;
		padding: 0.45rem 0.6rem 0.5rem;
		border-radius: var(--radius-s);
		background: rgb(8 13 24 / 0.62);
		color: #e9edf5;
		font-size: var(--type-caption-1);
		line-height: 1.1;
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
	}
	.date b {
		font: 400 var(--type-title-1) / 1 var(--serif);
	}
	.save {
		position: absolute;
		z-index: 2;
		top: var(--space-2);
		right: var(--space-2);
	}
	.words {
		display: grid;
		gap: 0.25rem;
	}
	.rating {
		color: var(--good);
		font-size: var(--type-footnote);
		font-weight: 500;
	}
	.maybe .rating {
		color: var(--maybe);
	}
	.skip .rating {
		color: var(--quiet);
	}
	h3 {
		font-size: var(--type-serif-card);
		font-weight: 400;
		line-height: 1.05;
	}
	h3 a {
		color: var(--text);
		text-decoration: none;
	}
	h3 a::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
	}
	h3 a:focus-visible {
		outline: none;
	}
	h3 a:focus-visible::after {
		outline: 2px solid var(--accent);
		outline-offset: 4px;
		border-radius: var(--radius-m);
	}
	.when,
	.ease {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.ease b {
		color: var(--text);
		font-weight: 600;
	}
	/* Compact: the date where the photograph would be. */
	.compact {
		grid-template-columns: 4rem 1fr auto;
		align-items: start;
		gap: var(--space-4);
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	.compact .save {
		position: static;
		grid-area: 1 / 3;
		margin: -0.5rem -0.5rem 0 0;
	}
	.compact .day {
		grid-area: 1 / 1;
	}
	.compact .words {
		grid-area: 1 / 2;
	}
	.day {
		display: grid;
		justify-items: center;
		padding: 0.5rem 0;
		border-radius: var(--radius-s);
		background: var(--elevated);
		color: var(--quiet);
		font-size: var(--type-caption-1);
		line-height: 1.1;
	}
	.day b {
		color: var(--text);
		font: 400 var(--type-title-1) / 1 var(--serif);
	}
	.compact h3 a::after {
		border-radius: var(--radius-m);
	}
	@media (min-width: 48rem) {
		.wide {
			grid-template-columns: 1.2fr 1fr;
			align-items: center;
			gap: var(--space-6);
		}
		.wide h3 {
			font-size: var(--type-serif-section);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		img {
			transition: none;
		}
	}
</style>
