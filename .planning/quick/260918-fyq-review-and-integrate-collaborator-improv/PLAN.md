# Collaborator integration, review and repository cleanup

1. Fetch and pull GitHub main; preserve existing local document edits and the
   deleted runtime knowledge file. Review the newer unmerged collaborator commit
   on an integration branch.
2. Review admin/auth, student/chat/quiz and database changes independently. Fix
   confirmed defects with regressions; inspect dependency and deployment health.
3. Remove tracked local credentials and generated artifacts from version control,
   preserving needed local copies and archiving ambiguous artifacts.
4. Verify unit, lint, build, database, HTTP and browser workflows. Prepare a ready
   production candidate before coordinating the missing database migration.
5. Merge the reviewed result to main, verify hosted behavior and leave a documented
   clean source tree with any unrelated user work preserved.

Current evidence: PRs 1–3 are merged in origin/main ac587e1; collaborator commit
f9d864f remained unmerged and is now included locally. Production deployments by
the collaborator were blocked by Vercel collaboration rules. Migration003 is
missing from the connected database; admin memberships exist without a recorded
migration history entry. These require a coordinated release, not a blind push.
