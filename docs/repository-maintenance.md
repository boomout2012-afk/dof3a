# Repository maintenance

Keep application code in `src`, public assets in `public`, maintained commands in
`scripts`, database changes in `supabase/migrations`, and operational instructions
in `docs`. Payment contracts live in [payments/database.md](payments/database.md),
visual guidance in [design.md](design.md), and release records in `docs/releases`.
Agent-specific plans, instructions, and workspace metadata are not part of the
maintained repository.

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

Useful database, design, and audit documents were moved into `docs`; obsolete
agent plans and instructions were removed. The historical HTML audit is under
[audits/dof3a-security-audit.html](audits/dof3a-security-audit.html).

Before removing local generated directories, check for junctions or symbolic links
and verify resolved paths remain within the workspace. Never recursively delete
an external link target. Preserve personal documents, local credentials, and
verification artifacts while they are in use.
