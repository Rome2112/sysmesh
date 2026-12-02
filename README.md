# SysMesh

SysMesh is a dependency-free browser app for exploring a directed system topology and configurable cascade-failure scenarios.

## Milestones

- **Milestone 1:** responsive dark interface, five default systems and four directed dependencies, pointer and keyboard node movement, link creation, deletion, reset, and basic cascade failure.
- **Milestone 2:** edit node names and descriptions; select links to edit direction, type, latency, and traffic; undo/redo topology edits; zoom and pan the canvas.
- **Milestone 3:** compact direction-aware link markers; per-link cascade probability and delay; healthy, degraded, recovering, and failed states; run/pause, step, speed selection, ordered trace, and simulation-only reset.
- **Milestone 4:** explicit local save/load/clear, versioned JSON import/export, import validation, and confirmation safeguards for destructive changes.

No backend, build step, or external dependency is required. Saved browser workspaces are stored locally under the browser's site storage; they are not synced between devices.

## Run locally

Open `index.html` in a modern browser, or serve this directory with any static file server. For example:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- Select a node or link to edit it in the inspector. Node name and description, and link direction, type, delay, probability, and traffic level are editable.
- Drag nodes to move them. When focused, arrow keys move a node; hold Shift for larger steps.
- Choose **Create link**, select the source node, then its target. Escape cancels. Self-links and duplicate or overlapping connections are rejected.
- Drag empty canvas to pan. Use the mouse wheel or zoom controls to zoom, and **Reset view** to return to the default viewport.
- **Undo** and **Redo** (also Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z) reverse or reapply topology edits.
- Select a node and choose **Start cascade**. Each outgoing dependency schedules a propagation event using its delay (milliseconds) and probability (0–100%). Bidirectional links propagate either way.
- **Run** automatically processes scheduled events, with the selected speed scaling event delays. **Pause** stops the run; **Step** processes one event. The trace lists outcomes in processing order.
- **Reset simulation** restores all node statuses to healthy and clears the trace without changing topology or link settings. **Reset topology** restores the default graph after confirmation.
- **Save** stores the current versioned workspace in this browser's localStorage. **Load** validates and replaces the current workspace from that saved copy. **Clear saved** removes only the saved copy.
- **Export JSON** downloads a versioned workspace file. **Import JSON** validates the format, schema, bounds, and version before replacing current data; unsupported versions and malformed files are rejected safely.

The JSON format uses `format: "sysmesh-workspace"` and `version: 1`. It contains the node and link arrays plus simulation speed. Importing or loading stops an active simulation and starts with an empty trace; topology, node state, per-link simulation settings, and speed are retained from the imported/saved workspace.

## GitHub Pages

Configure Pages to publish from the `main` branch and the `/(root)` directory. Relative asset paths support deployment from a repository subpath.

## License

MIT. See [LICENSE](LICENSE).
