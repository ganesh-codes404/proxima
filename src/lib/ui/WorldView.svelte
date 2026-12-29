<script lang="ts">
	import { onMount } from 'svelte';
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { EARTH_KM, type World } from '#lib/closer/worlds.ts';
	import { worldDrawing, type WorldDrawing } from '#lib/draw/world-gl.ts';
	import type { Globe } from '#lib/sky/globe.ts';

	let { world, seen }: { world: World; seen: Globe | null | undefined } = $props();
	let width = $state(390);
	let height = $state(640);
	let canvas: HTMLCanvasElement;
	let cannot = $state(false);

	// Starts as the dot your eyes see, and flies in.
	const near = new Tween(0, { easing: cubicInOut, duration: 2600 });
	const full = $derived(Math.min(height * 0.42, width * (world.ringed ? 0.34 : 0.62)));
	const radius = $derived(1.5 * (full / 1.5) ** near.current);
	const centre = $derived({ x: width * (world.ringed ? 0.5 : 0.56), y: height * 0.4 });
	const earth = $derived((radius * EARTH_KM) / world.widthKm);
	const beside = $derived(earth < radius * 0.5);
	const earthAt = $derived(beside ? { x: 20 + earth, y: height - 42 - earth } : { x: centre.x, y: height - centre.y });

	let yaw = 0;
	let pitch = 0;
	let spin = 0;
	let dirty = true;
	$effect(() => {
		void [radius, width, height, seen];
		dirty = true;
	});

	function turn(node: Element) {
		let last: { x: number; y: number } | null = null;
		const down = (event: Event) => {
			const { clientX: x, clientY: y, button } = event as PointerEvent;
			if (button === 0) last = { x, y };
		};
		const move = (event: Event) => {
			if (!last) return;
			const { clientX: x, clientY: y, pointerId } = event as PointerEvent;
			if (!node.hasPointerCapture(pointerId)) {
				if (Math.hypot(x - last.x, y - last.y) < 6) return;
				node.setPointerCapture(pointerId);
			}
			yaw += (x - last.x) / radius;
			pitch = Math.max(-1.2, Math.min(1.2, pitch + (y - last.y) / radius));
			last = { x, y };
			dirty = true;
		};
		const up = () => (last = null);
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointermove', move);
		for (const end of ['pointerup', 'pointercancel']) node.addEventListener(end, up);
		return () => {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
			for (const end of ['pointerup', 'pointercancel']) node.removeEventListener(end, up);
		};
	}

	onMount(() => {
		const drawing: WorldDrawing | null = worldDrawing(canvas, world, () => {
			dirty = true;
			void near.set(1, { duration: prefersReducedMotion.current ? 0 : 2600 });
		});
		cannot = !drawing;
		const still = prefersReducedMotion.current;
		let visible = true;
		const watcher = new IntersectionObserver(([entry]) => (visible = entry!.isIntersecting));
		watcher.observe(canvas);
		let frame = 0;
		let before = performance.now();
		const loop = (now: number) => {
			frame = requestAnimationFrame(loop);
			const spins = !still && world.body !== 'Moon';
			if (!visible || !seen || (!dirty && !spins)) return;
			if (spins) spin += Math.min(100, now - before) * 0.00005;
			before = now;
			drawing?.draw({ globe: seen, x: centre.x, y: centre.y, radius, yaw, pitch, spin }, width, height, Math.min(devicePixelRatio || 1, 3));
			dirty = false;
		};
		frame = requestAnimationFrame(loop);
		return () => {
			cancelAnimationFrame(frame);
			watcher.disconnect();
			drawing?.close();
		};
	});
</script>

<div bind:clientWidth={width} bind:clientHeight={height} {@attach turn} role="img" aria-label="{world.name}, drawn from spacecraft maps. Drag to turn it.">
	<canvas bind:this={canvas}></canvas>
	<svg {width} {height} aria-hidden="true" opacity={Math.max(0, near.current * 4 - 3)}>
		{#if earth < Math.max(width, height) / 2}
			<circle cx={earthAt.x} cy={earthAt.y} r={earth} />
			<text x="20" y={height - 20}>Circle: Earth, to scale</text>
		{/if}
		<text x={width - 20} y={height - 20} text-anchor="end">Drag to turn</text>
	</svg>
	{#if cannot}<p>This device cannot draw {world.name.replace('The', 'the')} in 3D.</p>{/if}
</div>

<style>
	div,
	canvas,
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	div {
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}
	circle {
		fill: none;
		stroke: var(--text);
		stroke-opacity: 0.6;
		stroke-dasharray: 5 4;
	}
	text {
		fill: var(--quiet);
		font: 400 var(--type-caption-1) var(--numbers);
	}
	p {
		position: absolute;
		bottom: 3rem;
		left: 1.25rem;
	}
</style>
