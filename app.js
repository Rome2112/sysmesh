(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const VIEWBOX = { width: 1000, height: 650 };
  const NODE_SIZE = { width: 170, height: 92 };
  const elements = {
    svg: document.getElementById('topology'),
    linkButton: document.getElementById('add-link'),
    failButton: document.getElementById('fail-selected'),
    deleteButton: document.getElementById('delete-selected'),
    resetButton: document.getElementById('reset'),
    message: document.getElementById('status-message'),
    name: document.getElementById('selected-name'),
    status: document.getElementById('selected-status'),
    links: document.getElementById('selected-links')
  };

  const defaultNodes = [
    { id: 'gateway', name: 'API Gateway', x: 500, y: 105, status: 'healthy' },
    { id: 'auth', name: 'Auth Service', x: 205, y: 300, status: 'healthy' },
    { id: 'database', name: 'Primary Database', x: 500, y: 300, status: 'healthy' },
    { id: 'queue', name: 'Message Queue', x: 795, y: 300, status: 'healthy' },
    { id: 'worker', name: 'Background Worker', x: 795, y: 535, status: 'healthy' }
  ];
  const defaultLinks = [
    { id: 'gateway-auth', source: 'gateway', target: 'auth' },
    { id: 'gateway-database', source: 'gateway', target: 'database' },
    { id: 'gateway-queue', source: 'gateway', target: 'queue' },
    { id: 'queue-worker', source: 'queue', target: 'worker' }
  ];

  const state = {
    nodes: [],
    links: [],
    selectedId: null,
    linkMode: false,
    linkSourceId: null,
    drag: null,
    suppressClick: false,
    nextNodeNumber: 1
  };

  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
    return element;
  }

  function announce(message, kind = '') {
    elements.message.textContent = message;
    if (kind) elements.message.dataset.kind = kind;
    else delete elements.message.dataset.kind;
  }

  function nodeById(id) {
    return state.nodes.find(node => node.id === id);
  }

  function clampNode(node) {
    node.x = Math.max(NODE_SIZE.width / 2, Math.min(VIEWBOX.width - NODE_SIZE.width / 2, node.x));
    node.y = Math.max(NODE_SIZE.height / 2, Math.min(VIEWBOX.height - NODE_SIZE.height / 2, node.y));
  }

  function createMarker() {
    const defs = svgElement('defs');
    const marker = svgElement('marker', {
      id: 'arrowhead', markerWidth: 9, markerHeight: 8, refX: 8, refY: 4,
      orient: 'auto', markerUnits: 'strokeWidth'
    });
    marker.appendChild(svgElement('path', { d: 'M0,0 L9,4 L0,8 z', fill: '#71879f' }));
    defs.appendChild(marker);
    return defs;
  }

  function renderLinks(layer) {
    for (const link of state.links) {
      const source = nodeById(link.source);
      const target = nodeById(link.target);
      if (!source || !target) continue;
      const line = svgElement('line', {
        x1: source.x, y1: source.y, x2: target.x, y2: target.y,
        class: `link${source.status === 'failed' || target.status === 'failed' ? ' failed' : ''}`,
        'marker-end': 'url(#arrowhead)',
        'aria-label': `${source.name} affects ${target.name}`
      });
      layer.appendChild(line);
    }
  }

  function renderNode(layer, node) {
    const group = svgElement('g', {
      class: `node${node.status === 'failed' ? ' failed' : ''}${node.id === state.selectedId ? ' selected' : ''}`,
      transform: `translate(${node.x - NODE_SIZE.width / 2} ${node.y - NODE_SIZE.height / 2})`,
      tabindex: '0', role: 'button', 'data-node-id': node.id,
      'aria-label': `${node.name}, ${node.status}. Press Enter or Space to select. Use arrow keys to move.`
    });
    group.appendChild(svgElement('rect', { class: 'node-shell', width: NODE_SIZE.width, height: NODE_SIZE.height, rx: 9 }));
    group.appendChild(svgElement('rect', { class: 'status-bar', width: NODE_SIZE.width, height: 5, rx: 3 }));

    const name = svgElement('text', { class: 'node-label', x: 13, y: 37 });
    name.textContent = node.name;
    group.appendChild(name);
    const status = svgElement('text', { class: 'status', x: 13, y: 61 });
    status.textContent = node.status.toUpperCase();
    group.appendChild(status);
    const connectionCount = state.links.filter(link => link.source === node.id || link.target === node.id).length;
    const meta = svgElement('text', { class: 'node-meta', x: 13, y: 80 });
    meta.textContent = `${connectionCount} connection${connectionCount === 1 ? '' : 's'}`;
    group.appendChild(meta);
    layer.appendChild(group);
  }

  function updateInspector() {
    const node = nodeById(state.selectedId);
    if (!node) {
      elements.name.textContent = 'No node selected';
      elements.status.textContent = '—';
      elements.links.textContent = '—';
      elements.deleteButton.disabled = true;
      elements.failButton.disabled = true;
      return;
    }
    const outgoing = state.links.filter(link => link.source === node.id).length;
    const incoming = state.links.filter(link => link.target === node.id).length;
    elements.name.textContent = node.name;
    elements.status.textContent = node.status;
    elements.links.textContent = `${outgoing} outgoing · ${incoming} incoming`;
    elements.deleteButton.disabled = false;
    elements.failButton.disabled = false;
  }

  function render() {
    elements.svg.replaceChildren();
    elements.svg.appendChild(createMarker());
    const linkLayer = svgElement('g', { 'aria-label': 'Directed dependencies' });
    renderLinks(linkLayer);
    elements.svg.appendChild(linkLayer);
    const nodeLayer = svgElement('g', { 'aria-label': 'System nodes' });
    state.nodes.forEach(node => renderNode(nodeLayer, node));
    elements.svg.appendChild(nodeLayer);
    updateInspector();
  }

  function focusSelectedNode() {
    const selected = [...elements.svg.querySelectorAll('[data-node-id]')]
      .find(node => node.dataset.nodeId === state.selectedId);
    selected?.focus({ preventScroll: true });
  }

  function selectNode(id, focus = false) {
    state.selectedId = id;
    render();
    if (focus) focusSelectedNode();
  }

  function setLinkMode(enabled) {
    state.linkMode = enabled;
    state.linkSourceId = null;
    elements.linkButton.classList.toggle('active', enabled);
    elements.linkButton.setAttribute('aria-pressed', String(enabled));
    announce(enabled ? 'Link mode: select the source system, then the system it affects. Press Escape to cancel.' : 'Select a node to inspect it. Drag nodes to move them.');
  }

  function hasLink(sourceId, targetId) {
    return state.links.some(link => link.source === sourceId && link.target === targetId);
  }

  function handleNodeActivation(id, focus = false) {
    if (!nodeById(id)) return;
    if (!state.linkMode) {
      state.selectedId = id;
      render();
      if (focus) focusSelectedNode();
      announce(`${nodeById(id).name} selected.`);
      return;
    }
    if (!state.linkSourceId) {
      state.linkSourceId = id;
      state.selectedId = id;
      render();
      announce(`Source selected: ${nodeById(id).name}. Now choose the system it affects.`);
      return;
    }
    if (state.linkSourceId === id) {
      announce('A system cannot link to itself. Choose a different target.', 'error');
      return;
    }
    if (hasLink(state.linkSourceId, id)) {
      announce('That dependency already exists. Choose a different target.', 'error');
      return;
    }
    const source = nodeById(state.linkSourceId);
    const target = nodeById(id);
    state.links.push({ id: `link-${Date.now()}-${state.links.length}`, source: source.id, target: target.id });
    state.selectedId = target.id;
    setLinkMode(false);
    render();
    announce(`Dependency added: ${source.name} affects ${target.name}.`, 'success');
  }

  function pointFromEvent(event) {
    const rect = elements.svg.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * VIEWBOX.width / rect.width,
      y: (event.clientY - rect.top) * VIEWBOX.height / rect.height
    };
  }

  function nodeFromEventTarget(target) {
    const group = target instanceof Element ? target.closest('[data-node-id]') : null;
    return group && elements.svg.contains(group) ? group : null;
  }

  elements.svg.addEventListener('pointerdown', event => {
    const group = nodeFromEventTarget(event.target);
    if (!group || event.button !== 0 || state.linkMode) return;
    const node = nodeById(group.dataset.nodeId);
    if (!node) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    state.drag = { id: node.id, offsetX: point.x - node.x, offsetY: point.y - node.y, moved: false };
    elements.svg.setPointerCapture?.(event.pointerId);
  });

  elements.svg.addEventListener('pointermove', event => {
    if (!state.drag) return;
    const point = pointFromEvent(event);
    const node = nodeById(state.drag.id);
    if (!node) return;
    const nextX = point.x - state.drag.offsetX;
    const nextY = point.y - state.drag.offsetY;
    if (!state.drag.moved && Math.hypot(nextX - node.x, nextY - node.y) < 3) return;
    state.drag.moved = true;
    node.x = nextX;
    node.y = nextY;
    clampNode(node);
    render();
  });

  function finishDrag(event) {
    if (!state.drag) return;
    const drag = state.drag;
    state.drag = null;
    if (drag.moved) {
      state.selectedId = drag.id;
      state.suppressClick = true;
      render();
      announce(`${nodeById(drag.id)?.name ?? 'System'} moved.`);
      window.setTimeout(() => { state.suppressClick = false; }, 0);
    }
    if (event && elements.svg.hasPointerCapture?.(event.pointerId)) {
      elements.svg.releasePointerCapture(event.pointerId);
    }
  }

  elements.svg.addEventListener('pointerup', finishDrag);
  elements.svg.addEventListener('pointercancel', finishDrag);

  elements.svg.addEventListener('click', event => {
    if (state.suppressClick) {
      state.suppressClick = false;
      return;
    }
    const group = nodeFromEventTarget(event.target);
    if (group) {
      handleNodeActivation(group.dataset.nodeId, false);
    } else if (!state.linkMode && state.selectedId) {
      state.selectedId = null;
      render();
    }
  });

  elements.svg.addEventListener('keydown', event => {
    const group = nodeFromEventTarget(event.target);
    if (event.key === 'Escape' && state.linkMode) {
      event.preventDefault();
      setLinkMode(false);
      render();
      return;
    }
    if (!group) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleNodeActivation(group.dataset.nodeId, true);
      return;
    }
    const node = nodeById(group.dataset.nodeId);
    if (!node) return;
    const step = event.shiftKey ? 20 : 5;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    node.x += delta[0];
    node.y += delta[1];
    clampNode(node);
    state.selectedId = node.id;
    render();
    focusSelectedNode();
    announce(`${node.name} moved with the keyboard.`);
  });

  elements.linkButton.addEventListener('click', () => setLinkMode(!state.linkMode));

  elements.failButton.addEventListener('click', () => {
    const selected = nodeById(state.selectedId);
    if (!selected) {
      announce('Select a system first, then choose Fail selected.', 'error');
      return;
    }
    for (const node of state.nodes) node.status = 'healthy';
    const affected = new Set([selected.id]);
    const pending = [selected.id];
    while (pending.length) {
      const sourceId = pending.shift();
      for (const link of state.links) {
        if (link.source === sourceId && !affected.has(link.target)) {
          affected.add(link.target);
          pending.push(link.target);
        }
      }
    }
    for (const node of state.nodes) {
      if (affected.has(node.id)) node.status = 'failed';
    }
    render();
    announce(`${affected.size} system${affected.size === 1 ? '' : 's'} failed, following outgoing dependencies from ${selected.name}.`, 'error');
  });

  elements.deleteButton.addEventListener('click', () => {
    const selected = nodeById(state.selectedId);
    if (!selected) return;
    state.nodes = state.nodes.filter(node => node.id !== selected.id);
    state.links = state.links.filter(link => link.source !== selected.id && link.target !== selected.id);
    state.selectedId = null;
    if (state.linkSourceId === selected.id) setLinkMode(false);
    render();
    announce(`${selected.name} and its connected links were deleted.`, 'success');
  });

  elements.resetButton.addEventListener('click', () => {
    state.nodes = defaultNodes.map(node => ({ ...node }));
    state.links = defaultLinks.map(link => ({ ...link }));
    state.selectedId = null;
    state.drag = null;
    state.nextNodeNumber = 1;
    setLinkMode(false);
    render();
    announce('Topology reset to the five default systems.', 'success');
  });

  state.nodes = defaultNodes.map(node => ({ ...node }));
  state.links = defaultLinks.map(link => ({ ...link }));
  render();
})();
