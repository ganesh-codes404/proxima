<script lang="ts">
	import { placeHref, placeLine, seeWords, type Photos, type Place } from '#lib/places/catalogue.ts';
	import SaveButton from './SaveButton.svelte';

	// One place: its photograph, its name, and what you would see there, in words. A place with no photo says so
	// quietly rather than borrow someone else's view. Nobody has checked any place, and the card says it.
	type Props = {
		place: Place;
		photos: Photos | null;
		/** Km from where the person starts, in a straight line. */
		km: number | null;
		/** A line about the chosen night, when known. */
		night?: string | null;
		/** Draws the photograph first, for cards in view when the page opens. */
		eager?: boolean;
		size?: 'rail' | 'grid' | 'row';
		selected?: boolean;
		onselect?: (id: string) => void;
		/** The night to open the place on, when one was chosen. */
		date?: string | null;
	};
	let { place, photos, km, night = null, eager = false, size = 'grid', selected = false, onselect, date = null }: Props = $props();
	const href = $derived(`${placeHref(place.id)}${date ? `&date=${date}` : ''}`);

	const photo = $derived(photos?.photos[0] ?? null);
	const kmWords = (km: number) => (km < 10 ? `${km.toFixed(1)} km away` : `${Math.round(km).toLocaleString('en-IN')} km away`);
</script>

<article class={['card', `size-${size}`, { selected }]} id="card-{place.id}">
	<div class="picture stays-dark">
		{#if photo && photos}
			<img src={photos.card} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" width="640" height={Math.round((640 * photo.height) / photo.width)} />
		{:else}
			<div class="no-photo" aria-hidden="true"></div>
			<span class="no-photo-words">No photo of this place yet</span>
		{/if}
		<span class="save"><SaveButton over item={{ kind: 'place', id: place.id, name: place.name, href: placeHref(place.id), line: placeLine(place), photo: photos?.card ?? null }} /></span>
	</div>
	<div class="words">
		<h3 class="serif"><a {href} onclick={() => onselect?.(place.id)}>{place.name}</a></h3>
		<p class="line">{placeLine(place)}</p>
		<p class="see"><span class="dot {place.level}" aria-hidden="true"></span>{seeWords[place.level]}</p>
		<p class="meta">
			{#if km !== null}<span>{kmWords(km)}</span>{/if}
			{#if night}<span>{night}</span>{/if}
		</p>
		<p class="unchecked">Not checked by Cosmos</p>
	</div>
</article>

<style>
	.card {
		position: relative;
		display: grid;
		align-content: start;
		gap: var(--space-3);
		min-width: 0;
	}
	.picture {
		position: relative;
		overflow: hidden;
		aspect-ratio: 4 / 3;
		border-radius: var(--radius-m);
		background: var(--elevated);
	}
	.size-rail .picture {
		aspect-ratio: 4 / 5;
	}
	.size-row {
		grid-template-columns: 7.5rem 1fr;
		gap: var(--space-4);
		align-items: start;
	}
	.size-row .picture {
		aspect-ratio: 1;
		border-radius: var(--radius-s);
	}
	.size-row .save {
		display: none;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: scale 0.6s var(--ease);
	}
	.card:hover img {
		scale: 1.03;
	}
	/* No photo: a plain night gradient, saying so, never a borrowed view. */
	.no-photo {
		position: absolute;
		inset: 0;
		background:
			radial-gradient(120% 70% at 50% 120%, #1d2c46 0%, transparent 60%),
			linear-gradient(180deg, #0b1220, #121d31);
	}
	.no-photo-words {
		position: absolute;
		inset: auto var(--space-3) var(--space-3);
		color: #95a3bc;
		font-size: var(--type-footnote);
	}
	.size-row .no-photo-words {
		display: none;
	}
	.save {
		position: absolute;
		top: var(--space-2);
		right: var(--space-2);
	}
	.words {
		display: grid;
		gap: 0.2rem;
	}
	h3 {
		font-size: var(--type-serif-card);
		font-weight: 400;
		line-height: 1.05;
		letter-spacing: -0.01em;
	}
	h3 a {
		color: var(--text);
		text-decoration: none;
	}
	/* The whole card opens the place: the name's link stretches over it. */
	h3 a::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
		border-radius: var(--radius-m);
	}
	h3 a:focus-visible {
		outline: none;
	}
	h3 a:focus-visible::after {
		outline: 2px solid var(--accent);
		outline-offset: 4px;
	}
	.save {
		z-index: 2;
	}
	.line,
	.meta,
	.unchecked {
		color: var(--quiet);
		font-size: var(--type-subhead);
	}
	.see {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.25rem;
		font-size: var(--type-subhead);
		font-weight: 500;
	}
	.dot {
		flex: none;
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		background: var(--quiet);
	}
	.dot.excellent {
		background: var(--accent);
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
	.dot.good {
		background: color-mix(in srgb, var(--accent) 60%, var(--quiet));
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.9rem;
	}
	.unchecked {
		color: var(--sodium);
		font-size: var(--type-footnote);
	}
	.selected .picture {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}
	@media (prefers-reduced-motion: reduce) {
		img {
			transition: none;
		}
	}
</style>
