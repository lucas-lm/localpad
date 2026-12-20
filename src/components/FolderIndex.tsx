import type { ReactNode } from 'react';
import type { FolderEntry } from '../lib/folders';
import { Link } from '../lib/router';
import { slugToPath } from '../lib/slug';

type Props = {
  slug: string;
  entries: FolderEntry[];
  open: boolean;
  onToggle: (open: boolean) => void;
  /** Extra controls shown next to the summary, e.g. a delete button. */
  actions?: ReactNode;
};

/** Direct children of a page: sub-pages and sub-folders, one level deep. */
export function FolderIndex({ slug, entries, open, onToggle, actions }: Props) {
  if (entries.length === 0) return null;
  const n = entries.length;
  return (
    <details
      className="folder-index"
      open={open}
      onToggle={(e) => onToggle((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span className="folder-summary">
          <FolderIcon />
          <span>
            {n} item{n === 1 ? '' : 's'} in <code>/{slug}</code>
          </span>
        </span>
        {actions && <span className="folder-actions">{actions}</span>}
      </summary>
      <ul className="folder-list">
        {entries.map((entry) => (
          <li key={entry.slug}>
            <Link
              to={slugToPath(entry.slug)}
              className="folder-entry"
              title={`/${entry.slug}`}
            >
              {entry.descendants > 0 ? <FolderIcon /> : <PageIcon />}
              <span className="folder-entry-name">{entry.name}</span>
              {entry.descendants > 0 && (
                <span className="folder-entry-count" aria-label={`${entry.descendants} pages inside`}>
                  {entry.descendants}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function FolderIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
    </svg>
  );
}

function PageIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </svg>
  );
}
