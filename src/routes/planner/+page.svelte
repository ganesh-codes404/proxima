<script lang="ts">
	import BigAnswer from '#lib/ui/BigAnswer.svelte';
	import Header from '#lib/ui/Header.svelte';

	// The Planner screen, before it has a planner of its own. Each dark sky in Discover already carries its plan, so
	// this screen sends people there and says plainly what is still being built. Nothing here is a sample or a guess.
</script>

<svelte:head>
	<title>Planner: plan a night under the stars | Cosmos</title>
	<meta name="description" content="Plan a night under the stars: when to leave, when to look up and when to head home." />
</svelte:head>

<Header />
<main class="page">
	<BigAnswer ask="How will the night go?" answer="Pick a sky." largest={180}>
		<p class="lead">Choose one of the dark skies in Discover. Each one already comes with its plan: when to leave, when to look up, and when to head home.</p>
		<a class="btn" href="/discover">Find a dark sky</a>
	</BigAnswer>

	<section aria-labelledby="next">
		<h2 id="next">Coming to this screen</h2>
		<p class="quiet">The whole night on one timeline, from leaving home to getting back, and plans you can save on your phone. It is being built, so for now the plans live in Discover.</p>
	</section>
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: var(--space-7);
		min-height: calc(100svh - var(--bar) - 3.5rem);
	}
	.lead {
		max-width: 32rem;
		margin: var(--space-4) 0 var(--space-5);
		font-size: var(--type-title-3);
	}
	section {
		margin-top: auto;
		padding: var(--space-5);
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--raised);
	}
	h2 {
		margin-bottom: var(--space-2);
		font-size: var(--type-headline);
		font-weight: 600;
		letter-spacing: 0;
	}
</style>
