# Changelog

## 0.3.4 · 2026-12-26

- On Ubuntu, check both guides and compare the install ZIP byte for byte with a fresh build by Skill Publisher 0.8.1.
- Give each build a distinct output key. Require a successful matrix and matching SHA-256 values. Identify missing or malformed digests by build.
- Keep the install ZIP identical to 0.3.3.

## 0.3.3 · 2026-12-26

- Use `ZIP_STORED` for the install archive. The ZIP is larger and has a new checksum. Installed files are identical to 0.3.2.
- Compare ZIP SHA-256 across Ubuntu, macOS and Windows. Fail the comparison for missing, malformed or different hashes.
- Pin the bilingual guide check to Skill Publisher 0.8.0.

## 0.3.2 · 2026-12-26

- Check both READMEs on Ubuntu with Skill Publisher 0.7.2 pinned to its release commit. Missing language links, first requests or examples now fail CI.
- Keep the existing Node.js 20, 22 and 24 checks on Ubuntu, Windows and macOS. The reader, all seven install files and the ZIP are identical to 0.3.1.

## 0.3.1 · 2026-12-26

- Switch between the [English](README.md) and [Russian](README.ru.md) guides at the top of either README.
- Start with a copyable request, then explore 12 prompts and three conversations about posts, audience engagement and public discussions.
- Documentation only. The reader, skill instructions and install ZIP are identical to 0.3.0. Existing users can keep their installation.

## 0.3.0 · 2026-12-26

- Read a specific public comment directly when the Telegram widget supports it. Use `--no-post` to skip the original post. Verify comment identities and continue through short pages when a cursor is available.
- Add experimental public group samples by date and time zone. Follow verified same-group references only on request. Report partial coverage and keep distinct messages with identical text.
- Add an optional private cache for repeat reads and changes. Storing group message text requires `--cache-text`.
- Add `--metrics-only` for numerical reports, tables, thread sizes and group counts. Document host permissions and remove automatic browser fallback.
- **Upgrade** · Replace the entire skill folder. Supply absolute local paths unless the host sets `TELEGRAM_READER_DATA_DIR`. Choose a private cache directory (0700 on POSIX). Hidden output folders and linked files are rejected.

## 0.2.3 · 2026-12-15

- Clarify how to request a single comment, a reply branch or the whole discussion.
- Accept a matching comment ID in the link and `--thread` in one call. Reject conflicting IDs before fetching, even for adjacent 20-digit values.

## 0.2.2 · 2026-12-15

- Include the MIT notice in both folder and ZIP installations. Declare the license in the skill header.
- Test the exact four installed files, validate both copies of the notice and verify repeatable ZIP builds.
- Separate the requirements for Skills CLI and the reader. Update installation, upgrade and packaging instructions and refresh instruction size measurements.
- Keep parsing, network behavior, public invocation and report formats unchanged.

## 0.2.1 · 2026-12-15

- Install only the reader, skill instructions and Codex UI metadata through Skills CLI. Parsing and output formats are unchanged.
- Move the skill to `.agents/skills/telegram-reader-skill/`. If you cloned directly into a skills directory, follow the [migration instructions](README.md#install) before updating.
- Test a standalone installation and configure offline checks for three operating systems and three Node.js versions.
- Document personal installation, explicit invocation and measured output sizes.

## 0.2.0 · 2026-12-15

- Add compact post tables and local engagement summaries with explicit coverage, rounded values and separate paid stars.
- Select post and comment metadata with `--fields`. Bound UTF-8 output with `--max-bytes`, preserving whole records or reply branches.
- Support explicit comment counts for up to 20 posts in report modes. Existing count commands keep the five-post limit.
- Shorten agent instructions. Add a synthetic offline benchmark, report tests and a three-platform CI template.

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
