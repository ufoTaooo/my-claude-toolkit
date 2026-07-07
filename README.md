# my-claude-toolkit

[![CI](https://github.com/ufoTaooo/my-claude-toolkit/actions/workflows/ci.yml/badge.svg)](https://github.com/ufoTaooo/my-claude-toolkit/actions/workflows/ci.yml)

A personal [Claude Code](https://code.claude.com) **plugin marketplace** —
small, practical plugins that fix real workflow gaps.

## Plugins

| Plugin                                        | What it does                                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`history-tools`](./plugins/history-tools/)   | Relocate Claude Code session history when you move/rename a project, so `--resume` keeps working. |
| [`verify-edge-extension`](./plugins/verify-edge-extension/) | Load an unpacked MV3 browser extension in real Edge and run your end-to-end scenarios, asserting real browser state via the service worker. |

## Install

Add this marketplace, then install the plugin you want:

```
/plugin marketplace add ufoTaooo/my-claude-toolkit
/plugin install history-tools@my-claude-toolkit
```

(Replace `ufoTaooo/my-claude-toolkit` with the actual `owner/repo` if you fork
or rename it.)

To update later:

```
/plugin marketplace update my-claude-toolkit
```

## Repository layout

```
my-claude-toolkit/
├── .claude-plugin/
│   └── marketplace.json        # marketplace catalog (lists the plugins below)
├── plugins/
│   └── history-tools/          # one plugin = one directory
│       ├── .claude-plugin/
│       │   └── plugin.json
│       ├── commands/           # slash commands (*.md)
│       ├── scripts/            # supporting scripts
│       ├── test/
│       └── README.md
├── LICENSE
└── README.md
```

## Adding more plugins

This repo is structured to grow. To add another plugin:

1. Create `plugins/<your-plugin>/.claude-plugin/plugin.json`.
2. Add its components — any of `commands/`, `skills/`, `agents/`, `hooks/`,
   `.mcp.json`, etc. (see the
   [plugin reference](https://code.claude.com/docs/en/plugins-reference)).
3. Add an entry to the `plugins` array in
   `.claude-plugin/marketplace.json` with its `name` and `source`
   (e.g. `"./plugins/your-plugin"`).
4. Run `claude plugin validate .` before publishing.

## Development

```bash
# Validate the marketplace + plugins
claude plugin validate .

# Run a plugin's tests
cd plugins/history-tools && node --test
```

## License

[MIT](./LICENSE)
