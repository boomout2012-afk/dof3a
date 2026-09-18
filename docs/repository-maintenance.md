# Repository maintenance

Keep application code in `src`, public assets in `public`, maintained commands in
`scripts`, database changes in `supabase/migrations`, and operational instructions
in `docs`. `.planning` contains project decisions and verification records.

Credentials, build output, temporary database clusters, browser reports, CLI state,
Office lock files and agent worktrees are local files, not source. `.gitignore`
keeps them out of commits; `.vercelignore` also excludes them from CLI deployments.
Use `.env.example` as the shared environment template.

The September 18 cleanup removed tracked Google OAuth/token files, local agent
settings, a shell manifest, a CLI cache and an Office lock file from Git while
preserving their local copies. The stray `50%` file, generated embedding query,
and old nested worktree context were preserved in the ignored directory
`.artifacts/repo-cleanup-20260918/`.

Removing credentials from the current tree does not remove Git history or revoke
credentials. Previously exposed credentials need rotation at their issuing service.
Do not rewrite shared Git history or erase local credentials as routine cleanup.

The `.gsd` directory in the owner's workspace is a junction to an external GSD
project directory. Never recursively delete it as build clutter. The owner's
existing edited partnership document and deleted knowledge file are unrelated
local changes and are preserved separately from this cleanup.
