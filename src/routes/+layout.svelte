<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { isApp, tap } from '#lib/app.ts';
	import { syncStatusBar, watchAppearance } from '#lib/theme.ts';
	import { rememberedCity } from '#lib/towns.ts';
	import { place } from '#lib/ui/place.svelte.ts';
	import { screenAt, screens } from '#lib/ui/screens.ts';
	import Welcome from '#lib/ui/Welcome.svelte';
	import '../app.css';

	let { children } = $props();
	// The iPhone app opens at an address with no path at all, which is also the first screen.
	const at = $derived(screenAt(page.url.pathname));

	// Pressing the screen you are on takes you back to its top, as on iPhone. Any press is felt, in the app only.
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

{@render children()}

<Welcome />

<!-- One bar of screens, floating above the page. Its lit panel slides to the screen you are on. -->
<nav aria-label="Screens" style:--at={at}>
	<span class={['lit', { none: at < 0 }]} aria-hidden="true"></span>
	{#each screens as { path, name, icon }, index (path)}
		<a href={path} aria-current={index === at ? 'page' : undefined} onclick={(event) => go(event, path)}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
			<span>{name}</span>
		</a>
	{/each}
</nav>

<style>
	nav {
		--count: 5;
		--inset: 0.3rem;
		position: fixed;
		z-index: 4;
		inset: auto max(0.75rem, env(safe-area-inset-right)) max(0.5rem, calc(env(safe-area-inset-bottom) - 0.75rem)) max(0.75rem, env(safe-area-inset-left));
		display: grid;
		grid-template-columns: repeat(var(--count), 1fr);
		max-width: 30rem;
		height: 3.625rem;
		margin: 0 auto;
		padding: var(--inset);
		border-radius: var(--radius-l);
		background: var(--glass);
		box-shadow:
			inset 0 0 0 1px var(--glass-line),
			inset 0 1px 0 rgb(255 255 255 / 0.05),
			var(--shadow-float);
		-webkit-backdrop-filter: blur(24px) saturate(170%);
		backdrop-filter: blur(24px) saturate(170%);
	}
	.lit {
		position: absolute;
		inset: var(--inset) auto var(--inset) var(--inset);
		width: calc((100% - 2 * var(--inset)) / var(--count));
		border-radius: calc(var(--radius-l) - var(--inset));
		background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 24%, transparent), color-mix(in srgb, var(--accent) 10%, transparent));
		box-shadow: inset 0 1px 0 rgb(244 245 255 / 0.1);
		translate: calc(var(--at) * 100%) 0;
		transition:
			translate 0.5s var(--spring),
			opacity 0.3s var(--ease);
	}
	.lit.none {
		opacity: 0;
	}
	a {
		position: relative;
		display: grid;
		place-items: center;
		align-content: center;
		gap: 0.15rem;
		min-width: 0;
		border-radius: calc(var(--radius-l) - var(--inset));
		color: var(--quiet);
		font: 500 var(--type-caption-2) / 1.1 var(--body);
		letter-spacing: 0.01em;
		text-decoration: none;
		transition: color 0.3s var(--ease);
	}
	a span {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	svg {
		width: 1.45rem;
		height: 1.45rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: scale 0.4s var(--spring);
	}
	a[aria-current] {
		color: var(--text);
	}
	a[aria-current] svg {
		stroke: var(--accent);
		scale: 1.06;
	}
	a:active svg {
		scale: 0.9;
	}
	a:focus-visible {
		outline-offset: -2px;
	}
	/* Wide screens: the same bar, along the top, without drawings. */
	@media (min-width: 48rem) {
		nav {
			position: absolute;
			inset: calc(0.6rem + env(safe-area-inset-top)) auto auto 50%;
			width: 32rem;
			max-width: none;
			height: 2.875rem;
			translate: -50%;
			box-shadow:
				inset 0 0 0 1px var(--glass-line),
				inset 0 1px 0 rgb(255 255 255 / 0.05);
		}
		a {
			font-size: var(--type-subhead);
		}
		svg {
			display: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.lit,
		svg {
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
