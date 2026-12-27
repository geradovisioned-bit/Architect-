# CONTENT_GUIDE.md — Versioning & Authoring YAML Curriculum

All curriculum content lives under `/content/*.yaml` and is validated on server startup without wiping SQLite progress.

## Golden Rules
1. **Immutable IDs:** Never reuse or delete existing `id` values (`LES-101`, `WB-P1`, `RES-001`). Deprecate obsolete entries rather than deleting them so historical SQLite attempts and disputes remain valid.
2. **Bump `version` on Edits:** When fixing a flawed quiz question (for example, resolving a `Question-Fixed` dispute), bump the file's semver `version` and have the learner take a clean retest from a different pool.
3. **Quiz Bank Ratio (≥3×):** Every quiz in `content/quizzes.yaml` must provide at least `draw_count * 3` distinct, non-paraphrased questions balanced across `primary`, `retest_a`, and `retest_b`. Startup validation rejects any quiz below this ratio.
4. **Source Citations & `[UNVERIFIED]`:** Every lesson must cite an official source. Mark any unverified law, cost, link, or section number explicitly as `[UNVERIFIED]`.
5. **Lab Isolation:** Every hands-on command must run inside an isolated KVM VM or `ip netns` namespace with a dry-run flag and exact rollback command. Never mutate host firewall rules, CA trust stores, or host disks.
