/**
 * Lets code outside the editor (the sidebar) delete documents safely: before a
 * folder is deleted, the open editor stops its pending autosave if its page is
 * inside that folder, so the save cannot recreate what was just deleted.
 */

type ActiveEditor = { slug: string; release: () => Promise<void> };

let active: ActiveEditor | null = null;

/** Registers the open editor. Returns the cleanup that unregisters it. */
export function registerEditor(editor: ActiveEditor): () => void {
  active = editor;
  return () => {
    if (active === editor) active = null;
  };
}

/** True when `slug` is `folder` itself or anywhere below it. */
export function isWithin(slug: string, folder: string): boolean {
  return slug === folder || slug.startsWith(folder + '/');
}

/** Stops the open editor's saves if its page is in `folder`. */
export async function releaseEditorWithin(folder: string): Promise<void> {
  if (active && isWithin(active.slug, folder)) await active.release();
}
