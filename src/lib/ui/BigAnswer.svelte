<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fit } from './fit.ts';

	// The top of every screen: the question it answers, in plain words, then the answer as large as the column
	// allows, then what to do about it. A better answer is drawn brighter (app.css .big).

	type Props = {
		/** The question, as a person would ask it. */
		ask: string;
		/** One to three words. */
		answer: string;
		tone?: 'yes' | 'maybe' | 'no' | 'plain';
		/** The page's main heading, unless the screen has one of its own. */
		heading?: boolean;
		largest?: number;
		children?: Snippet;
	};
	let { ask, answer, tone = 'plain', heading = true, largest = 208, children }: Props = $props();
</script>

<div class="answer-block">
	{#if heading}
		<h1>
			<span class="ask">{ask}</span>
			<span class={['big', tone]} {@attach fit(largest)}>{#key answer}<span>{answer}</span>{/key}</span>
		</h1>
	{:else}
		<p class="ask">{ask}</p>
		<p class={['big', tone]} {@attach fit(largest)}>{#key answer}<span>{answer}</span>{/key}</p>
	{/if}
	{#if children}<div class="then">{@render children()}</div>{/if}
</div>

<style>
	h1 {
		font: inherit;
		text-transform: none;
	}
	.ask {
		display: block;
		margin-bottom: 0.35rem;
	}
	.then {
		margin-top: 0.9rem;
		max-width: 34rem;
	}
</style>
