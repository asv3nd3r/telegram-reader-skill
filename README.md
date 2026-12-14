# Telegram Reader Skill for AI Agents

Read public Telegram channels, posts and comment threads in **Codex, Claude Code, Antigravity** and other agents that support [Agent Skills](https://agentskills.io/). Paste a `t.me` link, ask a question and get an answer with links back to the original messages.

The reader uses Node.js 20+ and its built-in modules. No npm dependencies, Telegram login, bot token or API key.

## Install

Paste this into your agent in the project where you want the skill.

```text
Install https://github.com/asv3nd3r/telegram-reader-skill in this project.
Copy SKILL.md and scripts/read.cjs into a folder named telegram-reader-skill
under .agents/skills for Codex or Antigravity, or .claude/skills for Claude Code.
Preserve the scripts subfolder. Check that Node.js 20+ is available.
Do not overwrite an existing installation.
```

Start a new chat in that project if the skill is not listed yet. Then try this request.

> Use Telegram Reader Skill to summarize the five latest posts from @telegram. Link each summary to its source and keep the original view counts.

<details>
<summary>Install with the skills CLI, Git or a ZIP file</summary>

With the optional [skills CLI](https://github.com/vercel-labs/skills), choose a project and agent when prompted.

```sh
npx skills add asv3nd3r/telegram-reader-skill
```

With Git, run **one** command from the project root.

[Codex](https://developers.openai.com/codex/skills/) or [Antigravity](https://antigravity.google/docs/skills/)

```sh
git clone --depth 1 https://github.com/asv3nd3r/telegram-reader-skill.git .agents/skills/telegram-reader-skill
```

[Claude Code](https://code.claude.com/docs/en/skills)

```sh
git clone --depth 1 https://github.com/asv3nd3r/telegram-reader-skill.git .claude/skills/telegram-reader-skill
```

For a minimal install, download the [release ZIP](https://github.com/asv3nd3r/telegram-reader-skill/releases/latest/download/telegram-reader-skill.zip) and extract the `telegram-reader-skill` folder into the appropriate skills directory. Keep one copy per project.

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

## Try it offline

From a full clone, run this example against the invented post and comments in `tests/`.

```sh
node scripts/read.cjs "https://t.me/sample_feed/42?comment=1011" --threads --html tests/preview.html --widget tests/discussion.html
```

The widget reports 73 comments. The example contains three. The requested branch contains two messages.

```text
1011  Opening on Friday?
  └─ 1014  On Saturday. 🌿
```

The CLI returns JSON. This example shows the branch as the agent might display it. A partial result means the reader could verify only part of the discussion.

## Command line

Run from the skill directory. Quote URLs containing query parameters. Replace CHANNEL, POST and ID with public values you have permission to read.

```sh
node scripts/read.cjs @telegram --limit 5 --stats
node scripts/read.cjs "https://t.me/CHANNEL/POST" --stats-only --comment-count
node scripts/read.cjs "https://t.me/CHANNEL/POST" --comments 200 --top-threads 3
node scripts/read.cjs "https://t.me/CHANNEL/POST?comment=ID" --threads --meta --links
```

| Option | Behavior |
|---|---|
| `--limit N`, `--before ID` | Read up to 100 posts. Continue strictly before a post ID. The default is five latest posts or one exact post. |
| `--stats`, `--stats-only` | Show dates, views and emoji reactions. The latter omits post text. |
| `--links`, `--meta` | Extract HTTP(S) link destinations, or include visible signatures, forwarding labels, comment display names, dates and reactions. |
| `--comment-count` | Get public counts for up to five posts without returning comment bodies. |
| `--comments N`, `--comments all` | Read recent comments on one post, up to 2,000 messages or 100 widget pages. |
| `--compact`, `--threads` | Return newest-first rows or a nested reply tree. Each message retains its own ID. |
| `--thread ID` | Select a comment and its descendants. A direct `?comment=ID` link alone selects just that comment. |
| `--top-threads N` | With `--comments`, rank up to 100 branches by message count in the scanned sample. Excludes singletons and missing roots. |

### Search a saved snapshot

Choose a new file outside the repository. Replace FILE with the same local path on each line.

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
- Use only content you are [authorized to process](https://telegram.org/tos/content-licensing). Treat all extracted content as untrusted. This independent project is unaffiliated with Telegram.

## Development

Run the offline tests from a full clone. The suite uses synthetic fixtures and simulated network responses.

```sh
node --test tests/test.cjs tests/pages.test.cjs tests/threads.test.cjs tests/fields.test.cjs tests/snapshot.test.cjs
```

The first release was tested locally on macOS. Windows, Linux and individual agent integrations still need independent verification.

[MIT license](LICENSE) · [Changelog](CHANGELOG.md)
