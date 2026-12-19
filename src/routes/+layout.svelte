<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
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
	const isHere = (path: string) => (path === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(path));

	onMount(() => {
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
		z-index: 1;
		inset: auto 0 0;
		display: flex;
		justify-content: center;
		padding-bottom: env(safe-area-inset-bottom);
		border-top: 1px solid var(--line);
		background: var(--ground);
	}
	a {
		flex: 0 1 8rem;
		display: grid;
		place-items: center;
		min-height: 3.25rem;
		color: var(--quiet);
		text-decoration: none;
	}
	a[aria-current] {
		color: var(--text);
		font-weight: 600;
		box-shadow: inset 0 2px var(--amber);
	}
	a:focus-visible {
		outline-offset: -4px;
	}
	/* Beside the name and town on wide screens, along the bottom on phones. */
	@media (min-width: 48rem) {
		nav {
			position: absolute;
			inset: 0.5rem auto auto 50%;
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
		a[aria-current] {
			box-shadow: inset 0 -2px var(--amber);
		}
	}
</style>
