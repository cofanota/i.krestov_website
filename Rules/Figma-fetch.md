# Figma fetch workflow

Figma file: `AljSb4CwLzLzox6hhoSUvj` (Site 26 / Web '27)

**HARD RULE:** See [`.cursor/rules/figma-mcp-fresh-stop.mdc`](../.cursor/rules/figma-mcp-fresh-stop.mdc). If live Figma data was not fetched in the current session, **stop work** — do not implement from cache or memory.

## Preferred: Figma MCP (current session)

1. Confirm Figma MCP is connected (Cursor → MCP / reload window if missing).
2. For the page you are building, call MCP on the **exact** node-id from the user URL or frame name.

### Common nodes (December redesign)

| Page / frame | Node ID |
|--------------|---------|
| **December section overview** | `15001:13797` |
| Desktop hero | `15001:13806` |
| Desktop scrolled | `15005:423` |
| Tablet | `15008:15997` |
| Mobile hero | `15007:15489` |
| Mobile scrolled | `15007:15786` |
| Case component | `15003:16426` |
| Post component | `15005:416` |
| Snap media cell | `15007:15451` |

Legacy file `cpLveNkdlW6XRiHClNtgWn` (one-page / bottom pill) is archived reference only — do not implement new UI from it.

### MCP calls (in order)

1. `create_session` — `fileKey` + task description
2. `get_design_context` — `fileKey` + `nodeId` (+ screenshot)
3. `get_screenshot` — same node if visual parity needs a dedicated render
4. Download assets from URLs returned in that response only (`download_assets` or curl)

## Fallback: Figma REST API

Only if MCP is unavailable **and** the user provides `FIGMA_ACCESS_TOKEN` (Figma → Settings → Security → Personal access tokens).

```bash
export FIGMA_ACCESS_TOKEN="your-token"
curl -sS "https://api.figma.com/v1/files/AljSb4CwLzLzox6hhoSUvj/nodes?ids=15001%3A13806" \
  -H "X-Figma-Token: $FIGMA_ACCESS_TOKEN"
```

Save the JSON with a timestamp. Still **stop** if neither MCP nor a successful REST fetch happened in-session — do not reuse an old export.

## Stale sources — never use for implementation

- `agent-tools/*.txt` from past agent runs
- Chat summaries or transcript HTML/CSS
- `.figma-cache/*` unless re-fetched in the **current** session
- Guessed copy, spacing, or assets

## After a successful fetch

Implement in `index.html` and CSS to match the live export. Keep temporary Figma asset URLs out of shipping HTML — download into `assets/` first.
