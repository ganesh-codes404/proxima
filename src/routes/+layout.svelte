<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { isApp, tap } from '#lib/app.ts';
	import { loadKept } from '#lib/keep/store.svelte.ts';
	import { syncStatusBar, watchAppearance } from '#lib/theme.ts';
	import { rememberedCity, rememberCity } from '#lib/towns.ts';
	import AppearanceMenu from '#lib/ui/AppearanceMenu.svelte';
	import CityPicker from '#lib/ui/CityPicker.svelte';
	import { place } from '#lib/ui/place.svelte.ts';
	import { screenAt, screens } from '#lib/ui/screens.ts';
	import '../app.css';

	let { children } = $props();
	// The iPhone app opens at an address with no path at all, which is also the first screen.
	const at = $derived(screenAt(page.url.pathname));
	/** Pages that open on a picture let it run under the header. */
	const overPicture = $derived(page.url.pathname === '/' || page.url.pathname.startsWith('/place') || /^\/events\/./.test(page.url.pathname));

	// Pressing the tab you are on takes you back to its top, as on iPhone. Any press is felt, in the app only.
	function go(event: MouseEvent, path: string) {
		tap();
		if ((page.url.pathname || '/') !== path) return;
		event.preventDefault();
		scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}

	// After a new page is drawn, the status bar reads against what now lies under it.
	afterNavigate(() => requestAnimationFrame(syncStatusBar));

	onMount(() => {
		const stopWatching = watchAppearance();
		// iOS can reload an app left in the background. The app's files always start from the first screen, so go there.
		if (isApp && location.pathname !== '/') location.replace('/');
		place.city = rememberedCity() ?? place.city;
		loadKept();
		const tick = () => {
			if (!document.hidden) place.now = new Date();
		};
		place.now = new Date();
		const everyMinute = setInterval(tick, 60_000);
		document.addEventListener('visibilitychange', tick);
		return () => {
			stopWatching();
			clearInterval(everyMinute);
			document.removeEventListener('visibilitychange', tick);
		};
	});
</script>

<a class="skip" href="#content">Skip to content</a>

<header class={['top', { over: overPicture }]}>
	<a href="/" class="wordmark" aria-label="Cosmos, home" onclick={(event) => go(event, '/')}>Cosmos</a>
	<!-- On wide screens the four tabs sit in the header; on phones they float along the bottom. -->
	<nav class="tabs" aria-label="Main" style:--at={at}>
		<span class={['lit', { none: at < 0 }]} aria-hidden="true"></span>
		{#each screens as { path, name, icon }, index (path)}
			<a href={path} aria-current={index === at ? 'page' : undefined} onclick={(event) => go(event, path)}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
				<span>{name}</span>
			</a>
		{/each}
	</nav>
	<div class="end">
		<CityPicker
			city={place.city}
			onchoose={(city) => {
				place.city = city;
				rememberCity(city);
			}}
		/>
		<AppearanceMenu />
	</div>
</header>

<div id="content" tabindex="-1">
	{@render children()}
</div>

<style>
	.skip {
		position: absolute;
		z-index: 10;
		top: 0.5rem;
		left: 0.5rem;
		padding: 0.6rem 1rem;
		border-radius: var(--radius-s);
		background: var(--accent);
		color: var(--on-accent);
		translate: 0 -200%;
	}
	.skip:focus {
		translate: 0 0;
	}
	#content:focus {
		outline: none;
	}
	.top {
		position: absolute;
		z-index: 5;
		inset: 0 0 auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		max-width: calc(var(--page) + 2 * var(--gutter));
		margin: 0 auto;
		padding: calc(0.5rem + env(safe-area-inset-top)) var(--gutter) 0;
		color: var(--text);
	}
	/* Over a photograph or the sky, the header's words are always light. */
	.top.over > .wordmark,
	.top.over > .end {
		--over: 1;
		color: #e9edf5;
		text-shadow: 0 1px 12px rgb(8 13 24 / 0.5);
	}
	.wordmark {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		color: inherit;
		font: 400 calc(30rem / 17) / 1 var(--serif);
		letter-spacing: -0.01em;
		text-decoration: none;
	}
	.end {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	/* The tab bar: floating along the bottom of phones. */
	nav {
		--count: 4;
		--inset: 0.3rem;
		position: fixed;
		z-index: 6;
		inset: auto max(0.75rem, env(safe-area-inset-right)) max(0.5rem, calc(env(safe-area-inset-bottom) - 0.5rem)) max(0.75rem, env(safe-area-inset-left));
		display: grid;
		grid-template-columns: repeat(var(--count), 1fr);
		max-width: 26rem;
		height: 4rem;
		margin: 0 auto;
		padding: var(--inset);
		border-radius: var(--radius-l);
		background: var(--glass);
		box-shadow:
			inset 0 0 0 1px var(--glass-line),
			var(--shadow-float);
		-webkit-backdrop-filter: blur(22px) saturate(160%);
		backdrop-filter: blur(22px) saturate(160%);
	}
	.lit {
		position: absolute;
		inset: var(--inset) auto var(--inset) var(--inset);
		width: calc((100% - 2 * var(--inset)) / var(--count));
		border-radius: calc(var(--radius-l) - var(--inset));
		background: var(--accent-soft);
		translate: calc(var(--at) * 100%) 0;
		transition:
			translate 0.5s var(--spring),
			opacity 0.3s var(--ease);
	}
	.lit.none {
		opacity: 0;
	}
	nav a {
		position: relative;
		display: grid;
		place-items: center;
		align-content: center;
		gap: 0.2rem;
		min-width: 0;
		border-radius: calc(var(--radius-l) - var(--inset));
		color: var(--quiet);
		font: 500 var(--type-caption-1) / 1.1 var(--sans);
		text-decoration: none;
		transition: color 0.3s var(--ease);
	}
	nav svg {
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: scale 0.4s var(--spring);
	}
	nav a[aria-current] {
		color: var(--text);
	}
	nav a[aria-current] svg {
		stroke: var(--accent);
	}
	nav a:active svg {
		scale: 0.9;
	}
	nav a:focus-visible {
		outline-offset: -2px;
	}
	/* Wide screens: the four tabs in the header, as words. */
	@media (min-width: 48rem) {
		.top {
			padding-top: calc(0.9rem + env(safe-area-inset-top));
		}
		nav {
			position: relative;
			inset: auto;
			width: 26rem;
			height: 2.875rem;
			margin: 0;
			box-shadow: inset 0 0 0 1px var(--glass-line);
		}
		.top.over nav {
			--glass: rgb(8 13 24 / 0.42);
			--glass-line: rgb(233 237 245 / 0.14);
			--accent-soft: rgb(233 237 245 / 0.14);
			--accent: #e9edf5;
		}
		nav a {
			font-size: var(--type-subhead);
		}
		nav svg {
			display: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.lit,
		nav svg {
			transition: none;
		}
	}
	@media (prefers-reduced-transparency: reduce) {
		nav {
			background: var(--raised);
			-webkit-backdrop-filter: none;
			backdrop-filter: none;
		}
	}
</style>
