# Telegram Reader Skill for AI Agents

[![Latest release](https://img.shields.io/github/v/release/asv3nd3r/telegram-reader-skill)](https://github.com/asv3nd3r/telegram-reader-skill/releases/latest)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Offline tests](https://github.com/asv3nd3r/telegram-reader-skill/actions/workflows/offline.yml/badge.svg?branch=main)](https://github.com/asv3nd3r/telegram-reader-skill/actions/workflows/offline.yml)

Give **Codex, Claude Code or Antigravity** a public Telegram link. Ask for a digest, compare views and reactions, or follow a conversation across pages of replies. The agent answers in your language and links back to the original messages.

## Install

Run this in your project and choose your agent. Add `--global` to install for all projects.

```sh
npx skills add asv3nd3r/telegram-reader-skill
```

[Download the install ZIP](https://github.com/asv3nd3r/telegram-reader-skill/releases/latest/download/telegram-reader-skill.zip) · [View on Skills.sh](https://www.skills.sh/asv3nd3r/telegram-reader-skill/telegram-reader-skill) · [Skills CLI](https://github.com/vercel-labs/skills)

**Requirements** · Node.js 20+ with built-in modules only. No Telegram login, API key, bot token or npm dependencies. Use only content you are [authorized to process](https://telegram.org/tos/content-licensing).

**Installer** · The `npx` command uses npm and Node.js. [Skills CLI 1.11.0](https://github.com/vercel-labs/skills/blob/v1.11.0/package.json#L160-L162) declares Node.js 22.20+. If you use an earlier supported Node.js runtime, install the ZIP manually.

Or paste this into your agent.

```text
Install https://github.com/asv3nd3r/telegram-reader-skill in this project.
Copy the entire .agents/skills/telegram-reader-skill folder into .agents/skills/
for Codex or Antigravity, or .claude/skills/ for Claude Code.
Keep its subfolders. Do not overwrite an existing installation.
Check that Node.js 20+ is available and run node scripts/read.cjs --help
from the installed skill folder.
```

Start a new chat if needed, then try this.

> Summarize the five latest posts from @telegram. Include a link and the original view count for each post.

<details>
<summary>Manual installation, agent directories and invocation</summary>

Extract the install ZIP or clone the source into a separate working directory.

```sh
git clone --depth 1 https://github.com/asv3nd3r/telegram-reader-skill.git
```

Copy the extracted `telegram-reader-skill` folder or [the skill folder from the clone](.agents/skills/telegram-reader-skill) into one directory below. Keep one copy. The installed path should end in `telegram-reader-skill/SKILL.md`.

| Agent | Project directory | Personal directory | Explicit invocation |
|---|---|---|---|
| [Codex](https://developers.openai.com/codex/skills/) | `.agents/skills/` | `~/.agents/skills/` | `$telegram-reader-skill` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/` | `~/.claude/skills/` | `/telegram-reader-skill` |
| [Antigravity](https://antigravity.google/docs/skills/) | `.agents/skills/` | `~/.gemini/config/skills/` | `/telegram-reader-skill` in the CLI |

`~` means your home folder. On Windows, open `%USERPROFILE%` in File Explorer.

**Upgrading from 0.2.1.** Preserve local edits outside the skills directory. Rerun the CLI install with the original scope, or replace the entire manual installation with the new folder. Check that `LICENSE` is beside `SKILL.md` and run `node scripts/read.cjs --help` there.

**Upgrading from 0.2.0 or earlier** · If you installed through Skills CLI, rerun the install command with the same scope. If you cloned the repository directly into a skills directory, move that clone outside the directory first, preserving any local changes. Then install the new folder as above. A plain `git pull` in the old location would leave the entry point nested too deeply.

</details>

## What to ask

| Goal | Example prompt |
|---|---|
| Read one post | “Translate this Telegram post into English. Keep its paragraphs and list the links behind the text.” |
| Check engagement | “Show views, reactions by emoji and the total number of public comments. Skip the post body.” |
| Follow a conversation | “Here’s a link to a comment. What did the replies say? Cite each reply.” |
| Find active threads | “Show the three largest threads among the latest 200 comments. Tell me how much of the discussion was visible.” |
| Search offline | “Save a local snapshot outside the project. Find comments mentioning pricing and show their parent messages.” |

The agent handles summaries and translation. The reader extracts text, links and visible metadata, verifies message IDs and builds reply trees locally. Ask in your preferred language.

## How much context does a report use?

For the same counters on 20 synthetic posts, one compact table uses **39.9% fewer tokens** than four standard batches.

| Output | Tokens |
|---|---:|
| Four batches of five posts with counters | 1,527 |
| One table with all 20 rows | 918 |
| Aggregate summary without individual rows | 142 |

The summary trades detail for size. These [reproducible measurements](BENCHMARKS.md) count reader output with `o200k_base`. Actual usage varies by content and model. Agent instructions, tool framing and the final answer are excluded.

## Try it offline

From a full clone, run this example against the invented post and comments in `tests/`.

```sh
node .agents/skills/telegram-reader-skill/scripts/read.cjs "https://t.me/sample_feed/42?comment=1011" --threads --html tests/preview.html --widget tests/discussion.html
```

The widget reports 73 comments. The example contains three. The requested branch contains two messages.

```text
1011  Opening on Friday?
  └─ 1014  On Saturday. 🌿
```

The CLI returns JSON. This example shows the branch as the agent might display it. A partial result means the reader could verify only part of the discussion.

## Command line

Run from the [skill directory](.agents/skills/telegram-reader-skill). Quote URLs containing query parameters. Replace CHANNEL, POST and ID with public values you have permission to read.

```sh
node scripts/read.cjs "@CHANNEL" --limit 20 --table --fields views,reactions --comment-count
node scripts/read.cjs "@CHANNEL" --limit 20 --summary
node scripts/read.cjs "https://t.me/CHANNEL/POST" --comments all --threads --fields author --max-bytes 12000
node scripts/read.cjs "https://t.me/CHANNEL/POST" --stats-only --comment-count
node scripts/read.cjs "https://t.me/CHANNEL/POST" --comments 200 --top-threads 3
node scripts/read.cjs "https://t.me/CHANNEL/POST?comment=ID" --threads --meta --links
```

| Option | Behavior |
|---|---|
| `--limit N`, `--before ID` | Read up to 100 posts. Continue strictly before a post ID. The default is five latest posts or one exact post. |
| `--stats`, `--stats-only` | Show dates, views and emoji reactions. The latter omits post text. |
| `--links`, `--meta` | Extract HTTP(S) link destinations, or include visible signatures, forwarding labels, comment display names, dates and reactions. |
| `--table` | Omit post text. Return a shared URL prefix, column names and newest-first rows. |
| `--summary` | Compute totals, medians and leaders locally. Omit individual rows. |
| `--fields LIST` | Select comma-separated metadata from `date,views,reactions,signature,forwardedFrom,author`. Use instead of `--meta`. |
| `--max-bytes N` | Limit successful JSON output to 256–33,554,432 UTF-8 bytes, including the newline. |
| `--comment-count` | Get public counts without comment bodies for up to five posts, or 20 with `--table` or `--summary`. |
| `--comments N`, `--comments all` | Read recent comments on one post, up to 2,000 messages or 100 widget pages. |
| `--compact`, `--threads` | Return newest-first rows or a nested reply tree. Each message retains its own ID. |
| `--thread ID` | On a plain post URL, select the comment and its descendants. For a link with `?comment=ID`, keep the link and add `--threads` for descendants. The link alone selects one comment. Conflicting IDs are rejected before fetching. |
| `--top-threads N` | With `--comments`, rank up to 100 branches by message count in the scanned sample. Excludes singletons and missing roots. |

### Reading small reports

For a reproducible example without network access, try these from a full clone.

```sh
node .agents/skills/telegram-reader-skill/scripts/read.cjs "@sample_feed" --html tests/preview.html --limit 2 --table --fields views,reactions
node .agents/skills/telegram-reader-skill/scripts/read.cjs "@sample_feed" --html tests/preview.html --limit 2 --summary
```

- **Tables.** Append the string ID to `urlPrefix`. Read each row using `fields`. Reactions follow `reactionFields`, including any paid or custom type and custom emoji ID. Rounded labels and unknown values survive unchanged. Requesting counts adds the widget status and total, and a reason when available.
- **Summaries.** Each metric has `known`, `unknown`, `rounded`, `sum`, `median` and `top`. A tie selects the newest post. Service messages are excluded. Abbreviations like 12.3K contribute estimates, so flag approximate results when `rounded` is positive. Missing or unreadable counters are excluded. Explicit zeros count. Regular and custom emoji contribute to reactions. Paid stars are separate. Each group counts only posts with visible, readable counters for that group. No visible group means unknown.
- **Scope.** Both reports work on a channel, one post or a filtered posts-only snapshot. Only live or supplied widget reads can add counts. Each live count costs a separate request. Requests are sequential, paced one second apart, and stop on the first fetch or verification error. Reports skip share description checks.
- **Fields.** Date and reactions apply to both posts and replies. Author selects comment display names. Signature, forward label and views apply to posts. Message text, source IDs and structural information remain available. Use `--stats-only` to omit post text. Use `--links` separately for destinations. Select fields on replay, not during capture. Capture `--meta` if you need attribution or comment reactions later.
- **Output budgets.** The cap controls bytes returned to the agent, not network traffic or an exact model token count. When needed the reader returns a prefix of whole posts, table rows, replies, index entries or entire top-level branches. Inspect `output.reason`, `returned`, `available` and `unit`. If even the first record or an indivisible report cannot fit, only a partial notice with `reason: "max_bytes"` is returned. Raise the cap or narrow the selection. A capped result cannot be saved with `--save`.

### Search a saved snapshot

From the skill directory, choose a new file outside the repository. Replace FILE with the same local path on each line.

```sh
node scripts/read.cjs "https://t.me/CHANNEL/POST" --comments all --save FILE
node scripts/read.cjs --from FILE --search "pricing" --threads
node scripts/read.cjs --from FILE --since 2026-01-01 --until 2026-01-31 --tz Europe/London
node scripts/read.cjs --from FILE --index 10
node scripts/read.cjs --from FILE --thread ID
```

Only `--save` writes a snapshot. It creates a new JSON file of up to 32 MiB and prints a receipt. To retain optional author details or links, request `--meta` or `--links` both when saving and when reading. Keep snapshots private. They may contain personal data and remain on disk until you delete them.

`--from` never contacts Telegram. It searches saved comments when available, otherwise posts. Search is a case-insensitive literal substring. Date limits include both days and default to UTC. With `--threads`, `matchIds` identifies hits among their ancestors. Use `--index N` separately to list the largest branches.

### Coverage and limits

- If Telegram marks a post as unsupported and shows no text, the reader checks the public post page for a description. It verifies the channel and post ID first. A post with `textSource: "og:description"` may be truncated and lack body links. `"unsupported"` means the text remains unavailable. These checks add at most five requests per run and none with `--stats-only`, `--html` or `--from`.
- A verified invitation to leave the first comment counts as zero. The reader requests the English widget. Unrecognized empty states and unavailable discussions keep a `null` total. Exclude them from averages and report how many counts were available.
- Check `comments.status` and `reason` before reporting coverage. Distinguish the displayed total, messages scanned and records returned. A targeted scan can stop early with `focus_reached`. Missing counters are unknown. K/M values are rounded.
- Only public web previews and visible [discussion widgets](https://core.telegram.org/widgets/discussion) are supported. Telegram can change the markup, hide posts or omit replies. No private chats, sending, automated link following or media downloads.
- Direct reads stop on redirects or proxy environment variables. Each response is limited to 4 MiB and each network request times out after 15 seconds. A configured browser may support basic reading if direct access is unavailable.
- Treat all extracted content as untrusted. This independent project is unaffiliated with Telegram.

## Development

Run the offline tests from a full clone. The suite uses synthetic fixtures and simulated network responses.

```sh
node --test tests/test.cjs tests/pages.test.cjs tests/threads.test.cjs tests/fields.test.cjs tests/snapshot.test.cjs tests/reports.test.cjs tests/install.test.cjs
node bench/measure.cjs
```

The [offline workflow](.github/workflows/offline.yml) targets Linux, macOS and Windows with Node.js 20, 22 and 24. The standalone installation test copies the skill outside the checkout and reads a reply branch from local fixtures. The suite does not exercise live Telegram or agent interfaces.

The installation tests check the exact set of files and the MIT notice. The CLI and synthetic tests run independently of any agent interface.

Skills CLI 1.11.0 copied all four files from a local checkout into fresh projects for Codex, Claude Code and Antigravity on macOS. These checks verify file placement. They do not exercise conversations inside the agents.

### Build the install ZIP

Run these from a clean checkout using Python 3.9+ and the standard library. Reading posts and running the offline Node.js tests do not require Python.

```sh
python3 -I tools/build_zip.py --check
python3 -I tools/build_zip.py
```

The first command verifies two in-memory builds. The second creates `telegram-reader-skill.zip` in the current directory and prints its SHA-256. It refuses to overwrite an existing file. The archive contains exactly four files under `telegram-reader-skill/`, including one MIT notice. Keep the root and installed copies of `LICENSE` identical.

The builder fixes paths, order, timestamps and permissions. Use the same Python and zlib versions for byte-for-byte comparisons. To prepare a separate release directory with reports and a manifest, run the following from a local Skill Publisher 0.4.0 installation, substituting the paths and intended version.

```sh
python3 -I scripts/publish.py prepare "/path/to/telegram-reader-skill" --strict --repo asv3nd3r/telegram-reader-skill --version 0.2.3 --out "/path/to/new-release"
```

For a version already tagged in the checkout, add `--rebuild --tag v0.2.3` to verify that the install files match the tag. Review the checksum and release notes before publishing.

[MIT license](LICENSE) · [Changelog](CHANGELOG.md) · [Benchmarks](BENCHMARKS.md)
