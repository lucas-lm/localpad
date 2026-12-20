import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Document } from '../lib/db';
import { deleteDocument, draftDocument, findDocument, saveDocumentContent } from '../lib/documents';
import { Link, navigate } from '../lib/router';
import { Logo } from '../components/Logo';
import { useOnline } from '../lib/useOnline';
import { useConfirm } from '../components/ConfirmDialog';
import { ThemeToggle } from '../lib/theme';
import { ancestors, deleteFolder, folderChildren, listDescendants } from '../lib/folders';
import { FolderIndex } from '../components/FolderIndex';
import { slugToPath } from '../lib/slug';

type SaveStatus = 'loading' | 'saved' | 'pending' | 'saving' | 'error';

const SAVE_DELAY_MS = 400;
const RETRY_DELAY_MS = 3000;

const STATUS_LABEL: Record<SaveStatus, string> = {
  loading: 'Loading…',
  saved: 'Saved',
  pending: 'Editing…',
  saving: 'Saving…',
  error: 'Save failed. Retrying…',
};

export function EditorPage({ slug }: { slug: string }) {
  /** True once the stored document (or a fresh draft) has been loaded. */
  const [ready, setReady] = useState(false);
  /** Children panel: open by default when the page has no content of its own. */
  const [indexOpen, setIndexOpen] = useState(false);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<SaveStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const online = useOnline();
  const [confirm, confirmDialog] = useConfirm();

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const docRef = useRef<Document | null>(null);
  /** Current editor text (without waiting for a re-render). */
  const textRef = useRef('');
  /** Last content known to be stored in IndexedDB. */
  const savedRef = useRef('');
  const timerRef = useRef<number | undefined>(undefined);
  /** Save queue: ensures writes never overlap. */
  const chainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    document.title = `/${slug} · LocalPad`;
    let cancelled = false;
    findDocument(slug)
      .then((stored) => {
        if (cancelled) return;
        const d = stored ?? draftDocument(slug);
        docRef.current = d;
        textRef.current = d.content;
        savedRef.current = d.content;
        setReady(true);
        setIndexOpen(d.content === '');
        setText(d.content);
        setStatus('saved');
        requestAnimationFrame(() => textareaRef.current?.focus());
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setLoadError('Could not open this browser\'s local storage.');
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const flush = useCallback(() => {
    window.clearTimeout(timerRef.current);
    const run = async () => {
      const d = docRef.current;
      const content = textRef.current;
      if (!d || content === savedRef.current) return;
      setStatus('saving');
      try {
        await saveDocumentContent(d, content);
        savedRef.current = content;
        setStatus(textRef.current === content ? 'saved' : 'pending');
      } catch (err) {
        console.error(err);
        setStatus('error');
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(flush, RETRY_DELAY_MS);
      }
    };
    chainRef.current = chainRef.current.then(run);
    return chainRef.current;
  }, []);

  // Save when leaving the page, switching tabs/apps, or navigating to another document.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, [flush]);

  // Sync with other tabs: apply external changes when there are no pending local edits.
  // Followed by slug, not id: another tab may create (or delete) this page at any time.
  // undefined = still loading, null = no stored document for this slug.
  const live = useLiveQuery(async () => (await db.documents.where('slug').equals(slug).first()) ?? null, [slug]);
  useEffect(() => {
    if (!ready || live === undefined || !docRef.current) return;
    if (textRef.current !== savedRef.current) return; // unsaved local edits take priority
    if (live) docRef.current = live; // adopt the stored id, e.g. a page created in another tab
    const content = live?.content ?? '';
    if (content === savedRef.current) return;
    const el = textareaRef.current;
    const selection = el && document.activeElement === el ? [el.selectionStart, el.selectionEnd] : null;
    savedRef.current = content;
    textRef.current = content;
    setText(content);
    if (selection && el) {
      requestAnimationFrame(() => el.setSelectionRange(selection[0], selection[1]));
    }
  }, [live, ready]);

  const descendants = useLiveQuery(() => listDescendants(slug), [slug]);
  const children = useMemo(() => folderChildren(slug, descendants ?? []), [slug, descendants]);
  const isFolder = children.length > 0;

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    textRef.current = e.target.value;
    setText(e.target.value);
    setStatus('pending');
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, SAVE_DELAY_MS);
  };

  /** Stops pending saves so they cannot recreate what is about to be deleted. */
  const stopSaving = async () => {
    window.clearTimeout(timerRef.current);
    docRef.current = null;
    await chainRef.current;
  };

  /** Deletes only this page. Its children stay, so the URL keeps working as a folder. */
  const onDelete = async () => {
    if (!docRef.current || !live) return;
    const ok = await confirm({
      title: 'Delete page?',
      message: isFolder ? (
        <>
          The content of <code>/{slug}</code> will be permanently deleted. The pages inside it are kept. This can’t be undone.
        </>
      ) : (
        <>
          <code>/{slug}</code> will be permanently deleted. This can’t be undone.
        </>
      ),
    });
    if (!ok) return;
    await stopSaving();
    await deleteDocument(live.id);
    if (!isFolder) {
      navigate('/');
      return;
    }
    const draft = draftDocument(slug);
    docRef.current = draft;
    textRef.current = '';
    savedRef.current = '';
    setText('');
    setStatus('saved');
    setIndexOpen(true);
  };

  /** Deletes this page and everything below it. */
  const onDeleteFolder = async () => {
    const count = (descendants?.length ?? 0) + (live ? 1 : 0);
    const ok = await confirm({
      title: 'Delete folder?',
      message: (
        <>
          <code>/{slug}</code> and everything inside it ({count} document{count === 1 ? '' : 's'}) will be permanently deleted. This can’t be undone.
        </>
      ),
      confirmLabel: `Delete ${count} document${count === 1 ? '' : 's'}`,
    });
    if (!ok) return;
    await stopSaving();
    await deleteFolder(slug);
    const parent = slug.includes('/') ? slug.slice(0, slug.lastIndexOf('/')) : '';
    navigate(parent ? slugToPath(parent) : '/');
  };

  return (
    <div className="editor-page">
      <header className="topbar">
        <Link to="/" className="brand" title="All documents">
          <Logo size={22} />
          <span className="brand-name">LocalPad</span>
        </Link>
        <Breadcrumb slug={slug} />
        <div className="topbar-right">
          {!online && <span className="pill">Offline</span>}
          <span className={`save-status save-${status}`} role="status" aria-live="polite">
            <span className="dot" aria-hidden="true" />
            <span className="save-label">{STATUS_LABEL[status]}</span>
          </span>
          <ThemeToggle />
          <button className="btn btn-icon" onClick={onDelete} disabled={!live} title="Delete page" aria-label="Delete page">
            <TrashIcon />
          </button>
        </div>
      </header>

      {!loadError && (
        <FolderIndex
          slug={slug}
          entries={children}
          open={indexOpen}
          onToggle={setIndexOpen}
          actions={
            <button
              type="button"
              className="btn btn-small btn-danger-ghost"
              onClick={(e) => {
                e.preventDefault(); // inside <summary>: don't toggle the panel
                void onDeleteFolder();
              }}
            >
              <TrashIcon /> Delete folder
            </button>
          }
        />
      )}

      {loadError ? (
        <p className="error-box">{loadError}</p>
      ) : (
        <textarea
          ref={textareaRef}
          className="editor"
          value={text}
          onChange={onChange}
          disabled={!ready}
          placeholder={
            !ready
              ? ''
              : isFolder
                ? 'Write here to turn this folder into a page. Everything is saved automatically in this browser.'
                : 'Start writing. Everything is saved automatically in this browser.'
          }
          spellCheck={false}
          aria-label={`Contents of /${slug}`}
        />
      )}
      {confirmDialog}
    </div>
  );
}

/** Clickable path: every ancestor opens its folder view, whether or not it has content. */
function Breadcrumb({ slug }: { slug: string }) {
  const crumbs = ancestors(slug);
  return (
    <nav className="crumb" aria-label="Path" title={`/${slug}`}>
      <ol>
        {crumbs.map((c, i) => (
          <li key={c.slug}>
            <span className="crumb-sep" aria-hidden="true">/</span>
            {i === crumbs.length - 1 ? (
              <span aria-current="page">{c.name}</span>
            ) : (
              <Link to={slugToPath(c.slug)}>{c.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
    </svg>
  );
}
