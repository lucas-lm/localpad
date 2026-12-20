import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { listDocuments } from '../lib/documents';
import { buildTree, deleteFolder } from '../lib/folders';
import { isWithin, releaseEditorWithin } from '../lib/activeEditor';
import { navigate } from '../lib/router';
import { isWide, useSidebar } from '../lib/sidebar';
import { slugToPath } from '../lib/slug';
import { useConfirm } from './ConfirmDialog';
import { PageTree } from './PageTree';

/** Collapsible left panel with the tree of every page and folder. */
export function Sidebar({ currentSlug }: { currentSlug: string }) {
  const [open, setOpen] = useSidebar();
  const docs = useLiveQuery(listDocuments, []);
  const tree = useMemo(() => buildTree(docs ?? []), [docs]);
  const [confirm, confirmDialog] = useConfirm();

  // Esc closes the overlay on small screens.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isWide() && !document.querySelector('dialog[open]')) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const onDeleteFolder = async (folder: string) => {
    const count = (docs ?? []).filter((d) => isWithin(d.slug, folder)).length;
    const ok = await confirm({
      title: 'Delete folder?',
      message: (
        <>
          <code>/{folder}</code> and everything inside it ({count} document{count === 1 ? '' : 's'}) will be permanently deleted. This can’t be undone.
        </>
      ),
      confirmLabel: `Delete ${count} document${count === 1 ? '' : 's'}`,
    });
    if (!ok) return;
    await releaseEditorWithin(folder);
    await deleteFolder(folder);
    if (isWithin(currentSlug, folder)) {
      const parent = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
      navigate(parent ? slugToPath(parent) : '/');
    }
  };

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="sidebar" className="sidebar" hidden={!open} aria-label="Pages">
        <div className="sidebar-head">
          <h2>Pages</h2>
          <button className="btn btn-icon sidebar-close" onClick={() => setOpen(false)} title="Hide pages" aria-label="Hide pages">
            <SidebarIcon />
          </button>
        </div>
        <div className="sidebar-body">
          {docs === undefined ? null : tree.length === 0 ? (
            <p className="sidebar-empty">No pages yet. Start writing and this page will show up here.</p>
          ) : (
            <PageTree
              tree={tree}
              currentSlug={currentSlug}
              onOpen={() => {
                if (!isWide()) setOpen(false);
              }}
              onDeleteFolder={onDeleteFolder}
            />
          )}
        </div>
      </aside>
      {confirmDialog}
    </>
  );
}

/** Button for the editor's top bar that shows or hides the panel. */
export function SidebarToggle() {
  const [open, , toggle] = useSidebar();
  return (
    <button
      className="btn btn-icon sidebar-toggle"
      onClick={toggle}
      aria-controls="sidebar"
      aria-expanded={open}
      title={open ? 'Hide pages' : 'Show pages'}
      aria-label={open ? 'Hide pages' : 'Show pages'}
    >
      <SidebarIcon />
    </button>
  );
}

function SidebarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}
