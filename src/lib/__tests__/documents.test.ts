import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { deleteDocument, draftDocument, findDocument, listDocuments, saveDocumentContent } from '../documents';
import { createBackup, importDocuments, parseBackup } from '../backup';
import { normalizeSlug, slugToPath } from '../slug';

beforeEach(async () => {
  await db.documents.clear();
});

/** Stores a document with the given content and returns it. */
async function put(slug: string, content = 'x') {
  const draft = draftDocument(slug);
  await saveDocumentContent(draft, content);
  return (await findDocument(slug))!;
}

describe('slug', () => {
  it('normalizes URL paths', () => {
    expect(normalizeSlug('/meeting')).toBe('meeting');
    expect(normalizeSlug('/Project Ideas/')).toBe('project-ideas');
    expect(normalizeSlug('/work//Meeting%20Notes')).toBe('work/meeting-notes');
    expect(normalizeSlug('/')).toBe('');
    expect(normalizeSlug('/%E0%A4%A')).toBe('%e0%a4%a');
  });

  it('builds encoded paths', () => {
    expect(slugToPath('work/café')).toBe('/work/caf%C3%A9');
  });
});

describe('documents', () => {
  it('does not store anything for an unknown slug until it is saved', async () => {
    expect(await findDocument('todo')).toBeUndefined();
    const draft = draftDocument('todo');
    expect(draft.content).toBe('');
    expect(await db.documents.count()).toBe(0);
    await saveDocumentContent(draft, 'buy bread');
    expect((await findDocument('todo'))?.id).toBe(draft.id);
  });

  it('does not store an empty draft', async () => {
    await saveDocumentContent(draftDocument('todo'), '');
    expect(await db.documents.count()).toBe(0);
  });

  it('removes the document when its content is cleared', async () => {
    const doc = await put('todo', 'buy bread');
    await saveDocumentContent(doc, '');
    expect(await findDocument('todo')).toBeUndefined();
  });

  it('saves to the existing document without duplicating it', async () => {
    const a = await put('todo', 'buy bread');
    await saveDocumentContent(draftDocument('todo'), 'buy milk'); // e.g. a draft from another tab
    expect(await db.documents.count()).toBe(1);
    expect((await findDocument('todo'))?.id).toBe(a.id);
    expect((await findDocument('todo'))?.content).toBe('buy milk');
  });

  it('updates updatedAt on save', async () => {
    const doc = await put('a');
    const ts = await saveDocumentContent(doc, 'hi');
    const stored = await db.documents.get(doc.id);
    expect(stored?.updatedAt).toBe(ts);
    expect(ts).toBeGreaterThanOrEqual(doc.updatedAt);
  });

  it('recreates the document if it was deleted in another tab', async () => {
    const doc = await put('a');
    await deleteDocument(doc.id);
    await saveDocumentContent(doc, 'still here');
    expect((await findDocument('a'))?.content).toBe('still here');
  });

  it('lists by most recently updated', async () => {
    const a = await put('a');
    await put('b');
    await new Promise((r) => setTimeout(r, 5));
    await saveDocumentContent(a, 'new');
    expect((await listDocuments()).map((d) => d.slug)).toEqual(['a', 'b']);
  });
});

describe('backup', () => {
  it('exports and restores all documents', async () => {
    await put('a', 'content A');
    await put('b');
    const json = JSON.stringify(await createBackup());

    await db.documents.clear();
    const result = await importDocuments(parseBackup(json));
    expect(result).toEqual({ added: 2, updated: 0, skipped: 0 });
    expect((await findDocument('a'))?.content).toBe('content A');
  });

  it('replaces only when the imported version is newer', async () => {
    const local = await put('a', 'local');
    const stored = (await db.documents.get(local.id))!;

    const older = { ...stored, id: 'x1', content: 'old', updatedAt: stored.updatedAt - 1000 };
    expect(await importDocuments([older])).toEqual({ added: 0, updated: 0, skipped: 1 });
    expect((await db.documents.get(local.id))?.content).toBe('local');

    const newer = { ...stored, id: 'x2', content: 'new', updatedAt: stored.updatedAt + 1000 };
    expect(await importDocuments([newer])).toEqual({ added: 0, updated: 1, skipped: 0 });
    expect((await db.documents.get(local.id))?.content).toBe('new');
  });

  it('rejects invalid files', () => {
    expect(() => parseBackup('not json')).toThrow('valid JSON');
    expect(() => parseBackup('{"foo":1}')).toThrow('not a LocalPad backup');
    expect(() => parseBackup('{"format":"localpad-backup","version":99,"documents":[]}')).toThrow('newer version');
  });

  it('skips malformed entries and normalizes slugs', () => {
    const docs = parseBackup(
      JSON.stringify({
        format: 'localpad-backup',
        version: 1,
        documents: [{ slug: '/Meeting Notes', content: 'x' }, { slug: '', content: 'y' }, { slug: 'z' }, null],
      }),
    );
    expect(docs).toHaveLength(1);
    expect(docs[0].slug).toBe('meeting-notes');
  });
});
