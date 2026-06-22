# history-tools

Relocate Claude Code **CLI** session history when you move or rename a project
directory, so `claude --resume` and `claude --continue` keep finding it.

## Why

The Claude Code CLI stores conversation history under `~/.claude/projects/`, one
subdirectory per project. The subdirectory name is derived from the project's
**absolute path**, with every non-alphanumeric character replaced by `-`:

```
/Users/me/Cornell Tech/proj   ->   ~/.claude/projects/-Users-me-Cornell-Tech-proj
```

When you move or rename the project, its absolute path changes, so the encoded
directory name no longer matches — and `--resume` / `--continue` can't find your
old history. This tool migrates that history to the directory matching the new
path.

> **The encoding is lossy.** `/`, spaces and `-` all collapse to `-`, so it
> cannot be reversed. This tool never tries to reverse it: it encodes **forward**
> and confirms the source directory against the real `cwd` recorded inside the
> session `.jsonl` files (ground truth).

## What it does

1. Finds the source directory for `OLD_PATH` — first by the encoded name, then,
   if needed, by scanning for a session whose recorded `cwd` equals `OLD_PATH`.
2. Renames it to the directory name encoding `NEW_PATH`.
3. Rewrites the `cwd` field inside the session `.jsonl` files from `OLD_PATH` to
   `NEW_PATH`, so resume matches both by directory name **and** by file contents.

## Usage

### As a slash command

```
/relocate-history <OLD_PATH> <NEW_PATH>
```

It always runs a **dry-run** first, shows you the plan, and asks for
confirmation before applying.

### From the terminal

```bash
# Preview only (default is a safe dry-run — makes no changes):
node scripts/relocate-history.mjs "/Users/me/old place/proj" "/Users/me/new-place/proj"

# Apply, taking a backup of the source dir first:
node scripts/relocate-history.mjs "/Users/me/old place/proj" "/Users/me/new-place/proj" --apply --backup
```

### Options

| Option                | Description                                                        |
| --------------------- | ----------------------------------------------------------------- |
| _(none)_              | Dry-run: print the plan, change nothing. **This is the default.** |
| `--apply`             | Actually perform the changes.                                     |
| `--backup`            | Copy the source dir to `<name>.bak-<timestamp>` before changing.  |
| `--merge`             | If the target dir already exists, merge into it (see below).      |
| `--projects-dir <p>`  | Override the projects dir (default `~/.claude/projects`). Testing. |
| `-h`, `--help`        | Show help.                                                        |

## Safety

- **Dry-run by default.** Nothing changes unless you pass `--apply`.
- **Never overwrites.** If the target directory already exists and is non-empty,
  the tool refuses and tells you to re-run with `--merge`.
- **Idempotent.** Running it again after a successful migration is a no-op.
- **Clear errors** when the source history can't be found.
- `--backup` keeps a timestamped copy of the original directory.

## Scope and caveats

- This tool targets the **CLI** history store at `~/.claude/projects`. The Claude
  **Desktop app** and the **VS Code extension** may keep their own separate
  history; this tool does not touch those.
- Recent Claude Code versions include an in-session **`/cd`** command to change
  the working directory mid-conversation. This tool is complementary: use it for
  history you've **already moved**, for **batch** migrations, or in
  **scriptable / non-interactive** workflows.
- The encoding rule was confirmed empirically against real
  `~/.claude/projects` data, but Claude Code is evolving — if a future version
  changes how it stores history, re-verify before relying on bulk runs.

## Tests

```bash
node --test
```

Zero runtime dependencies; requires Node 18+.
