<script lang="ts">
	import type { Snippet } from 'svelte';
	import Header from '#lib/ui/Header.svelte';
	import { topics, type Slug } from './topics.ts';

	type Props = {
		slug: Slug;
		figure: Snippet;
		children: Snippet;
		/** When or where a person can see this for themselves. */
		next: Snippet;
		nextTitle: string;
		sources: { text: string; url: string }[];
	};
	let { slug, figure, children, next, nextTitle, sources }: Props = $props();
	const index = $derived(topics.findIndex((topic) => topic.slug === slug));
	const topic = $derived(topics[index]!);
	const following = $derived(topics[(index + 1) % topics.length]!);
</script>

<svelte:head>
	<title>{topic.question} | Cosmos</title>
	<meta name="description" content={topic.answer} />
</svelte:head>

<Header />
<main class="page">
	<h1>{topic.question}</h1>
	<p class="answer">{topic.answer}</p>
	<figure>{@render figure()}</figure>
	<div class="text">{@render children()}</div>
	<section>
		<h2>{nextTitle}</h2>
		{@render next()}
	</section>
	<p class="following">Next question: <a href="/learn/{following.slug}">{following.question}</a></p>
	<p class="quiet sources">
		Read more:
		{#each sources as { text, url }, i (url)}{i ? ', ' : ''}<a href={url}>{text}</a>{/each}
	</p>
</main>

<style>
	.answer {
		margin-top: 0.75rem;
		font-size: var(--type-title-3);
	}
	figure {
		margin: 1.75rem 0;
	}
	figure :global(.caption) {
		margin-top: 0.75rem;
	}
	.text :global(p + p) {
		margin-top: 0.9rem;
	}
	.text :global(h2),
	h2 {
		margin: 2.5rem 0 0.7rem;
	}
	section {
		padding-bottom: 0.5rem;
	}
	section :global(p + p) {
		margin-top: 0.5rem;
	}
	.following {
		margin-top: 2rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--line);
	}
	.sources {
		margin-top: 0.9rem;
		font-size: var(--type-subhead);
	}
</style>
