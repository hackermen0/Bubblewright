<!-- The page under the lettering: the original, and what was cleaned of it if `cleaned`. -->
<script lang="ts">
	import { editorState, layers } from '$lib';
	import { BACKEND_URL } from '$lib/config';
	import { bubblesShowingOriginal } from '$lib/layers/tree';
	import type { MangaBubble } from '$lib/stores/EditorTypes';

	interface Props {
		width: number;
		height: number;
		cleaned: boolean;
		/** Only what lies over the brush strokes: the original in hidden bubbles. */
		isOnTop?: boolean;
	}

	let { width, height, cleaned, isOnTop = false }: Props = $props();

	const id = $props.id();
	let page = $derived(editorState.activePage!);
	let cleanedUrl = $derived(cleaned ? page.inpaintedUrl : null);
	let showsOriginal = $derived(!layers.isHidden('original'));

	/** Bubbles are layers of their own, on top of the cleaned page. From top to bottom, because
	 * the lower one has the page where two overlap. */
	let insides = $derived.by(() => {
		const byId = new Map(page.bubbles.map((b) => [b.id, b]));
		return [...layers.nodes.values()]
			.filter((n) => n.kind === 'inside')
			.map((n) => ({ bubble: byId.get(n.id)!, isHidden: n.isHidden }));
	});
	let withOriginal = $derived(bubblesShowingOriginal(page, layers.nodes));
	let notHidden = $derived(new Set(insides.filter((i) => !i.isHidden).map((i) => i.bubble.id)));

	const corners = (bubble: MangaBubble) => bubble.points.map((p) => `${p.x},${p.y}`).join(' ');
	const FILL = 'pointer-events-none absolute top-0 left-0 h-full w-full max-w-none';
</script>

{#snippet picture(url: string, alt: string)}
	<!-- Sized as a share of the page, so it zooms along with the overlays. -->
	<img src={`${BACKEND_URL}${url}`} alt={alt} draggable="false" class={FILL} />
{/snippet}

<!-- A picture, or white, in these bubbles. -->
{#snippet inBubbles(url: string | null, wanted: Set<number>)}
	<svg viewBox="0 0 {width} {height}" class={FILL} style={isOnTop ? 'z-index: 42' : ''}>
		<mask id="{id}-bubbles" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
			{#each insides as { bubble } (bubble.id)}
				<polygon points={corners(bubble)} fill={wanted.has(bubble.id) ? 'white' : 'black'}
				></polygon>
			{/each}
		</mask>
		<g mask="url(#{id}-bubbles)">
			{#if url}
				<image
					href={`${BACKEND_URL}${url}`}
					width={width}
					height={height}
					preserveAspectRatio="none"
				></image>
			{:else}
				<rect width={width} height={height} fill="white"></rect>
			{/if}
		</g>
	</svg>
{/snippet}

{#if isOnTop}
	{#if cleanedUrl && withOriginal.size}
		{@render inBubbles(showsOriginal ? page.originalUrl : null, withOriginal)}
	{/if}
{:else}
	{#if showsOriginal}{@render picture(page.originalUrl, 'Original page')}{/if}
	{#if cleanedUrl}
		{#if !layers.isHidden('cleaned')}
			{@render picture(cleanedUrl, 'Cleaned page')}
		{:else if notHidden.size}
			{@render inBubbles(cleanedUrl, notHidden)}
		{/if}
	{/if}
{/if}
