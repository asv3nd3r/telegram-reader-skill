# Output size and performance

Run from a full clone with Node.js 20 or later.

```sh
node bench/measure.cjs
```

This offline benchmark feeds deterministic, invented HTML to the reader through the same argument parser as the CLI. It asserts the number of posts, comment totals, summary median, tree shape and selected fields. It makes no Telegram requests. The default output reports UTF-8 bytes excluding the final CLI newline. No external packages are required.

| Case | UTF-8 bytes | Tokens (o200k_base) |
|---|---:|---:|
| Full SKILL.md (0.3.0) | 2,727 | 643 |
| 20 posts and counts, four ordinary batches of five | 4,712 | 1,527 |
| Same counters, four tables of five | 2,648 | 1,059 |
| Same counters, one table of 20 | 2,108 | 918 |
| Aggregate summary only | 431 | 142 |
| Numerical summary | 327 | 117 |
| Numerical table of 20 | 484 | 219 |
| 50 comments as a tree with full metadata | 10,376 | 3,495 |
| Same tree with only display names requested | 3,258 | 980 |
| Same tree without optional metadata | 1,814 | 528 |

The local group preview adds instructions for partial discovery and cache handling. Existing channel and comment outputs retain their measured sizes. The 20-post table uses 39.9% fewer tokens than the ordinary four batches. The summary omits individual rows. Selecting display names omits other metadata. These latter two cases change the information returned. The values measure reader output, excluding tool framing, inference, the model response and any other conversation context. Actual sizes vary by content, language and tokenizer.

## Release 0.3.0 and development measurements

The reader matches alpha.7 apart from a trailing blank line removed from the history module. The comparison uses macOS arm64, Node.js 24.24.0 and `o200k_base`. An alpha.7 candidate run captured replies in memory only, before the review follow-ups on path validation, widget error reporting and group thread metadata. Running both readers against those same replies gave byte-identical ordinary JSON and the same request sets. The numerical mode also reused those replies. A separate live run used the Node permission model and required the numerical interface. No chat data is included in these fixtures or release files.

| Public selection | Calls | Ordinary output in both versions | Numerical output | Live seconds, ordinary alpha.7 |
|---|---:|---:|---:|---:|
| 20 posts with views, reactions and comment totals | 21 | 753 | 220 | 25.79 |
| All 740 replies in a tree | 16 | 11,814 | — | 14.65 |
| Three largest branches out of 740 | 16 | 1,540 | 58 | — |
| Partial day in a group, 456 selected rows | 104 | 26,161 | — | 103.48 |
| Summary of the same group sample | 104 | 441 | 49 | — |

Each size includes the newline of compact JSON. The numerical table omits dates and per-emoji breakdowns. Numerical branch results omit text and show only coverage, root IDs and sizes (25, 22 and 18). Group summaries omit source lists in numerical mode. Live times are single observations including network delays. Session context, model output and tokenization are excluded.

For the group sample, 412 messages came from channel discussions and 44 from linked conversations. The total group history remains unknown. A separate numerical run with an explicitly permitted private metadata cache returned the same counts, first in 38.05 s (104 requests), then 16.11 s (66 requests), 54 tokens each. The summary scheduler can use shorter gaps when author labels are irrelevant. These timings measure different output settings. Do not infer a faster parser from the shorter network times.

For a controlled comparison we alternated both builds for 35 timed pairs after six warm-ups per case. The three saved channel pages contained 58 public posts. Simulated discussion and group cases used 740 replies, 15 pages and 148 branches. Nine ordinary cases produced identical JSON. Five numerical cases preserved the checked metrics and all 14 pairs matched request sequences. Performance depends on local resources, page content and network conditions.

## Stable 0.2.3 and local 0.3.0-alpha.6

On December 26, 2026 we compared the installed release and an unpacked preview on macOS arm64, using Node.js 25.9.0. These are single live runs. Times vary with network and server load. Tokens include the trailing newline of compact JSON. Only the third row omits the post.

| Selection | Requests, stable → preview | Seconds, stable → preview | Output tokens, stable → preview |
|---|---:|---:|---:|
| 20 channel posts, views, reactions and comment counters | 21 → 21 | 25.92 → 37.90 | 753 → 753 |
| One early comment in a 740-reply discussion | 16 → 3 | 13.97 → 2.06 | 236 → 242 |
| Same comment with `--no-post` | 16 → 2 | 13.97 → 1.06 | 236 → 79 |
| Branch with 25 messages | 11 → 11 | 7.29 → 10.62 | 615 → 615 |
| Full discussion, 740 replies | 16 → 16 | 11.16 → 14.70 | 11,814 → 11,814 |

The table, the branch and the full discussion matched byte for byte. The focused reply matched across all three variants. The new lookup returned different coverage metadata because it inspected 76 replies instead of 740. The speedup applies to an individual lookup. A branch can include descendants anywhere among newer replies, so it still requires paging.

## First deep reads in 0.3.0-alpha.5

On December 26, 2026 we ran each version in a new process without a cache, using the same public group, linked channel, nine-day lookback, time zone, deep pagination and compact output. Times below are individual complete CLI runs. The two alpha.5 measurements per day used the unpacked final ZIP.

