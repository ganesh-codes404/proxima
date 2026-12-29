// Sets an answer's size so its words fill the width of their column, up to a largest size: "Yes." and
// "Not tonight." then both run edge to edge. The page's own size (app.css .big) holds until the fonts load.

import type { Attachment } from 'svelte/attachments';

/** Attach to the element that holds the words in one inline-block child, as BigAnswer does. */
export function fit(largest = 208): Attachment<HTMLElement> {
	return (node) => {
		let frame = 0;
		const measure = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const words = node.firstElementChild as HTMLElement | null;
				const room = node.clientWidth;
				if (!words || !room) return;
				node.style.fontSize = '100px';
				const width = words.getBoundingClientRect().width;
				if (width) node.style.fontSize = `${Math.min(largest, Math.floor((100 * room) / width))}px`;
			});
		};
		const watch = new ResizeObserver(measure);
		watch.observe(node);
		const reword = new MutationObserver(measure); // the same box can hold new words
		reword.observe(node, { childList: true, subtree: true, characterData: true });
		void document.fonts?.ready.then(measure);
		measure();
		return () => {
			watch.disconnect();
			reword.disconnect();
			cancelAnimationFrame(frame);
		};
	};
}
