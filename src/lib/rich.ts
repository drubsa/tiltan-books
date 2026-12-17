/** Escapes text and unwraps {{...}} markers (tracked in DRAFT_FLAGS.md) so the copy renders as plain text. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function rich(text: string): string {
  return esc(text).replace(/\{\{(.+?)\}\}/g, (_, t) => t);
}
