# SysMesh

SysMesh is a small, dependency-free browser app for exploring a directed system topology and a basic cascade-failure scenario.

## Milestone 1

The initial version provides a responsive dark interface, five default systems, four directed dependencies, node selection and dragging, keyboard node movement, link creation, node deletion, reset, and a simple cascade trigger. A failed system propagates failure through its outgoing dependencies. Changes are held in memory and reset on page reload.

## Run locally

Open `index.html` in a modern browser, or serve this directory with any static file server. No package installation, build step, backend, or external dependency is required.

For example, if Python is installed:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- Select a node with a pointer, or focus it with Tab and activate with Enter or Space.
- Drag a node to move it. When focused, use the arrow keys to move it (hold Shift for larger steps).
- Choose **Create link**, select the source node, then select the target. Escape cancels link mode. Self-links and duplicate directed links are rejected.
- Choose **Fail selected** to fail the selected node and systems reachable along its outgoing links.
- Choose **Delete selected** to remove a node and its links, or **Reset** to restore the default topology.

## GitHub Pages

This is a static site. Configure Pages to publish from the `main` branch and the `/(root)` directory. The page and stylesheet use relative paths so the application can be served from a repository subpath.

## License

MIT. See [LICENSE](LICENSE).
