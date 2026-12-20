import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { draftDocument, findDocument, saveDocumentContent } from '../documents';
import { ancestors, buildTree, deleteFolder, findNode, folderChildren, listDescendants, type TreeNode } from '../folders';

beforeEach(async () => {
  await db.documents.clear();
});

async function put(slug: string, content = 'x') {
  await saveDocumentContent(draftDocument(slug), content);
}

const doc = (slug: string, content = 'x') => ({ slug, content });

describe('ancestors', () => {
  it('lists the path down to the slug', () => {
    expect(ancestors('work/meetings/q1')).toEqual([
      { name: 'work', slug: 'work' },
      { name: 'meetings', slug: 'work/meetings' },
      { name: 'q1', slug: 'work/meetings/q1' },
    ]);
    expect(ancestors('todo')).toEqual([{ name: 'todo', slug: 'todo' }]);
  });
});

describe('folderChildren', () => {
  it('lists direct children with page and folder flags', () => {
    const docs = [doc('work'), doc('work/ideas'), doc('work/meetings'), doc('work/meetings/q1'), doc('work/meetings/q2'), doc('home')];
    expect(folderChildren('work', docs)).toEqual([
      { name: 'meetings', slug: 'work/meetings', isPage: true, descendants: 2 },
      { name: 'ideas', slug: 'work/ideas', isPage: true, descendants: 0 },
    ]);
  });

  it('lists intermediate folders that have no document of their own', () => {
    expect(folderChildren('a', [doc('a/b/c')])).toEqual([{ name: 'b', slug: 'a/b', isPage: false, descendants: 1 }]);
  });

  it('does not treat a shared name prefix as a child', () => {
    expect(folderChildren('work', [doc('workshop'), doc('workshop/x')])).toEqual([]);
  });

  it('ignores empty documents', () => {
    expect(folderChildren('a', [doc('a/b', ''), doc('a/c/d', '')])).toEqual([]);
  });

  it('supports the top level', () => {
    expect(folderChildren('', [doc('b'), doc('a/x')]).map((c) => c.slug)).toEqual(['a', 'b']);
  });
});

describe('buildTree', () => {
  const outline = (nodes: TreeNode[]): unknown[] =>
    nodes.map((n) => (n.children.length ? { [n.name + (n.isPage ? '*' : '')]: outline(n.children) } : n.name));

  it('nests pages under their folders, folders first', () => {
    const tree = buildTree([doc('work'), doc('work/ideas'), doc('work/meetings/q1'), doc('work/meetings/q2'), doc('todo'), doc('a/b/c')]);
    expect(outline(tree)).toEqual([{ a: [{ b: ['c'] }] }, { 'work*': [{ meetings: ['q1', 'q2'] }, 'ideas'] }, 'todo']);
  });

  it('counts pages below each node', () => {
    const tree = buildTree([doc('work'), doc('work/ideas'), doc('work/meetings/q1')]);
    expect(findNode(tree, 'work')).toMatchObject({ isPage: true, descendants: 2 });
    expect(findNode(tree, 'work/meetings')).toMatchObject({ isPage: false, descendants: 1 });
  });

  it('ignores empty documents', () => {
    expect(buildTree([doc('a', ''), doc('b/c', '')])).toEqual([]);
  });

  it('finds nothing for unknown slugs', () => {
    expect(findNode(buildTree([doc('a/b')]), 'a/x')).toBeUndefined();
    expect(findNode(buildTree([doc('a/b')]), 'workshop')).toBeUndefined();
  });
});

describe('storage', () => {
  it('lists only documents below the slug', async () => {
    await put('work');
    await put('work/ideas');
    await put('work/meetings/q1');
    await put('workshop');
    expect((await listDescendants('work')).map((d) => d.slug).sort()).toEqual(['work/ideas', 'work/meetings/q1']);
  });

  it('deletes a folder with its page and descendants, nothing else', async () => {
    await put('work');
    await put('work/ideas');
    await put('work/meetings/q1');
    await put('workshop');
    expect(await deleteFolder('work')).toBe(3);
    expect((await db.documents.toArray()).map((d) => d.slug)).toEqual(['workshop']);
  });

  it('deletes a folder that has no page of its own', async () => {
    await put('a/b');
    expect(await deleteFolder('a')).toBe(1);
    expect(await findDocument('a/b')).toBeUndefined();
  });
});
