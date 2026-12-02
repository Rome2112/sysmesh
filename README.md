# SysMesh

SysMesh is a dependency-free browser app for exploring a directed system topology and a basic cascade-failure scenario.

## Milestones

- **Milestone 1:** responsive dark interface, five default systems and four directed dependencies, pointer and keyboard node movement, link creation, deletion, reset, and basic cascade failure.
- **Milestone 2:** edit node names and descriptions; select links to edit direction, type, latency, and traffic; undo/redo topology edits; zoom and pan the canvas.

Topology changes are kept in memory and reset on page reload. No backend, build step, or external dependency is required.

## Run locally

Open `index.html` in a modern browser, or serve this directory with any static file server. For example:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- Select a node or link to edit it in the inspector. Node name and description, and link direction, type, latency, and traffic level are editable.
- Drag nodes to move them. When focused, arrow keys move a node; hold Shift for larger steps.
- Choose **Create link**, select the source node, then its target. Escape cancels. Self-links and duplicate or overlapping connections are rejected.
- Drag empty canvas to pan. Use the mouse wheel or zoom controls to zoom, and **Reset view** to return to the default viewport.
- **Undo** and **Redo** (also Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z) reverse or reapply node movement, edits, link changes, deletions, and reset actions.
- **Fail selected** triggers the basic outgoing-dependency cascade. It is not part of topology edit history.

## GitHub Pages

Configure Pages to publish from the `main` branch and the `/(root)` directory. Relative asset paths support deployment from a repository subpath.

## License

MIT. See [LICENSE](LICENSE).
