import { db, type Document } from './db';

function newId(): string {
  return crypto.randomUUID();
}

/** Returns the stored document for a slug, if any. Visiting a URL no longer creates one. */
export async function findDocument(slug: string): Promise<Document | undefined> {
  return db.documents.where('slug').equals(slug).first();
}

/** In-memory document for a slug that has not been saved yet. It is stored on its first non-empty save. */
export function draftDocument(slug: string): Document {
  const now = Date.now();
  return { id: newId(), slug, content: '', createdAt: now, updatedAt: now };
}

/**
 * Saves the content. The document is created on its first non-empty save, and
 * recreated if it was deleted in another tab while open here, so typed text is
 * never lost. Saving empty content removes the document: an empty page does not
 * exist, which keeps visited-but-unused URLs (and folders) from leaving records.
 */
export async function saveDocumentContent(doc: Pick<Document, 'id' | 'slug' | 'createdAt'>, content: string): Promise<number> {
  const updatedAt = Date.now();
  await db.transaction('rw', db.documents, async () => {
    if (content === '') {
      await db.documents.where('slug').equals(doc.slug).delete();
      return;
    }
    const changed = await db.documents.update(doc.id, { content, updatedAt });
    if (changed === 0) {
      const sameSlug = await db.documents.where('slug').equals(doc.slug).first();
      if (sameSlug) {
        await db.documents.update(sameSlug.id, { content, updatedAt });
      } else {
        await db.documents.add({ id: doc.id, slug: doc.slug, content, createdAt: doc.createdAt, updatedAt });
      }
    }
  });
  return updatedAt;
}

export async function deleteDocument(id: string): Promise<void> {
  await db.documents.delete(id);
}

export async function listDocuments(): Promise<Document[]> {
  return db.documents.orderBy('updatedAt').reverse().toArray();
}
