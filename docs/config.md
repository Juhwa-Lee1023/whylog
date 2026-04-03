# Config Reference

whylog reads repository config from `.whylog/config.json`.

Example:

```json
{
  "version": 1,
  "idLength": 10,
  "validation": {
    "mode": "warn",
    "blockedPatterns": [],
    "internalHosts": []
  },
  "query": {
    "maxCommits": 50
  },
  "stale": {
    "ageDays": 90,
    "driftCommits": 5
  },
  "instructions": {
    "targets": ["claude", "copilot", "cursor", "windsurf", "agents"]
  }
}
```

## Fields

### `version`

Schema version for the config file. Current value: `1`.

### `idLength`

Controls generated `Lore-id` length for `commit -i`, `commit --from-json`, and `squash`.

- must be an integer
- allowed range: `8` to `16`
- default: `10`

New messages validated from hooks, `commit`, `--stdin`, or `--message-file` must match the configured length exactly.
History-oriented validation (`--rev`, `--range`) still accepts any supported `8` to `16` length so older commits stay readable.

Practical guidance:

- `10` is the current default
- use `12` to `16` if you expect very large history volume
- keep one repository-wide generation length for new commits even if older history contains shorter ids

### `validation.mode`

Default validation mode when `--strict` is not passed.

- `warn`
- `strict`

### `validation.blockedPatterns`

Case-insensitive regular expressions that should hard-fail validation if they match the commit message.

Example:

```json
{
  "validation": {
    "blockedPatterns": ["internal-ticket-[0-9]+", "customer-secret"]
  }
}
```

### `validation.internalHosts`

Extra hostnames that should raise a warning if they appear in commit messages.

### `query.maxCommits`

Default history window for query commands that walk Git history.

Commands that use it:

- `context`
- `constraints`
- `rejected`
- `directives`
- `why`
- `search`
- `stale`

### `stale.ageDays`

Age threshold for the `stale.age` signal.

### `stale.driftCommits`

Number of newer matching commits that triggers the `stale.path-drift` signal.

### `instructions.targets`

Instruction files that `init` manages by default when the selected profile writes AI scaffolds. This also shows up in `doctor`.

Supported targets:

- `claude`
- `copilot`
- `cursor`
- `windsurf`
- `agents`

`init --profile` and `init --ai` override this selection when you re-scaffold.
Without those overrides, `init --yes` preserves the existing config policy and only refreshes the scaffold files that belong to the selected profile.
