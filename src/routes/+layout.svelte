<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { isApp } from '#lib/app.ts';
	import { rememberedCity } from '#lib/towns.ts';
	import { place } from '#lib/ui/place.svelte.ts';
	import { screens } from '#lib/ui/screens.ts';
	import Welcome from '#lib/ui/Welcome.svelte';
	import '../app.css';

	let { children } = $props();
	// The iPhone app opens at an address with no path at all, which is also the first screen.
	const here = $derived(page.url.pathname || '/');
	const isHere = (path: string) => (path === '/' ? here === '/' : here.startsWith(path));

	onMount(() => {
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
			clearInterval(everyMinute);
			document.removeEventListener('visibilitychange', tick);
		};
	});
</script>

{@render children()}

<Welcome />

<nav aria-label="Screens">
	{#each screens as { path, name, icon } (path)}
		<a href={path} aria-current={isHere(path) ? 'page' : undefined}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
			<span>{name}</span>
		</a>
	{/each}
</nav>

<style>
	nav {
		position: fixed;
		z-index: 4;
		inset: auto 0 0;
		display: flex;
		justify-content: center;
		padding-bottom: env(safe-area-inset-bottom);
		border-top: 1px solid var(--line-soft);
		background: var(--ground);
	}
	a {
		position: relative;
		flex: 0 1 8rem;
		display: grid;
		place-items: center;
		align-content: center;
		gap: 0.2rem;
		min-height: 3.75rem;
		color: var(--quiet);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1.1;
		text-decoration: none;
	}
	svg {
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	a[aria-current] svg {
		stroke: var(--accent-ink);
		filter: drop-shadow(0 0 6px rgb(166 140 255 / 0.6));
	}
	a::after {
		content: '';
		position: absolute;
		inset: -1px 18% auto;
		height: 2px;
		background: var(--accent);
		transform: scaleX(0);
		transition: transform 0.45s var(--ease);
	}
	a[aria-current] {
		color: var(--text);
	}
	a[aria-current]::after {
		transform: none;
	}
	a:focus-visible {
		outline-offset: -4px;
	}
	/* Beside the name and town on wide screens, along the bottom on phones. */
	@media (min-width: 48rem) {
		nav {
			position: absolute;
			inset: 0.75rem auto auto 50%;
			padding: 0;
			border: 0;
			background: none;
			translate: -50%;
		}
		a {
			flex: none;
			min-height: 2.75rem;
			padding: 0 0.9rem;
			font-size: 0.875rem;
		}
		svg {
			display: none;
		}
		a::after {
			inset: auto 0.9rem 0.3rem;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		a::after {
			transition: none;
		}
	}
</style>
