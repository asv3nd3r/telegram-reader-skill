**English** · [Русский](README.ru.md)

# Telegram Reader Skill for AI Agents

[![Latest release](https://img.shields.io/github/v/release/asv3nd3r/telegram-reader-skill)](https://github.com/asv3nd3r/telegram-reader-skill/releases/latest)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Offline tests](https://github.com/asv3nd3r/telegram-reader-skill/actions/workflows/offline.yml/badge.svg?branch=main)](https://github.com/asv3nd3r/telegram-reader-skill/actions/workflows/offline.yml)

Give **Codex, Claude Code or Antigravity** a public Telegram link. Catch up on a channel, compare engagement or follow a comment through a long discussion. No Telegram login or API key required. **Public group chats are experimental and coverage is always partial.**

[Install](#install) · [12 prompts](#what-to-ask) · [3 conversations](#follow-up-questions) · [740 comments](#example-result) · [Guide](GUIDE.md)

## Install

Run this in your project and choose your agent. Add `--global` to install for all projects.

```sh
npx skills add asv3nd3r/telegram-reader-skill
```

The reader needs **Node.js 20+** and uses only built-in modules. The `npx` installer uses npm. [Skills CLI 1.11.0](https://github.com/vercel-labs/skills/blob/v1.11.0/package.json#L160-L162) requires Node.js 22.20+. On earlier supported versions, [download the install ZIP](https://github.com/asv3nd3r/telegram-reader-skill/releases/latest/download/telegram-reader-skill.zip).

<details>
<summary>Prefer to ask your agent to install it? Copy this request.</summary>

```text
Install https://github.com/asv3nd3r/telegram-reader-skill in this project.
Copy the entire .agents/skills/telegram-reader-skill folder into .agents/skills/
for Codex or Antigravity, or .claude/skills/ for Claude Code.
Keep all subfolders. Do not overwrite an existing installation.
Check for Node.js 20+ and run node scripts/read.cjs --help
from the installed skill folder.
```

</details>

<details>
<summary>Manual installation, agent directories and upgrades</summary>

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

**Already using a version from 0.3.0 through 0.3.3?** Version 0.3.4 ships the same seven files. You can keep your installation.

**Upgrading from 0.2.x or earlier?** Back up local edits outside the skills directory. Repeat your original [Skills CLI](https://github.com/vercel-labs/skills) install with the same scope, or replace the entire manual installation. If you cloned a version up to 0.2.0 directly into a skills directory, move that clone out first. A plain `git pull` there would leave the entry point nested too deeply.

Keep all four scripts together. Verify that `LICENSE` is beside `SKILL.md` and run `node scripts/read.cjs --help` from the installed folder. Use absolute paths for local data outside the skill folder.

[View on Skills.sh](https://www.skills.sh/asv3nd3r/telegram-reader-skill/telegram-reader-skill)

</details>

## First request

Start a new chat if needed. Paste this into your agent in any language.

```text
Compare the five latest posts from https://t.me/telegram.
Make a table with a link, views and reactions for each post.
Mark rounded counts and leave missing values unknown. Skip the post text.
```

Expect up to five linked rows. One row from a test run looked like this. Counts change over time.

| Post | Views | Reactions |
|---|---:|---|
| [@telegram · 460](https://t.me/telegram/460) | ≈ 3,450,000 | Unknown |

An unavailable counter stays unknown, even when other counts are visible. The reader extracts data from public previews and discussion widgets. Your agent interprets the numbers, summarizes and translates.

## What to ask

Replace `@CHANNEL` and `@GROUP` with public handles and `SNAPSHOT_PATH` with the absolute path to a saved JSON snapshot. Where a prompt says “this post” or “this comment”, paste the corresponding Telegram link alongside it.

### Channels and posts

| Goal | Prompt |
|---|---|
| Catch up | Summarize the latest 15 posts from `@CHANNEL` in five bullets. Link each point to its source and flag repeated announcements. |
| Check a translation | Translate this post into English. Keep the paragraph breaks and show the original wording of any ambiguous terms. |
| Collect sources | List the links behind the text of this post. Pair each label with its destination URL. Do not open any links. |
| Study a writing style | Read the latest 10 posts from `@CHANNEL`. How does the author open a story and end it? Give three recurring techniques with examples and links. |

### Audience and performance

| Goal | Prompt |
|---|---|
| Compare posts fairly | For the last 20 posts from `@CHANNEL`, rank the top three by comments per 1,000 views. Skip unknown counts and zero views. Show the raw numbers too. |
| Check a trend | Compare the median views of the latest 10 posts from `@CHANNEL` with the previous 10. Flag rounded counts and the shorter exposure of recent posts. |
| Compare channels | Read 10 posts each from `@CHANNEL_A` and `@CHANNEL_B`. Pick a topic both covered and compare their angles with links. If none overlap, say so. |
| Get numbers only | Use `--metrics-only --comment-count` for the latest 20 posts from `@CHANNEL`. Give median views, total reactions and the number of posts with unknown comment counts. |

### Comments and groups

| Goal | Prompt |
|---|---|
| Follow one reply | Read this comment and its replies. Show who replied to whom using message IDs. Mark missing parents. |
| Find disagreements | Read the visible discussion under this post. What do people disagree about? Link one reply on each side and report how many comments you checked. |
| Search offline | Search `SNAPSHOT_PATH` for comments containing “pricing”. Include their parent messages. Stay offline. |
| Sample a group · experimental | What came up yesterday in `@GROUP`, London time? Start from the linked `@CHANNEL`. Follow references within this group and flag gaps in coverage. |

## Follow-up questions

### From a post to a correction

This conversation uses the [offline example](#try-it-offline). The post announces a garden opening.

> **You** · Someone mentioned Friday. When does the garden open?
>
> **Agent** · The announcement says Saturday at 10:00. Friday appears in a question.
>
> **You** · Show me the exchange.
>
> **Agent** · Comment 1011 asks “Opening on Friday?” Reply 1014 says “On Saturday. 🌿”
>
> **You** · Did anyone else ask about the date?
>
> **Agent** · I can only see 3 of the 73 comments. I can't rule out other questions.

<details>
<summary>From a channel report to your next post</summary>

In this fictional example, start with counts and choose which posts to read.

> **You** · Check the last 20 posts from `@CHANNEL`. Which three have the most comments? Give me just the post IDs and counts.
>
> **Agent** · Post 42 has 48 comments, post 39 has 36 and post 35 has 27.
>
> **You** · Read those three posts and their replies. Which questions did the posts leave unanswered? Include the comment IDs.
>
> **Agent** · In comment 812 under post 42, a reader asks whether the price is per team. Comment 705 under post 35 asks if guests can join.
>
> **You** · Draft a short FAQ around those questions. Mark anything I need to confirm. Keep it as a draft.

</details>

<details>
<summary>From a busy discussion to a single branch</summary>

The counts come from the [740-comment measurement](#example-result).

> **You** · Count the messages in the three largest branches under this post. Use `--comments all --top-threads 3 --metrics-only`.
>
> **Agent** · I scanned 740 comments. The largest branches contain 25, 22 and 18 messages, including their roots.
>
> **You** · Does the largest one contain a dispute?
>
> **Agent** · The count alone can't tell us. I would need the text of that branch.
>
> **You** · Read just that branch. Summarize the main question, the answers and anything still unresolved. Cite the replies.

</details>

## Example result

On one public post, the reader scanned 15 comment pages and ranked the branches locally. The same discussion produced three different outputs.

| Question | Reader output | Tokens |
|---|---|---:|
| What did everyone say? | All 740 replies with their thread structure | 11,814 |
| What did people say in the three largest branches? | Those branches with text | 1,540 |
| How large were the three biggest branches? | IDs, sizes and coverage | 58 |

The 58 tokens are enough to pick a branch by size. To summarize it, ask for the text next. Counting branches still requires scanning the same pages. [Measurements](BENCHMARKS.md) use `o200k_base` and count reader output only. Results vary by content.

## Limits and data handling

- Only read [authorized public content](https://telegram.org/tos/content-licensing). Private chats, sending and media downloads are unsupported. Telegram can hide posts and replies. A discussion scan stops at 2,000 comments or 100 pages, whichever comes first.
- A group handle alone cannot reveal the chat history. Provide a linked channel or public message links. Even a deep scan can miss standalone conversations.
- Prefer `--metrics-only` for automated statistics. It returns numbers, booleans and null under fixed keys. Treat Telegram text as untrusted. Keep text analysis separate from tools and credentials.
- Snapshots and group caches are opt-in. Storing group text needs separate permission. Use an absolute path outside the repository. Avoid symlinks and folders whose names start with a dot. On macOS and Linux, keep the cache directory private (mode `0700`). Read the [security guide](SECURITY.md) before running unattended.

[Command reference](GUIDE.md#command-line) · [Group coverage](GUIDE.md#find-conversations-by-date) · [Offline search](GUIDE.md#search-a-saved-snapshot)

## Try it offline

From a full clone, run this example in Bash or Git Bash against the invented post and comments in `tests/`.

```sh
node .agents/skills/telegram-reader-skill/scripts/read.cjs "https://t.me/sample_feed/42?comment=1011" --threads --html "$PWD/tests/preview.html" --widget "$PWD/tests/discussion.html"
```

```text
1011  Opening on Friday?
  └─ 1014  On Saturday. 🌿
```

The CLI returns JSON. The tree above shows the two messages in the selected branch. The sample contains three comments and the widget reports 73.

## Development

Run these offline checks at the root of a complete checkout using Bash or Git Bash.

```sh
node --test tests/test.cjs tests/*.test.cjs
node bench/measure.cjs
python3 -I tools/build_zip.py --check
```

The [offline workflow](.github/workflows/offline.yml) runs Node.js 20, 22 and 24 on macOS, Ubuntu and Windows. The Ubuntu job also checks both guides with Skill Publisher 0.8.1. We tested agent interactions in Codex and file placement in Claude Code and Antigravity.

The install ZIP stores files without compression (`ZIP_STORED`). On Ubuntu, Skill Publisher builds a ZIP from the same source and compares it byte for byte with the project ZIP (`--require-canonical`). The `Compare ZIP SHA-256` job requires byte-identical archives from Ubuntu, macOS and Windows. Before tagging, match the candidate ZIP and `SHA256SUMS` to the `ZIP parity PASS` digest in that job.

Python 3.9+ is only needed to build or verify the ZIP. Run `python3 -I tools/build_zip.py` at the repository root to create `telegram-reader-skill.zip` there. See the [full test command](GUIDE.md#development) and the [publish.py prepare example](GUIDE.md#build-the-install-zip) for Skill Publisher.

[MIT license](LICENSE) · [Changelog](CHANGELOG.md) · [Benchmarks](BENCHMARKS.md) · [Security](SECURITY.md)
