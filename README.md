# Telegram Reader Skill for AI Agents

[![Latest release](https://img.shields.io/github/v/release/asv3nd3r/telegram-reader-skill)](https://github.com/asv3nd3r/telegram-reader-skill/releases/latest)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Offline tests](https://github.com/asv3nd3r/telegram-reader-skill/actions/workflows/offline.yml/badge.svg?branch=main)](https://github.com/asv3nd3r/telegram-reader-skill/actions/workflows/offline.yml)

Give **Codex, Claude Code or Antigravity** a public Telegram link. Read a post, trace a reply thread or compare engagement without a Telegram login. The reader uses public previews and widgets. **Group discussions are experimental** and can only be sampled.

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

Start a new chat if needed and try this request.

> Compare views and reactions for the five latest posts from @telegram. Give me a table with links, keep missing counters unknown and skip the post text.

Expect up to five linked rows. You can ask in your own language.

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

**Upgrading from 0.2.1–0.2.3.** Preserve local edits outside the skills directory. Rerun the CLI install with the original scope, or replace the entire manual installation with the new folder. Keep all four scripts together. Check that `LICENSE` is beside `SKILL.md` and run `node scripts/read.cjs --help` there. Use absolute paths for local files and keep saved data outside the skill folder.

**Upgrading from 0.2.0 or earlier** · If you installed through Skills CLI, rerun the install command with the same scope. If you cloned the repository directly into a skills directory, move that clone outside the directory first, preserving any local changes. Then install the new folder as above. A plain `git pull` in the old location would leave the entry point nested too deeply.

</details>

## Example result

On a public post with 740 comments, the three largest visible branches contained **25, 22 and 18 messages**. The reader checked 15 pages and ranked replies locally. It could give the agent the ranking in 58 tokens, compared with 1,540 tokens for those three branches with their text. Both queries read the same pages.

| Question | Reader output | Tokens |
|---|---|---:|
| What did everyone say? | All 740 replies with their thread structure | 11,814 |
| What did people say in the three largest branches? | Those branches with text | 1,540 |
| How large were the three biggest branches? | IDs, sizes and coverage | 58 |

[Measurements and reproducible examples](BENCHMARKS.md) use `o200k_base` and count reader output only. Results vary with the content. For a digest, the agent still needs the actual text.

## What to ask

| Goal | Example prompt |
|---|---|
| Read one post | “Translate this Telegram post into English. Keep its paragraphs and list the links behind the text.” |
| Check engagement | “Show views, reactions by emoji and the total number of public comments. Skip the post body.” |
| Follow a conversation | “Here’s a link to a comment. What did the replies say? Cite each reply.” |
| Find active threads | “Show the three largest threads among the latest 200 comments. Tell me how much of the discussion was visible.” |
| Get numbers only | “Which three reply branches are largest? Show their IDs, sizes and coverage without quoting comments.” |
| Sample a public group (experimental) | “Find discussions from yesterday in @GROUP via @CHANNEL, in Europe/London time. Tell me what may be missing.” |
| Search offline | “Save a local snapshot outside the project. Find comments mentioning pricing and show their parent messages.” |

The agent handles summaries and translation. The reader extracts text, links and visible metadata, verifies message IDs and builds reply trees locally. Ask in your preferred language.

## Limits and data handling

- Only read [authorized public content](https://telegram.org/tos/content-licensing). Private chats, sending and media downloads are unsupported. A group handle alone cannot expose a whole conversation.
- For statistics, prefer `--metrics-only`. It returns numbers, booleans and null under fixed keys. Normal reading may expose instructions inside untrusted messages. Keep text analysis separate from actions and credentials.
- Snapshots and group caches are opt-in. Use absolute paths in a private directory outside your repository. Text caching requires a separate flag. Read the [security guide](SECURITY.md) before running unattended.

[Command reference](GUIDE.md#command-line) · [Group coverage](GUIDE.md#find-conversations-by-date) · [Offline search](GUIDE.md#search-a-saved-snapshot)

## Try it offline

From a full clone, run this example against the invented post and comments in `tests/`.

```sh
node .agents/skills/telegram-reader-skill/scripts/read.cjs "https://t.me/sample_feed/42?comment=1011" --threads --html "$PWD/tests/preview.html" --widget "$PWD/tests/discussion.html"
```

The widget reports 73 comments. The example contains three. The requested branch contains two messages.

```text
1011  Opening on Friday?
  └─ 1014  On Saturday. 🌿
```

The CLI returns JSON. This example shows the branch as the agent might display it. A partial result means the reader could verify only part of the discussion.

## Development

Run these offline checks at the root of a complete checkout using Bash or Git Bash.

```sh
node --test tests/test.cjs tests/*.test.cjs
node bench/measure.cjs
python3 -I tools/build_zip.py --check
```

The [offline workflow](.github/workflows/offline.yml) runs Node.js 20, 22 and 24 on macOS, Ubuntu and Windows. Python 3.9+ is only needed to build or verify the ZIP. Run `python3 -I tools/build_zip.py` at the repository root to create `telegram-reader-skill.zip` there. The [development guide](GUIDE.md#development) includes the full test command and the optional `publish.py prepare` workflow for repeatable release packages.

[MIT license](LICENSE) · [Changelog](CHANGELOG.md) · [Benchmarks](BENCHMARKS.md) · [Security](SECURITY.md)
