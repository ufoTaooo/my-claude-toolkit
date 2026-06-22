---
description: Move Claude Code session history after you move or rename a project directory.
argument-hint: <OLD_PATH> <NEW_PATH> [--apply] [--backup] [--merge]
allowed-tools: Bash(node:*)
---

You are running the `relocate-history` tool, which moves Claude Code CLI session
history from the `~/.claude/projects/` directory encoding an OLD project path to
the one encoding a NEW project path, so `claude --resume` / `--continue` keep
finding it after a move or rename.

The script lives at `${CLAUDE_PLUGIN_ROOT}/scripts/relocate-history.mjs` and is a
zero-dependency Node script.

Arguments provided by the user: `$ARGUMENTS`

Do the following:

1. If the user did not provide two paths (OLD_PATH and NEW_PATH), ask for them.
   Both must be absolute paths. Do not guess them.

2. **Always run a dry-run first** (never pass `--apply` on the first run):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/relocate-history.mjs" "<OLD_PATH>" "<NEW_PATH>"
   ```

   Pass through any of `--backup` / `--merge` the user supplied, but NOT
   `--apply` yet.

3. Show the dry-run output and briefly explain what will happen (which directory
   gets renamed, how many session files will have their `cwd` rewritten, and any
   warnings such as a target collision or an unconfirmed source match).

4. Ask the user to confirm before making changes. Only after explicit
   confirmation, re-run the exact same command **with `--apply` added**.
   Recommend `--backup` if they did not already include it.

5. If the dry-run reported an error (source not found, non-empty target without
   `--merge`, etc.), explain it and suggest the fix rather than forcing changes.

Never pass `--apply` without first showing the dry-run and getting confirmation.
