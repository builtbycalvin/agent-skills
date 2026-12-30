# Working on agent-skills

## Edit and test in this repository

- Treat the files under `skills/` in this checkout as the source of truth. Make changes here, including fixes discovered during testing.
- Run helpers directly from the checkout. Use `node --test skills/*/scripts/*.test.mjs` for the repository suite. For agent trials, point the agent at the checkout's SKILL.md or use an isolated temporary installation.
- Never edit, copy, move, delete or symlink installed skills by hand. Do not edit the skills CLI lockfile. This includes `~/.agents/skills`, `~/.claude/skills` and `~/.codex/skills`.
- A request to change this repository does not authorize a machine-wide installation or a rollout.

## Manage installations with npx skills

Use `npx skills` for installation, updates, migrations and removal on each machine. Wait until the intended revision is published and the user requests rollout. Use the canonical source `builtbycalvin/agent-skills`. Check the installed CLI help for current flags.

1. Inspect the installed names, sources and any local changes. Preserve unrelated skills and user edits.
2. Install the requested skills with `npx skills add builtbycalvin/agent-skills -g --skill <names> -a codex claude-code` or update selected existing skills with `npx skills update <names> -g`. Respect the requested agent and scope.
3. Verify the installed source, skill discovery and a harmless command. For a rename, check project references and scheduled commands before retiring old names with `npx skills remove <names> -g -a codex claude-code`.
4. Report what changed in the repository separately from what changed on the machine.

Keep account bindings, recovery files and credentials outside this public repository.