| Day (Moscow) | Rows / IDs | Requests | Alpha.4 | Alpha.5 | With --fast | Visible labels, old / default / fast |
|---|---:|---:|---:|---:|---:|---:|
| Dec 19 | 456 / 456 | 104 | 150.04 s | 103.59 s | 29.37 s | 456 / 456 / 132 |
| Dec 25 | 13 / 15 | 66 | 92.69 s | 67.48 s | 19.75 s | 13 / 13 / 5 |

The sets of requests, including pagination cursors, matched on both dates. We also compared IDs, times, text, media labels, album membership, sources and reply structure. All matched. The default mode retained the same display names in these runs. With `--fast`, Telegram can return blank author fields. Check `missingAuthorLabels` before analyzing participation. Neither mode establishes complete group coverage.

One additional default pass on Dec 25 timed out at request 42 and is excluded. A fresh pass completed. In three preliminary runs per date with 200 ms between starts, the median time was 30.39 s on Dec 19 and 18.71 s on Dec 25. Network timings and author visibility can vary.

Use the dated command in the next section without `--cache PATH_TO_PRIVATE_DIR --changes`. Add `--fast` to compare modes.

## Warm group reads in 0.3.0-alpha.4

The earlier alpha.3 repeat for Dec 19 used 63 requests and waited one second after each of the first 62 responses. Those delays account for 62 of 81.2 seconds. The cache saved older pages. The reader still had to check each discussion for late replies and links.

On December 26 we repeated both searches with fresh, identical copies of a metadata cache for each date. One additional linked discussion had become visible, adding three requests to each repeat. The columns show one original run, one pacing-only experiment and the median of three runs from the unpacked alpha.4 ZIP. Times include starting the CLI.

| Day in Moscow | Requests per repeat | Rows / IDs | Alpha.3 | Revised spacing, serial | Alpha.4 median (range) | Speedup |
|---|---:|---:|---:|---:|---:|---:|
| Dec 19 | 66 | 456 / 456 | 87.38 s | 21.96 s | 18.75 s (17.52–19.40) | 4.66× |
| Dec 25 | 40 | 13 / 15 | 52.36 s | 12.11 s | 10.88 s (10.20–17.61) | 4.81× |

On Dec 19 the measured gaps between requests fell from 65.17 s to 0.07 s in the median run. The new schedule spaces starts by at least 200 ms and allows two independent requests to overlap. Each repeat had the same ordered request paths, group IDs, thread relationships and selected message fingerprints for its date. Fingerprints exclude display names. All repeats found zero changes and emitted 209 tokens each with `--changes`. Coverage remains partial, and latency can vary substantially. These small samples describe this test environment only.

To try a repeat, run this command twice from a full checkout, replacing the handles with an authorized public group and linked channel and using the same absolute private cache directory. The first call creates a baseline if none exists. Use `--refresh` to read older pages again.

```sh
node .agents/skills/telegram-reader-skill/scripts/read.cjs --group @GROUP --via @CHANNEL --since 2026-12-19 --tz Europe/Moscow --lookback 9 --deep --compact --cache PATH_TO_PRIVATE_DIR --changes
```

## Earlier date-range searches in 0.3.0-alpha.3

Two public group samples were read anonymously through a known channel on 26 December 2026. The local calendar zone was Europe/Moscow. Deep discovery included nine earlier days and allowed later posts to supply references for up to seven days. Every repeat contacted Telegram. Each run included a one-second interval between successive requests. The following figures cover the JSON output including its line ending. They exclude prompt and model costs.

| Date | Visible rows | Group IDs | Requests, first / repeat | Seconds, first / repeat | Tokens, first / repeat |
|---|---:|---:|---:|---:|---:|
| Dec 19 | 456 | 456 | 101 / 63 | 136.3 / 81.2 | 26,208 / 209 |
| Dec 25 | 13 | 15 | 63 / 37 | 86.3 / 47.7 | 1,507 / 209 |

The same command used `--deep --lookback 9 --compact --cache DIR --changes` on both passes. The first response contained the baseline. Each repeat reported zero changes. Older edits outside the live overlap can require a refresh. A full replay in a separate run with temporary text retention returned 32,249 then 32,250 tokens for the first date, and 1,649 then 1,650 for the second. Output size depends on what the caller asks to receive.

One album accounted for the difference between rows and IDs on Dec 25. The group-wide denominator was unknown. An independent earlier sample contained 11 additional IDs that this scan did not reach. These are individual measurements during development on one Mac. Results depend on the date, current visibility, network and channel activity.

## Optional token verification

The synthetic examples at the top were measured on macOS arm64 with Node.js 25.9.0 and tiktoken 0.13.0. To reproduce token counts in a separate Python environment that already has tiktoken and the o200k_base vocabulary, run the following Python code at the repository root. The skill itself does not import Python or a tokenizer.

```python
import json
import subprocess
import tiktoken

raw = subprocess.check_output(["node", "bench/measure.cjs", "--json"])
encoding = tiktoken.get_encoding("o200k_base")
for name, outputs in json.loads(raw).items():
    print(name, sum(len(encoding.encode_ordinary(text)) for text in outputs))
```

The measured SKILL.md uses LF line endings. Git checkouts with automatic CRLF conversion can change its byte count.
