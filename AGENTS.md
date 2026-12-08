# AGENTS.md

## Agent skills

### Issue tracker

Issues live as GitHub issues in TroelsSchmidt/tower-atc, managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.

## Windows/PowerShell environment

- `npm run <script>` prints a spurious `npm notice run ...` line to stderr that PowerShell surfaces as a `NativeCommandError`; this doesn't mean the script failed — check the actual output beneath that line.
- Each `git worktree add` creates a checkout that does **not** share `node_modules` with the main checkout. Run `npm install` in a new worktree before running any npm script there.
- `git commit -m "..."` fails under PowerShell when the message contains angle brackets (e.g. a `Co-authored-by: Name <email>` trailer). Write the message to a file and use `git commit -F <path>` instead.
- A worktree session's local `main` ref can lag `origin/main`. Before diffing or rebasing against `main`, `git fetch origin main` and use `origin/main` (e.g. `origin/main...HEAD`), not the local ref.
