# Agent Rules — WisprVibe (Windows)

## Git commits and PRs — NO AI ATTRIBUTION (mandatory)

- NEVER add `Co-authored-by: Cursor`, `Co-authored-by: cursoragent@cursor.com`, `Made-with: Cursor`, `Generated-by`, or ANY AI/agent attribution trailer or footer to commits, commit messages, or pull requests.
- Never mention Cursor, AI, agents, or assistants in commit messages or PR descriptions.
- Commit messages contain only the subject/body describing the change itself.
- If a hook or tool injects such a trailer, strip it (amend with hooks disabled if needed) before finishing.

## Repo notes

- Windows-only codebase; the macOS app and website live in the separate `wisprvibe` repo.
- Whisper binaries in `resources/whisper/` are NOT committed — run `npm run bundle:whisper` (downloads the prebuilt whisper.cpp Windows package).
- Build the installer with `npm run build:win` (bumps version, renders icons, validates, packages NSIS).
- Upload releases to R2: `npx wrangler r2 object put wisprvibe/<file> --file release/<file> --remote`.
