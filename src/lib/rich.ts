/** Escapes text, then turns {{unverified draft copy}} into a visible <mark class="draft">. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function rich(text: string, draftTitle = 'טיוטה – טרם אומת'): string {
  return esc(text).replace(/\{\{(.+?)\}\}/g, (_, t) => `<mark class="draft" data-draft title="${esc(draftTitle)}">${t}</mark>`);
}
/** Plain-text version (for <meta>, JSON-LD): drops the {{ }} markers. */
export const plain = (text: string) => text.replace(/\{\{|\}\}/g, '');
