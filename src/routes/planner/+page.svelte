<script lang="ts">
	import { onMount } from 'svelte';

	// The Planner is now each place's own page. Old links carry the spot after "#" in the same words, so they open there.
	onMount(() => location.replace(location.hash.includes('at=') ? `/place${location.hash}` : '/explore'));
</script>

<svelte:head><title>Cosmos</title></svelte:head>

<main class="page narrow" style:padding-top="6rem">
	<p>The Planner has moved. <a href="/explore">Explore places</a>, or search for any spot by name.</p>
</main>
