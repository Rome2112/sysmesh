# SysMesh

SysMesh is a dependency-free browser application for editing system dependency maps and exploring configurable cascade failures. It uses plain HTML, CSS, JavaScript, and SVG; there is no framework, package installation, backend, or build step.

## Features

- Five example services with directed dependencies, draggable node cards, keyboard movement, and link creation.
- Inspector editing for node names/descriptions and link direction, type, latency, traffic, and propagation probability.
- Link self/duplicate protection, node/link deletion, topology reset, and undo/redo.
- SVG pan/zoom, compact direction-aware arrow markers, and touch-friendly pointer interaction.
- Cascade simulation with healthy/degraded/recovering/failed states, adjustable speed, run/pause, step controls, delay/probability rules, and ordered trace.
- Browser-local save/load/clear and versioned JSON import/export with schema validation and destructive-action confirmations.
- Responsive dark interface, keyboard-accessible controls, visible focus rings, and live status announcements.

## Run locally

Open `index.html` directly, or serve the project root using any static server. Serving over HTTP is recommended so browser storage and file APIs behave consistently.

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>.

## Controls

- **Select/edit:** select a node or link on the canvas or with Tab, then Enter/Space. Edit the selected item's properties in the inspector.
- **Move nodes:** drag with a mouse/touch pointer, or focus a node and use arrow keys; hold Shift for larger keyboard steps.
- **Create dependencies:** choose **Create link**, select the source, then the target. Escape exits link mode. Self-links and duplicate/overlapping links are blocked.
- **Pan/zoom:** drag empty canvas to pan; use the wheel or +/− buttons to zoom. **Reset view** returns to the original viewport.
- **History:** **Undo**/**Redo** or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z. Topology edits are tracked; simulation state is separate.
- **Simulate:** select a node and choose **Start cascade**. **Run**/**Pause** or **Step** through events. Link delay is in milliseconds; probability is 0–100%; the speed selector scales the schedule. The trace shows outcomes in event order.
- **Simulation reset:** restores node statuses and clears the trace without changing topology or link settings.
- **Topology reset/deletion:** destructive actions request confirmation. **Reset topology** restores the five default nodes and four links.
- **Browser storage:** **Save** stores the current workspace in this browser's localStorage; **Load** validates and replaces the current workspace; **Clear saved** removes only the saved copy.
- **Files:** **Export JSON** downloads a workspace. **Import JSON** validates the file before replacing the current graph and simulation setup.

## Versioned workspace JSON

The supported format is version 1. It stores node positions and descriptions, link direction/type/delay/probability/traffic, and the simulation speed. Runtime trace/timer state is deliberately not exported.

```json
{
  "format": "sysmesh-workspace",
  "version": 1,
  "nodes": [
    { "id": "gateway", "name": "API Gateway", "description": "Public entry point", "x": 500, "y": 105, "status": "healthy" }
  ],
  "links": [
    { "id": "gateway-api", "source": "gateway", "target": "api", "direction": "directed", "type": "dependency", "latency": 20, "probability": 100, "traffic": "medium" }
  ],
  "simulation": { "speed": 1 }
}
```

Imports require `format`, supported `version`, valid unique IDs, in-range coordinates, valid link endpoints/properties, and an allowed speed (0.5, 1, 2, or 4). Malformed, oversized, duplicate, or unsupported-version documents are rejected without replacing the active workspace.

## Lightweight browser tests

No test framework or dependency is required. Start the local server as above, then open <http://localhost:8000/tests/> and press **Run tests**. The browser runner loads the real application in a same-origin frame and covers default topology initialization, link creation and duplicate/self-link rejection, deletion, reset, cascade ordering, JSON version validation, and localStorage save/load. It reports each assertion in the page.

## GitHub Pages

The app references `style.css` and `app.js` with relative paths, and the test runner uses paths relative to its own directory. To publish the app, configure repository **Settings → Pages** to deploy from the `main` branch and `/(root)`. The expected site URL is <https://rome2112.github.io/sysmesh/>. The `/tests/` page can also be opened from the published site to run the browser checks. No workflow or build configuration is required.

## License

MIT. See [LICENSE](LICENSE).
