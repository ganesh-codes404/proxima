<script lang="ts" module>
	import { worldDrawing, type WorldDrawing } from '#lib/draw/world-gl.ts';
	import type { World } from '#lib/closer/worlds.ts';

	// Phones allow only a few drawing surfaces at once, so every small world shares one and is copied out of it.
	const kept = new Map<string, Promise<{ canvas: HTMLCanvasElement; drawing: WorldDrawing } | null>>();
	const shared = (world: World) =>
		kept.get(world.id) ??
		kept
			.set(
				world.id,
				new Promise((done) => {
					const canvas = document.createElement('canvas');
					const drawing = worldDrawing(canvas, world, () => done(drawing && { canvas, drawing }), true);
					if (!drawing) done(null);
				})
			)
			.get(world.id)!;
</script>

<script lang="ts">
	import type { City } from '#content/cities.ts';
	import { globe } from '#lib/sky/globe.ts';

	let { world, city, time, size = 84 }: { world: World; city: City; time: Date; size?: number } = $props();
	const SIZE = $derived(size);
	let canvas: HTMLCanvasElement;

	$effect(() => {
		const pose = { globe: globe(world.body, city.at, time), x: SIZE / 2, y: SIZE / 2, radius: world.ringed ? 17 : 34 };
		let gone = false;
		void shared(world).then((from) => {
			if (gone || !from) return;
			from.drawing.draw(pose, SIZE, SIZE, 2);
			const flat = canvas.getContext('2d')!;
			flat.clearRect(0, 0, SIZE * 2, SIZE * 2);
			flat.drawImage(from.canvas, 0, 0);
		});
		return () => (gone = true);
	});
</script>

<canvas bind:this={canvas} width={SIZE * 2} height={SIZE * 2} style:width="{SIZE}px" style:height="{SIZE}px" aria-hidden="true"></canvas>

<style>
	canvas {
		display: block;
	}
</style>
