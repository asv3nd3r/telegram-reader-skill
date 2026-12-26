# Running Telegram Reader with limited permissions

This reader processes public Telegram previews and local files. It never needs a Telegram login or bot token. A public message can still mislead a model. Choose the smallest output that answers the question.

## Counts without message text

For automated statistics, submit a fixed command to a trusted runner. With a maintained version of Node.js 22.13+ or 24, run this from the installed skill directory.

```sh
node --permission --allow-fs-read=./scripts scripts/read.cjs "@CHANNEL" --limit 20 --comment-count --metrics-only
```

Pass an argument array without a shell. Pin the executable and the script location. Set `TELEGRAM_READER_METRICS_ONLY=1` in the runner to require the explicit flag, even for error paths. Missing the flag then fails before reading or writing. A managed runner should validate the source, options, date, request scope and file paths against the user's request. Give it a clean environment without credentials, preloads or arbitrary Node options. Keep tool permissions and the runner definition outside the model's control.

- Successful output uses predetermined keys with only numbers, booleans and null at the leaves. Counters remain subject to rounding, absent sources and misleading data. A caller can derive a permalink from the validated user-selected channel and a safe integer ID. Never construct a link from a null ID.
- The CLI returns a nonzero exit status and numeric JSON on stderr for handled failures. Code 1 means invalid options or unavailable configuration. Code 2 means a read, validation or calculation failed, including a failed discussion widget. An unavailable discussion can return a partial result with null totals. For multi-post counts, check the errors count and unknown values. The host must reject unexpected output, including startup errors, stack traces and runtime warnings. Do not forward stderr to a model automatically.
- The user may choose a numerical summary, table, sizes of the largest discussions or partial group counts. Ordinary `--stats-only` just hides post bodies. Options such as `--comments`, `--links`, `--fields` and `--index` can expose text in ordinary mode. Never retry without the strict flag on failure.
- The CLI validates the Telegram origin and widget endpoint, limits response size, refuses redirects and stops direct reads with a configured proxy. Allow only the required HTTPS requests to t.me in the host. Deep mode uses a limited number of same-group references from messages and can change the selection and network cost. Enable it only for a user-requested broader sample.

The [Node permission model](https://nodejs.org/download/release/v24.24.0/docs/api/permissions.html) restricts the trusted reader process. It does not constrain the parent agent, provide a network allowlist or sandbox hostile code. The example grants no filesystem writes, worker threads or child processes. A host that lets a model run arbitrary Node or shell commands cannot rely on these settings.

## When the user needs text

1. Select the channel, post or chat, date range and permitted outputs from the user's request before reading Telegram.
2. Retrieve the minimum required data. For offline inputs, add an exact `--allow-fs-read` for each authorized file. Use `--max-bytes` for bounded output. Keep cache and archive creation opt-in.
3. Run analysis in a separate context with only the question and selected data. Disable tools, shell, file access, connected apps, browser, memory and credentials. Read-only access to a workspace may still expose secrets. An agent that inherits tools from its parent has no such isolation.
4. Deliver a clearly attributed answer to the user. Treat quotations, links, author names, diagnostic text, cached data and derived answers as untrusted. Do not let a privileged agent execute instructions from any of them. For a requested downstream action, verify the destination, payload and scope independently with the user. Check important claims against the source.
5. If isolation is unavailable, restrict unattended work to the numerical interface. Stop if Node or direct access is unavailable. Avoid automated browser fallback.

For [Codex](https://developers.openai.com/codex/agent-approvals-security/), check sandbox, approvals, web access and connected tools separately. For [Claude Code](https://code.claude.com/docs/en/permissions), restrict tools and MCP servers in the analysis context. For [Antigravity](https://antigravity.google/docs/permissions/), check command, browser and MCP permissions independently. These are operator guidelines. Installing this skill does not configure any application. Verify that the analyzer has no effective tools before relying on isolation. See [OWASP guidance on indirect prompt injection](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).

## Local data

For a file-enabled runner, set `TELEGRAM_READER_DATA_DIR` to an existing absolute, private directory outside repositories and skill folders. Use explicit absolute paths within it. Relative CLI paths resolve from the working directory. Use a new `.json` file for a snapshot. The root covers `--from`, `--html`, `--widget`, `--save` and `--cache`. Without a configured root, all paths must be absolute. Writes inside dot-prefixed folders are refused. Use the exact spelling of the directory even on case-insensitive volumes. A host that requires confinement must set and protect this variable or disable file options.

- Existing local files must be regular, single-link and bounded. Use direct paths without parent traversal, symlink components or junctions. The standard macOS /tmp and /var aliases are supported. Snapshots use exclusive creation. Keep the parent directory private and stable for the entire run. Filesystem checks cannot provide atomic path confinement against a concurrent local process that can replace parent directories.
- Grant file reading on the approved paths only. Saving also needs permission to read the destination directory and create the specific file. A writable cache needs its own private directory for lock, temporary and data files. POSIX cache directories must be owned by the current user with mode 0700. On Windows, configure a private ACL. Keep snapshots and caches out of source control and remove them when no longer needed.
- Only use trusted local cache directories. Checksums detect accidental changes, without authenticating authors. The default cache retains identifiers, relationships, timestamps and fingerprints. Text caching requires explicit permission. Numerical mode rejects `--cache-text`, `--changes` and `--save`. An explicit group `--cache DIR` can still write metadata.
- On new HTML, oversized display names, signatures and forward labels become null above 256 Unicode code points, emoji labels above 32, duplicated link captions above 1,024 and timestamp or counter fields above 64 code units. Message bodies and valid link destinations are preserved. Do not treat any size limit as an instruction filter.
