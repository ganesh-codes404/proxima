<script lang="ts">
	import { topics } from '#lib/learn/topics.ts';
	import Header from '#lib/ui/Header.svelte';
</script>

<svelte:head>
	<title>Learn: five questions about the night sky | Cosmos</title>
	<meta name="description" content="Five short answers for anyone who looks up and wonders. No astronomy knowledge needed." />
</svelte:head>

<Header />
<main class="page">
	<h1>Five questions people ask under the stars.</h1>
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
	ul {
		margin: 2.25rem 0 0;
		padding: 0;
		list-style: none;
	}
	li + li {
		margin-top: 1.9rem;
	}
	h2 {
		font-size: 1.5rem;
	}
	h2 a {
		display: inline-block;
		padding: 0.25rem 0;
		text-decoration-thickness: 1px;
	}
</style>
