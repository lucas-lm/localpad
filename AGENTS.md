# AGENTS.md

Instructions for AI coding agents (and humans) working on this repository. See the [README](README.md) for what LocalPad is and how it's structured.

## Before committing

```bash
npm test        # must pass
npm run build   # type-checks and builds; must pass
```

Both run in CI on every push to `main`, which deploys to GitHub Pages.

## Branches: Conventional Branch

Name branches `<type>/<short-description>`, in lowercase kebab-case:

```
feat/folders
fix/autosave-on-tab-close
docs/agents-md
```

Use the same types as commits (below). Keep one topic per branch: if unrelated work comes up, start another branch from `main` for it.

## Commits: Conventional Commits

Follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<optional scope>): <description>

<optional body>

<optional footer(s)>
```

- **Types:** `feat` (new behavior), `fix` (bug fix), `docs`, `refactor` (no behavior change), `perf`, `test`, `style` (formatting only), `build`, `ci`, `chore`.
- **Scope** (optional) names the area touched, such as `editor`, `home`, `folders`, `backup`, `pwa` or `sidebar`.
- **Description:** imperative mood, lowercase, no trailing period, about 72 characters at most, e.g. `feat(editor): show the page path as a clickable breadcrumb`.
- **Body:** explain *why* and what the user notices, not a line-by-line list of the diff. Wrap at about 72 characters.
- **Breaking changes:** add `!` after the type or scope (`feat(backup)!: …`) and a `BREAKING CHANGE:` footer. Anything that changes the backup format or the IndexedDB schema needs a note on how existing data is handled.
- Keep commits focused: one logical change each, and each one should pass tests and build on its own.
- A fix to something introduced earlier on the same unmerged branch belongs in that commit (`git commit --fixup` plus an autosquash rebase) rather than in a separate `fix:` commit, as long as the branch hasn't been shared yet.
