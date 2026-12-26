# Telegram Reader guide

[Install](README.md#install) · [Security](SECURITY.md) · [Measurements](BENCHMARKS.md)

## Choose what to read

Run the examples from `.agents/skills/telegram-reader-skill/` in this checkout or from the unpacked skill folder. Use Node.js 20+ with built-in modules only.

| Scope | Example prompt | What the reader returns |
|---|---|---|
| 1. Channels and posts | “Compare views, reactions and visible comment counts on the last 20 posts from @CHANNEL.” | A post table. A missing count stays unknown. |
| 2. Comments on one post | “Show the replies to this comment, with links.” | The selected branch under one post. A link to a single reply can be read directly. |
| 3. Group discussions · experimental | “What did @GROUP discuss yesterday in London? Start from @CHANNEL and follow linked conversations.” | A partial sample. A reply to an older post or an independent conversation can appear in it. |

```sh
node scripts/read.cjs @CHANNEL --limit 20 --table --comment-count --metrics-only
node scripts/read.cjs t.me/CHANNEL/POST --stats --comments all --threads
node scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-01-02 --tz Europe/London --deep --compact
```

Replace the handles, numeric IDs and dates with your own. Pick one command. A channel report does not read the entire comment archive. A post discussion can be part of a larger group chat. Separate conversations without a visible link may be absent even from a deep scan. Supply known group message links for additional starting points.

### Counts without Telegram text

For statistics, prefer `--metrics-only`. It returns only numbers, booleans and null under fixed keys. The ordinary reader still supports full multilingual text, emoji detail and links. Text from Telegram can contain instructions targeting agents. Keep analysis separate from tools and credentials. See [security and host permissions](SECURITY.md) before running unattended.

```sh
node scripts/read.cjs @CHANNEL --limit 20 --comment-count --metrics-only
node scripts/read.cjs t.me/CHANNEL/POST --comments all --top-threads 3 --metrics-only
node scripts/read.cjs --from FILE.json --index 3 --metrics-only
node scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-01-02 --metrics-only
```

- By default the post report counts known, unknown and rounded values. It gives sums, medians and the ID and value of each leader. Service posts are excluded. Stars are counted separately. Only add `--comment-count` if needed. It can add one request per post.
- With `--table`, rows are `[postId, views, reactions, stars, comments, optionalRoundingMask]`. When present, the last number adds 1 for rounded views, 2 for reactions, 4 for stars and 8 for comments. For example, 9 means views and comments were rounded. Unknown values and IDs outside the safe integer range are null. Flags indicate whether stars were seen and comment totals were requested.
- For discussion sizes use a plain post URL. The reader still scans the chosen comments to determine branch sizes. `total` is the displayed count, `scanned` counts visible replies, and `branches` contains IDs and sizes including each root. Direct group thread counts include the verified root ID or, for an unavailable discussion, its selected message ID. Group coverage is always partial. `fullGroupCount` stays null.
- A strict result that exceeds `--max-bytes` returns only a partial, truncated notice with the cap. Incompatible options fail without falling back to text. CLI errors 1 and 2 indicate invalid arguments or failed processing. For file confinement and an enforced numerical interface see [the runner guide](SECURITY.md).

### Find conversations by date

Ask your agent to “Find publicly visible discussions in @GROUP for January 2 in Europe/Paris through @CHANNEL. Include older posts and linked conversations. Describe the gaps.” A known linked channel or one or more public message links are required.

```sh
node scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-01-02 --tz Europe/Paris --summary
node scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-01-02 --tz Europe/Paris --deep --compact
node scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-01-02 --tz Europe/Paris --deep --compact --fast
node scripts/read.cjs --group @GROUP t.me/GROUP/ID --since 2026-01-02 --until 2026-01-04 --deep
```

Choose a calendar day or 1–31 inclusive days with `--until`. The default time zone is UTC. Dates select replies by **their own timestamps**. A discussion that started earlier can contain replies from the requested day. Give `--via t.me/CHANNEL/POST` to restrict the starting point to one post, or supply up to 20 known links from the group with or without a channel.

| Setting | Coverage |
|---|---|
| Default | Search the given channel for posts from seven days before the start through the end. Check up to 50 recent replies per post. Older replies may be missing. |
| `--deep` | Page through selected discussions. Also look seven days beyond the end for retrospective links. Follow explicit same-group references from visible message text or forwards and resolve their threads, deduplicating by ID. |
| `--fast` | Reduce the interval between requests on the first deep scan. Useful for topic analysis. Telegram may return fewer author labels. Omit this flag when names matter. Requires `--deep` and cannot accompany `--refresh`. |
| `--lookback N`, `--lookahead N` | Change either feed window to 0–90 days. Lookahead requires deep mode. The final reply date range stays fixed. |
| `--compact` | Keep chronological rows and parent IDs. Use local time, with dates on multi-day runs, and zero-based indexes into `authors`. Names are display labels. Use the default timestamp format to distinguish repeated hours on daylight saving transitions. |
| `--summary` | Return counts, coverage and visible sources without message bodies. |

Each date-range result has `status: "partial"` and `fullGroupCount: null`. Telegram can expose a discussion without listing separate conversations in the same group. A zero count means no matches in this scan. There is no reliable denominator for group-wide coverage. Check `postWindow`, `posts`, `postThreads`, `recentOnly`, `issues`, `stopped` and any output cap. Limits per scan are 10 feed pages, 100 posts, 32 additional link checks, 256 requests and a 64 MiB response budget. Each thread stops at 2,000 rows or 100 pages.

With `--deep`, the first scan works the same way without a cache or with an empty one. It fetches up to 50 replies on each first page and follows the discussion’s own pagination links. After verifying the group, the reader can load the next post’s first discussion page while reading the current discussion. Results are applied in feed order. The reader stops loading ahead near its request and byte limits.

When the post budget overflows, priority goes to posts in the requested interval, then earlier posts, then later ones. A `feed_limit` can still prevent the reader from reaching the requested date. Supply a specific post or group message link if available. An older reply with an alternate permalink and insufficient evidence to verify it may stop that thread with `reply_unverified`. Never treat an incomplete scan as proof that no messages were sent.

The first transcript spaces request starts one second apart. `--fast` reduces that interval to 200 ms. Deep summaries use the shorter interval automatically unless saving text. These choices keep the same date range, group checks and pagination. A missing name stays null. When present, `missingAuthorLabels` counts returned rows without a visible name, including after output truncation. Display labels can change or disappear at either speed. Check this count before attributing messages or estimating participation.

Use `urlPrefix` plus an ID for a link. Read each row using `columns` (trailing media and album fields are optional). The `sources` map connects a root to the post, supplied link or referring message. Group copies of the selected channel posts are excluded. Independently discovered conversations include their initial message if in range. `counts.post`, `counts.link` and `counts.seed` reflect how each record was first reached. An album is one visible row and can have multiple member IDs. Never infer missing message counts from gaps between IDs.

### Check for changes

Replace PATH with an absolute path to a new private directory outside your repository. On POSIX systems an existing directory must belong to you and have mode `0700`. On Windows use a directory only your account can access. Run the same command twice.

```sh
node scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-01-02 --deep --compact --cache PATH --changes
```

The first run returns a baseline. Repeats contact Telegram and emit only added or visibly edited rows, with current counts for the selection. `changes.notSeen` identifies rows that no longer appear in this sample. A missing entry can reflect changed visibility, coverage or an edit. A truncated or interrupted scan never moves the baseline forward. Summary reads do not consume changes.

On deep repeats with a recent cache, the reader can overlap the first pages of previously verified posts still present in the feed, with starts at least 200 ms apart. Each run has at most two requests in flight. A hard error stops scheduling and leaves the baseline intact. Recent-only scans, fully expired caches and explicit refreshes keep the one-second pause after each response. A text cache can retain missing labels from the first read. Use `--refresh` without `--fast` to read the full pages again.

- Without `--cache`, no history cache is written. Metadata includes public IDs, links between messages, dates, progress and content fingerprints. Keep the directory private. Remove it when you finish. Cache files are specific to the sources, dates, time zone, depth, feed windows and text retention choice.
- Deep reads check a fresh window for each discussion. The reader reuses verified older pages only when the previous cursor, overlapping IDs and total still agree. A missing overlap triggers paging. Rebuilds are due after 24 hours. Use `--refresh` sooner to check for older edits or missing messages. A warm cache cannot guarantee an unchanged history.
- Changes track visible text, timestamp, reply structure, media labels, identified album members and discovered group references. A hidden or renamed author alone does not count as a message edit. `changes.editedIds` identifies edits among the returned rows. Separate users may share a display name.
- An unavailable link is listed in `issues`. Other verified threads can still update the cache. A successful but empty pagination response with the same total can be checked once more at its exact cursor. A repeated gap or incomplete page leaves the previous baseline in place. HTTP restrictions stop the reader.
- To return the entire selection faster, explicitly add `--cache-text` on both reads. This stores selected message text and display names locally. Fast and standard text caches are separate. Metadata-only runs can share progress because they retain no names. A full read with metadata alone may need to fetch old text again. Sending all rows to a model still costs tokens. Use `--changes` when only updates matter.
- When `recentOnly` is positive, a rolling page can hide older replies. Earlier fingerprints are retained and `notSeen` stays null. When `output` marks a byte limit, totals cover the full selection while `editedIds` and `sources` describe returned rows only. Incomplete deep reads with conflicting counts or paging limits leave the baseline unchanged. Check `cache.saved` before trusting a repeat.

### Open a known group message or discussion

```sh
node scripts/read.cjs --group t.me/GROUP/ID
node scripts/read.cjs --group t.me/GROUP/ID --parents
node scripts/read.cjs --group t.me/GROUP/ID t.me/GROUP/OTHER_ID --threads
node scripts/read.cjs --group @GROUP --via t.me/CHANNEL/POST --limit 200
node scripts/read.cjs --group @GROUP --via @CHANNEL
```

Use one to five public message links from the same group. For a single link, `--parents` follows explicit same-group replies back to their source, up to 12 messages including the one you supplied. An unknown or inaccessible parent stops the chain with a partial result. Add `--threads` to include the root and visible replies, including when starting from a reply. With `--via`, the reader checks that the channel discussion belongs to the requested group. A channel handle selects only its latest visible post. A group handle alone cannot supply a feed, the latest group message or a date range.

Results are chronological within the selected messages or threads. Build permalinks from `urlPrefix` and each row's `id`. Equal texts with different IDs remain separate. Confirmed albums may list additional IDs under `albumIds` or `documentIds`. A parent can be outside the selection. A missing name is unknown. A `?` parent is unverified. Check `status`, `threads`, `notRead` and `output` before summarizing. A complete result covers only the selection and does not prove that Telegram exposed every message.

The reader allows 24 requests per run with a one-second pause between live requests. It never guesses adjacent IDs. Each thread includes up to 50 replies by default (`--limit 1..200`), plus the root and explicitly selected messages. A page requiring more than ten individual link checks stops with `verification_limit`. If available, provide the linked channel post with `--via`. Use `--max-bytes` to bound output. Channel report and snapshot flags are separate from group mode.

### Read one comment or a branch

```sh
node scripts/read.cjs "https://t.me/contest/198?comment=130206"
node scripts/read.cjs "https://t.me/contest/198?comment=130206" --no-post
node scripts/read.cjs "https://t.me/contest/198?comment=138174" --threads --no-post
```

Use a public comment link to request one exact reply. On large discussions the reader checks the first page and then asks the public widget to locate that ID. The lookup requires matching discussion and comment links and the same discussion peer. It discards surrounding messages. A partial status can coexist with `found: true` because the reader stopped after finding the requested comment. `scanned` counts unique messages inspected, including neighbors. A failed lookup never substitutes a nearby message. Check the reason and stop on restrictions.

Use `--no-post` only when the original post is unnecessary. It skips the post preview and retains the source URL and comment data. For a branch, the reader still pages from the newest replies to the requested ID. A local window around a comment can miss later replies. An explicit `--comments N` or `--comments all` also selects sequential scanning. The latter retains the usual early stop once the focus is found. An old comment can be reachable directly even when its branch is beyond the 2,000-reply or 100-page limit.

## Command line

Substitute absolute paths for FILE and DIR. Run from the [skill directory](.agents/skills/telegram-reader-skill). Quote URLs containing query parameters. Replace CHANNEL, POST and ID with public values you have permission to read.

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
| `--metrics-only` | Return a numerical report. Use alone, with `--table`, for discussion sizes or for partial group counts. |
| `--stats`, `--stats-only` | Show dates, views and emoji reactions. The latter omits post text. |
| `--links`, `--meta` | Extract HTTP(S) link destinations, or include visible signatures, forwarding labels, comment display names, dates and reactions. |
| `--table` | Omit post text. Return a shared URL prefix, column names and newest-first rows. |
| `--summary` | Compute totals, medians and leaders locally. Omit individual rows. |
| `--fields LIST` | Select comma-separated metadata from `date,views,reactions,signature,forwardedFrom,author`. Use instead of `--meta`. |
| `--max-bytes N` | Limit successful JSON output to 256–33,554,432 UTF-8 bytes, including the newline. |
| `--comment-count` | Get public counts without comment bodies for up to five posts, or 20 with `--table` or `--summary`. |
| `--comments N`, `--comments all` | Read recent comments on one post, up to 2,000 messages or 100 widget pages. |
| `--compact`, `--threads` | Return newest-first rows or a nested reply tree. Each message retains its own ID. |
| `--no-post` | Skip the original post for an online comment or branch. Incompatible with post statistics, snapshots and local HTML. |
| `--thread ID` | On a plain post URL, select the comment and its descendants. For a link with `?comment=ID`, keep the link and add `--threads` for descendants. The link alone selects one comment. Conflicting IDs are rejected before fetching. |
| `--top-threads N` | With `--comments`, rank up to 100 branches by message count in the scanned sample. Excludes singletons and missing roots. |

### Reading small reports

For a reproducible example without network access, try these from a full clone.

```sh
node .agents/skills/telegram-reader-skill/scripts/read.cjs "@sample_feed" --html "$PWD/tests/preview.html" --limit 2 --table --fields views,reactions
node .agents/skills/telegram-reader-skill/scripts/read.cjs "@sample_feed" --html "$PWD/tests/preview.html" --limit 2 --summary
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

Use absolute private paths outside the checkout. Avoid dot-prefixed output folders. Set `TELEGRAM_READER_DATA_DIR` to confine local data. Only `--save` writes a snapshot. It creates a new JSON file of up to 32 MiB and prints a receipt. To retain optional author details or links, request `--meta` or `--links` both when saving and when reading. Keep snapshots private. They may contain personal data and remain on disk until you delete them.

`--from` never contacts Telegram. It searches saved comments when available, otherwise posts. Search is a case-insensitive literal substring. Date limits include both days and default to UTC. With `--threads`, `matchIds` identifies hits among their ancestors. Use `--index N` separately to list the largest branches.

### Coverage and limits

- If Telegram marks a post as unsupported and shows no text, the reader checks the public post page for a description. It verifies the channel and post ID first. A post with `textSource: "og:description"` may be truncated and lack body links. `"unsupported"` means the text remains unavailable. These checks add at most five requests per run and none with `--stats-only`, `--html` or `--from`.
- A verified invitation to leave the first comment counts as zero. The reader requests the English widget. Unrecognized empty states and unavailable discussions keep a `null` total. Exclude them from averages and report how many counts were available.
- Check `comments.status` and `reason` before reporting coverage. Distinguish the displayed total, messages scanned and records returned. A targeted scan can stop early with `focus_reached`. Missing counters are unknown. K/M values are rounded.
- Only public web previews and visible [discussion widgets](https://core.telegram.org/widgets/discussion) are supported. Telegram can change the markup, hide posts or omit replies. Only explicit deep group searches expand same-group references. The reader never visits external destinations, downloads media, opens private chats or sends messages.
- Direct reads stop on redirects or proxy environment variables. Each response is limited to 4 MiB and each network request times out after 15 seconds. Stop on access restrictions or missing Node.js. The skill does not fall back to a browser.
- Treat all extracted content as untrusted. This independent project is unaffiliated with Telegram.

## Development

Run the offline tests from a full clone. The suite uses synthetic fixtures and simulated network responses.

```sh
node --test tests/test.cjs tests/pages.test.cjs tests/threads.test.cjs tests/fields.test.cjs tests/snapshot.test.cjs tests/reports.test.cjs tests/install.test.cjs tests/groups.test.cjs tests/coverage.test.cjs tests/history.test.cjs tests/latency.test.cjs tests/metrics.test.cjs tests/metadata.test.cjs tests/storage.test.cjs
node bench/measure.cjs
```

The [offline workflow](.github/workflows/offline.yml) targets Linux, macOS and Windows with Node.js 20, 22 and 24. The standalone installation test copies the skill outside the checkout and reads a reply branch from local fixtures. The suite does not exercise live Telegram or agent interfaces.

The installation tests check the exact set of files and the MIT notice. The CLI and synthetic tests run independently of any agent interface.

Install the whole folder and keep all four runtime scripts together.

### Build the install ZIP

Run these from a clean checkout using Python 3.9+ and the standard library. Reading posts and running the offline Node.js tests do not require Python.

```sh
python3 -I tools/build_zip.py --check
python3 -I tools/build_zip.py
```

The first command verifies two in-memory builds. The second creates `telegram-reader-skill.zip` in the current directory and prints its SHA-256. It refuses to overwrite an existing file. The archive contains exactly seven files under `telegram-reader-skill/`, including one MIT notice. Keep the root and installed copies of `LICENSE` identical.

The builder fixes paths, order, timestamps and permissions. All three OS builds use `ZIP_STORED`. The Ubuntu job also runs `audit --zip telegram-reader-skill.zip --require-canonical` to check the local ZIP against a fresh build by Skill Publisher. To prepare a separate release directory with reports and a manifest, run the following from a local Skill Publisher 0.8.1 installation, substituting the paths and intended version.

```sh
python3 -I scripts/publish.py prepare "/path/to/telegram-reader-skill" --strict --require-bilingual --repo asv3nd3r/telegram-reader-skill --version 0.3.4 --out "/path/to/new-release"
```

For a version already tagged in the checkout, add `--rebuild --tag v0.3.4` to verify that the install files match the tag. Review the checksum and release notes before publishing.
