# Changelog

## 0.1.1 · 2026-12-15

- Recognize a verified empty discussion in counts, reply lists, threads and snapshots. Unavailable discussions retain an unknown total.
- Recover a public description when Telegram marks the post body as unsupported. Verify the channel and post ID and mark the text as a potentially shortened preview.
- Limit description checks to five per run and skip them for statistics-only and offline reads.

## 0.1.0 · 2026-12-15

First public release of Telegram Reader Skill.

- Read a public Telegram post or channel feed by link or handle.
- Inspect views, emoji reactions, links and visible attribution.
- Follow public comments across pages, open a specific reply or rank discussion threads.
- Save a local snapshot and search it offline by text or calendar date.
