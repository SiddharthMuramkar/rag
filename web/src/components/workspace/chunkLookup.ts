// Chunk IDs are rendered by the widgets as chips with title="Chunk id". Matching by
// text keeps the lookup inside the DOM, so an inspect event makes no network request.
const CHUNK_ID_SELECTOR = '[data-chunk-id], [title="Chunk id"]';

/** First element under `root` that shows `chunkId`, or null when it is not on screen. */
export function findChunkElement(root: ParentNode, chunkId: string): HTMLElement | null {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>(CHUNK_ID_SELECTOR));
  for (const element of candidates) {
    if (element.dataset.chunkId === chunkId) return element;
    if (element.textContent?.trim() === chunkId) return element;
  }
  return null;
}
