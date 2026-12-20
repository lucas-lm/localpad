import { db, type Document } from './db';

/**
 * Folders are not stored: they are derived from slugs. `work/meetings/q1`
 * implies the folders `work` and `work/meetings`. A slug can be a page (a
 * document with content), a folder (other documents live under it), or both.
 */

export interface Crumb {
  /** Last segment of the slug, e.g. "meetings". */
  name: string;
  slug: string;
}

export interface FolderEntry extends Crumb {
  /** A document with content exists at this exact slug. */
  isPage: boolean;
  /** Number of pages anywhere below this slug (0 = not a folder). */
  descendants: number;
}

type Entry = Pick<Document, 'slug' | 'content'>;

/** Path from the top level down to `slug`, inclusive: "a/b" -> [a, a/b]. */
export function ancestors(slug: string): Crumb[] {
  const parts = slug.split('/').filter(Boolean);
  return parts.map((name, i) => ({ name, slug: parts.slice(0, i + 1).join('/') }));
}

function prefixOf(slug: string): string {
  return slug ? slug + '/' : '';
}

/**
 * Direct children of `slug` ("" = top level), derived from the documents below it.
 * A child is listed even with no document of its own when something lives under
 * it, so `a/b/c` alone shows `b` as a folder inside `a`. Folders come first, then
 * pages, each sorted by name.
 */
export function folderChildren(slug: string, docs: Entry[]): FolderEntry[] {
  const prefix = prefixOf(slug);
  const children = new Map<string, FolderEntry>();
  for (const doc of docs) {
    if (!doc.content || !doc.slug.startsWith(prefix) || doc.slug.length === prefix.length) continue;
    const rest = doc.slug.slice(prefix.length);
    const cut = rest.indexOf('/');
    const name = cut === -1 ? rest : rest.slice(0, cut);
    let child = children.get(name);
    if (!child) {
      child = { name, slug: prefix + name, isPage: false, descendants: 0 };
      children.set(name, child);
    }
    if (cut === -1) child.isPage = true;
    else child.descendants++;
  }
  return [...children.values()].sort(byFolderThenName);
}

export interface TreeNode extends FolderEntry {
  /** Direct children, folders first, then by name. */
  children: TreeNode[];
}

const byFolderThenName = (a: FolderEntry, b: FolderEntry) =>
  Number(b.descendants > 0) - Number(a.descendants > 0) || a.name.localeCompare(b.name);

/**
 * Full tree of pages and folders, derived from every stored slug. Returns the
 * top-level nodes. Empty documents are ignored: they are neither pages nor folders.
 */
export function buildTree(docs: Entry[]): TreeNode[] {
  const root: TreeNode = { name: '', slug: '', isPage: false, descendants: 0, children: [] };
  const index = new Map<string, TreeNode>([['', root]]);
  for (const doc of docs) {
    if (!doc.content) continue;
    const parts = doc.slug.split('/');
    let parent = root;
    parts.forEach((name, i) => {
      const slug = parts.slice(0, i + 1).join('/');
      let node = index.get(slug);
      if (!node) {
        node = { name, slug, isPage: false, descendants: 0, children: [] };
        index.set(slug, node);
        parent.children.push(node);
      }
      if (i === parts.length - 1) node.isPage = true;
      else node.descendants++;
      parent = node;
    });
  }
  const sort = (nodes: TreeNode[]) => {
    nodes.sort(byFolderThenName);
    nodes.forEach((n) => sort(n.children));
  };
  sort(root.children);
  return root.children;
}

/** Finds the node for `slug` in a tree built by `buildTree`. */
export function findNode(tree: TreeNode[], slug: string): TreeNode | undefined {
  let nodes = tree;
  let found: TreeNode | undefined;
  for (const crumb of ancestors(slug)) {
    found = nodes.find((n) => n.slug === crumb.slug);
    if (!found) return undefined;
    nodes = found.children;
  }
  return found;
}

/** Every document stored below `slug` (not including `slug` itself). Uses the slug index. */
export function listDescendants(slug: string): Promise<Document[]> {
  return db.documents.where('slug').startsWith(prefixOf(slug)).toArray();
}

/** Deletes the page at `slug` (if any) and everything below it. Returns how many documents were removed. */
export async function deleteFolder(slug: string): Promise<number> {
  if (!slug) throw new Error('Refusing to delete the top level.');
  return db.transaction('rw', db.documents, async () => {
    const below = await db.documents.where('slug').startsWith(prefixOf(slug)).primaryKeys();
    const self = await db.documents.where('slug').equals(slug).primaryKeys();
    const ids = [...self, ...below];
    await db.documents.bulkDelete(ids);
    return ids.length;
  });
}
