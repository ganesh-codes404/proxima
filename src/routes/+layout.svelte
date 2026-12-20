<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { isApp } from '#lib/app.ts';
	import { rememberedCity } from '#lib/towns.ts';
	import { place } from '#lib/ui/place.svelte.ts';
	import '../app.css';

	let { children } = $props();
	const screens = [
		{ path: '/', name: 'Tonight' },
		{ path: '/places', name: 'Places' },
		{ path: '/coming-up', name: 'Coming up' },
		{ path: '/learn', name: 'Learn' }
	];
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

<nav aria-label="Screens">
	{#each screens as { path, name } (path)}
		<a href={path} aria-current={isHere(path) ? 'page' : undefined}>{name}</a>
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
		min-height: 3.4rem;
		color: var(--quiet);
		font-size: 0.875rem;
		font-weight: 500;
		text-decoration: none;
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
