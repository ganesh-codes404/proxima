<script lang="ts">
	import heart from '#content/art/milky-way-heart.webp';
	import { topics } from '#lib/learn/topics.ts';
	import BigAnswer from '#lib/ui/BigAnswer.svelte';
	import Header from '#lib/ui/Header.svelte';
</script>

<svelte:head>
	<title>Explore: five questions about the night sky | Cosmos</title>
	<meta name="description" content="Five short answers for anyone who looks up and wonders. No astronomy knowledge needed." />
</svelte:head>

<div class="sky stays-dark">
	<img src={heart} alt="" />
	<Header />
	<div class="lead-in">
		<BigAnswer ask="New to the night sky?" answer="Start here." tone="yes" largest={180}>
			<p>Five short answers to what people ask under the stars. No telescope, and no astronomy, needed.</p>
		</BigAnswer>
	</div>
</div>
<main class="page">
	<ul>
		{#each topics as { slug, question, answer } (slug)}
			<li>
				<h2><a href="/learn/{slug}">{question}</a></h2>
				<p>{answer}</p>
			</li>
		{/each}
	</ul>
</main>

<style>
	.sky {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		height: min(72svh, 44rem);
		overflow: hidden;
		isolation: isolate;
		background: var(--ground); /* the night's own dark, under the picture on a light page too */
	}
	img {
		position: absolute;
		z-index: -1;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		mask-image: linear-gradient(#000 60%, transparent);
	}
	.lead-in {
		width: 100%;
		max-width: 46rem;
		margin: 0 auto;
		padding: 0 1.25rem 0.5rem;
		text-shadow: 0 0 20px rgb(0 0 0 / 0.8);
	}
	.lead-in p {
		font-size: var(--type-title-3);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		padding: 1.2rem 0 1.4rem;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin-bottom: 0.5rem;
	}
	h2 a {
		display: block;
		padding: 0.4rem 0;
		text-decoration: none;
	}
</style>
