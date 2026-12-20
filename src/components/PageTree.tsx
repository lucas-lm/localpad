import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ancestors, type TreeNode } from '../lib/folders';
import { Link } from '../lib/router';
import { slugToPath } from '../lib/slug';

type Props = {
  tree: TreeNode[];
  currentSlug: string;
  /** Called when a page link is followed (e.g. to close the panel on small screens). */
  onOpen?: () => void;
  onDeleteFolder: (slug: string) => void;
};

type Row = { node: TreeNode; level: number; parent: string | null; posinset: number; setsize: number };

const EXPANDED_KEY = 'localpad:tree-expanded';

function loadExpanded(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((s) => typeof s === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveExpanded(expanded: Set<string>) {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]));
  } catch {
    // Storage unavailable: expansion just isn't remembered.
  }
}

const isFolder = (node: TreeNode) => node.children.length > 0;

/** Rows currently visible: every node whose ancestors are all expanded, in display order. */
function visibleRows(tree: TreeNode[], expanded: Set<string>): Row[] {
  const rows: Row[] = [];
  const walk = (nodes: TreeNode[], level: number, parent: string | null) => {
    nodes.forEach((node, i) => {
      rows.push({ node, level, parent, posinset: i + 1, setsize: nodes.length });
      if (isFolder(node) && expanded.has(node.slug)) walk(node.children, level + 1, node.slug);
    });
  };
  walk(tree, 1, null);
  return rows;
}

/**
 * File-explorer style tree of every page and folder (WAI-ARIA tree pattern).
 * Keyboard: Up/Down move, Right expands or enters a folder, Left collapses or goes
 * to the parent, Home/End jump, Enter opens, Delete deletes the focused folder.
 */
export function PageTree({ tree, currentSlug, onOpen, onDeleteFolder }: Props) {
  const [expanded, setExpanded] = useState(loadExpanded);
  const [focused, setFocused] = useState<string | null>(null);
  const items = useRef(new Map<string, HTMLAnchorElement>());

  // Reveal the open page: expand every folder on its path, itself included,
  // so its own children are listed too.
  useEffect(() => {
    setExpanded((prev) => {
      const missing = ancestors(currentSlug).filter((c) => !prev.has(c.slug));
      if (missing.length === 0) return prev;
      const next = new Set(prev);
      missing.forEach((c) => next.add(c.slug));
      saveExpanded(next);
      return next;
    });
  }, [currentSlug]);

  const rows = useMemo(() => visibleRows(tree, expanded), [tree, expanded]);

  // The single tab stop: the focused row, else the open page, else the first row.
  const tabStop =
    rows.find((r) => r.node.slug === focused)?.node.slug ??
    rows.find((r) => r.node.slug === currentSlug)?.node.slug ??
    rows[0]?.node.slug;

  // Keep the open page in view.
  useEffect(() => {
    items.current.get(currentSlug)?.scrollIntoView({ block: 'nearest' });
  }, [currentSlug, rows]);

  const setOpen = (slug: string, open: boolean) => {
    setExpanded((prev) => {
      if (prev.has(slug) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(slug);
      else next.delete(slug);
      saveExpanded(next);
      return next;
    });
  };

  const focus = (slug: string | null | undefined) => {
    if (!slug) return;
    setFocused(slug);
    items.current.get(slug)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = rows.findIndex((r) => r.node.slug === focused);
    const row = rows[index];
    if (!row) return;
    const { node } = row;
    const open = expanded.has(node.slug);
    switch (e.key) {
      case 'ArrowDown':
        focus(rows[index + 1]?.node.slug);
        break;
      case 'ArrowUp':
        focus(rows[index - 1]?.node.slug);
        break;
      case 'Home':
        focus(rows[0]?.node.slug);
        break;
      case 'End':
        focus(rows[rows.length - 1]?.node.slug);
        break;
      case 'ArrowRight':
        if (!isFolder(node)) return;
        if (open) focus(node.children[0]?.slug);
        else setOpen(node.slug, true);
        break;
      case 'ArrowLeft':
        if (isFolder(node) && open) setOpen(node.slug, false);
        else focus(row.parent);
        break;
      case 'Delete':
        if (!isFolder(node)) return;
        onDeleteFolder(node.slug);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <div className="tree" role="tree" aria-label="Pages" onKeyDown={onKeyDown}>
      {rows.map(({ node, level, posinset, setsize }) => {
        const folder = isFolder(node);
        const open = folder && expanded.has(node.slug);
        const current = node.slug === currentSlug;
        return (
          <div key={node.slug} role="none" className={`tree-row${current ? ' tree-row-current' : ''}`}>
            <Link
              ref={(el: HTMLAnchorElement | null) => {
                if (el) items.current.set(node.slug, el);
                else items.current.delete(node.slug);
              }}
              to={slugToPath(node.slug)}
              role="treeitem"
              aria-level={level}
              aria-posinset={posinset}
              aria-setsize={setsize}
              aria-expanded={folder ? open : undefined}
              aria-selected={current}
              aria-current={current ? 'page' : undefined}
              tabIndex={node.slug === tabStop ? 0 : -1}
              className="tree-item"
              style={{ paddingLeft: `${4 + (level - 1) * 14}px` }}
              title={`/${node.slug}`}
              onFocus={() => setFocused(node.slug)}
              onClick={(e) => {
                // Opening a folder also unfolds it, like a file explorer.
                if (folder && !e.defaultPrevented) setOpen(node.slug, true);
                onOpen?.();
              }}
            >
              <span
                className={`tree-twisty${folder ? '' : ' tree-twisty-leaf'}`}
                aria-hidden="true"
                onClick={(e) => {
                  if (!folder) return;
                  // The chevron only folds or unfolds; it doesn't open the page.
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(node.slug, !open);
                }}
              >
                {folder && <Chevron open={open} />}
              </span>
              {folder ? <FolderIcon open={open} /> : <PageIcon />}
              <span className={`tree-name${node.isPage || !folder ? '' : ' tree-name-folder-only'}`}>{node.name}</span>
              {folder && <span className="tree-count">{node.descendants}</span>}
            </Link>
            {folder && (
              <button
                type="button"
                className="tree-action"
                tabIndex={-1}
                title={`Delete folder /${node.slug}`}
                aria-label={`Delete folder /${node.slug}`}
                onClick={() => onDeleteFolder(node.slug)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                </svg>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(90deg)' : undefined }}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function FolderIcon({ open }: { open: boolean }) {
  return (
    <svg className="tree-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {open ? (
        <path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v2M3 7v11a1 1 0 0 0 1 1h14l3-8H7l-3 8" />
      ) : (
        <path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      )}
    </svg>
  );
}

function PageIcon() {
  return (
    <svg className="tree-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </svg>
  );
}
