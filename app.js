(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WORLD = { width: 1000, height: 650 };
  const NODE_SIZE = { width: 170, height: 92 };
  const HISTORY_LIMIT = 100;
  const $ = id => document.getElementById(id);
  const elements = {
    svg: $('topology'), linkButton: $('add-link'), failButton: $('fail-selected'),
    deleteButton: $('delete-selected'), resetButton: $('reset'), message: $('status-message'),
    inspector: $('inspector-fields'), undoButton: $('undo'), redoButton: $('redo'),
    zoomIn: $('zoom-in'), zoomOut: $('zoom-out'), resetView: $('reset-view')
  };

  const defaultNodes = [
    { id: 'gateway', name: 'API Gateway', description: 'Public entry point for application requests.', x: 500, y: 105, status: 'healthy' },
    { id: 'auth', name: 'Auth Service', description: 'Validates identities and issues access tokens.', x: 205, y: 300, status: 'healthy' },
    { id: 'database', name: 'Primary Database', description: 'Stores application records.', x: 500, y: 300, status: 'healthy' },
    { id: 'queue', name: 'Message Queue', description: 'Buffers asynchronous work.', x: 795, y: 300, status: 'healthy' },
    { id: 'worker', name: 'Background Worker', description: 'Processes queued jobs.', x: 795, y: 535, status: 'healthy' }
  ];
  const defaultLinks = [
    { id: 'gateway-auth', source: 'gateway', target: 'auth', direction: 'directed', type: 'dependency', latency: 20, traffic: 'medium' },
    { id: 'gateway-database', source: 'gateway', target: 'database', direction: 'directed', type: 'dependency', latency: 12, traffic: 'high' },
    { id: 'gateway-queue', source: 'gateway', target: 'queue', direction: 'directed', type: 'dependency', latency: 8, traffic: 'medium' },
    { id: 'queue-worker', source: 'queue', target: 'worker', direction: 'directed', type: 'dependency', latency: 35, traffic: 'low' }
  ];

  const state = {
    nodes: [], links: [], selected: null, linkMode: false, linkSourceId: null,
    drag: null, pan: null, suppressClick: false,
    view: { x: 0, y: 0, width: WORLD.width, height: WORLD.height },
    undoStack: [], redoStack: []
  };

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function snapshot() { return { nodes: clone(state.nodes), links: clone(state.links) }; }
  function snapshotsEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function recordHistory(before) {
    const after = snapshot();
    if (snapshotsEqual(before, after)) return;
    state.undoStack.push(before);
    if (state.undoStack.length > HISTORY_LIMIT) state.undoStack.shift();
    state.redoStack.length = 0;
    updateHistoryControls();
  }
  function updateHistoryControls() {
    elements.undoButton.disabled = state.undoStack.length === 0;
    elements.redoButton.disabled = state.redoStack.length === 0;
  }
  function restoreSnapshot(value) {
    state.nodes = clone(value.nodes);
    state.links = clone(value.links);
    if (state.selected && !selectedItem()) state.selected = null;
    render();
  }
  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(snapshot());
    restoreSnapshot(state.undoStack.pop());
    updateHistoryControls();
    announce('Last topology edit undone.', 'success');
  }
  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(snapshot());
    restoreSnapshot(state.redoStack.pop());
    updateHistoryControls();
    announce('Topology edit redone.', 'success');
  }
  function announce(message, kind = '') {
    elements.message.textContent = message;
    if (kind) elements.message.dataset.kind = kind;
    else delete elements.message.dataset.kind;
  }
  function nodeById(id) { return state.nodes.find(node => node.id === id); }
  function linkById(id) { return state.links.find(link => link.id === id); }
  function selectedItem() {
    if (!state.selected) return null;
    return state.selected.kind === 'node' ? nodeById(state.selected.id) : linkById(state.selected.id);
  }
  function clampNode(node) {
    node.x = Math.max(NODE_SIZE.width / 2, Math.min(WORLD.width - NODE_SIZE.width / 2, node.x));
    node.y = Math.max(NODE_SIZE.height / 2, Math.min(WORLD.height - NODE_SIZE.height / 2, node.y));
  }
  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
    return element;
  }
  function createMarkers() {
    const defs = svgElement('defs');
    for (const [id, fill] of [['arrowhead', '#71879f'], ['arrowhead-selected', '#42cad8']]) {
      const marker = svgElement('marker', { id, markerWidth: 9, markerHeight: 8, refX: 8, refY: 4, orient: 'auto-start-reverse', markerUnits: 'strokeWidth' });
      marker.appendChild(svgElement('path', { d: 'M0,0 L9,4 L0,8 z', fill }));
      defs.appendChild(marker);
    }
    return defs;
  }
  function renderLinks(layer) {
    for (const link of state.links) {
      const source = nodeById(link.source);
      const target = nodeById(link.target);
      if (!source || !target) continue;
      const selected = state.selected?.kind === 'link' && state.selected.id === link.id;
      const group = svgElement('g', {
        class: `link-group${selected ? ' selected' : ''}`,
        'data-link-id': link.id, tabindex: '0', role: 'button',
        'aria-label': `${source.name} ${link.direction === 'bidirectional' ? 'is connected bidirectionally with' : 'affects'} ${target.name}; ${link.type}, ${link.latency} milliseconds, ${link.traffic} traffic. Press Enter or Space to edit.`
      });
      const shared = {
        x1: source.x, y1: source.y, x2: target.x, y2: target.y,
        'marker-end': `url(#${selected ? 'arrowhead-selected' : 'arrowhead'})`
      };
      if (link.direction === 'bidirectional') shared['marker-start'] = `url(#${selected ? 'arrowhead-selected' : 'arrowhead'})`;
      group.appendChild(svgElement('line', { ...shared, class: 'link-hit' }));
      group.appendChild(svgElement('line', {
        ...shared,
        class: `link${selected ? ' selected' : ''}${source.status === 'failed' || target.status === 'failed' ? ' failed' : ''}`
      }));
      layer.appendChild(group);
    }
  }
  function renderNode(layer, node) {
    const selected = state.selected?.kind === 'node' && state.selected.id === node.id;
    const group = svgElement('g', {
      class: `node${node.status === 'failed' ? ' failed' : ''}${selected ? ' selected' : ''}`,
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
    const count = state.links.filter(link => link.source === node.id || link.target === node.id).length;
    const meta = svgElement('text', { class: 'node-meta', x: 13, y: 80 });
    meta.textContent = `${count} connection${count === 1 ? '' : 's'}`;
    group.appendChild(meta);
    layer.appendChild(group);
  }
  function applyView() {
    elements.svg.setAttribute('viewBox', `${state.view.x} ${state.view.y} ${state.view.width} ${state.view.height}`);
  }
  function render() {
    applyView();
    elements.svg.replaceChildren(createMarkers());
    const links = svgElement('g', { 'aria-label': 'Dependencies' });
    renderLinks(links);
    elements.svg.appendChild(links);
    const nodes = svgElement('g', { 'aria-label': 'System nodes' });
    state.nodes.forEach(node => renderNode(nodes, node));
    elements.svg.appendChild(nodes);
    renderInspector();
    updateHistoryControls();
  }
  function makeField(labelText, control, hint = '') {
    const wrapper = document.createElement('label');
    wrapper.className = 'field';
    const label = document.createElement('span');
    label.className = 'field-label';
    label.textContent = labelText;
    wrapper.append(label, control);
    if (hint) {
      const help = document.createElement('small');
      help.textContent = hint;
      wrapper.appendChild(help);
    }
    return wrapper;
  }
  function textControl(value, placeholder, multiline = false) {
    const control = document.createElement(multiline ? 'textarea' : 'input');
    if (!multiline) control.type = 'text';
    control.value = value ?? '';
    control.placeholder = placeholder;
    control.maxLength = multiline ? 500 : 80;
    return control;
  }
  function selectControl(options, value) {
    const select = document.createElement('select');
    for (const [optionValue, label] of options) {
      const option = document.createElement('option');
      option.value = optionValue;
      option.textContent = label;
      select.appendChild(option);
    }
    select.value = value;
    return select;
  }
  function commitFieldChange(target, property, value, control, normalize = value => value) {
    const normalized = normalize(value);
    if (target[property] === normalized) return;
    const before = snapshot();
    target[property] = normalized;
    recordHistory(before);
    render();
    announce('Changes saved. Use Undo to reverse this edit.', 'success');
  }
  function renderInspector() {
    elements.inspector.replaceChildren();
    const item = selectedItem();
    elements.deleteButton.disabled = !item;
    elements.failButton.disabled = !item || state.selected.kind !== 'node';
    if (!item) {
      const empty = document.createElement('p');
      empty.className = 'empty-inspector';
      empty.textContent = 'Select a node or dependency to view and edit its details.';
      elements.inspector.appendChild(empty);
      return;
    }
    if (state.selected.kind === 'node') {
      const title = document.createElement('p');
      title.className = 'selection-type';
      title.textContent = 'System node';
      elements.inspector.appendChild(title);
      const name = textControl(item.name, 'System name');
      name.setAttribute('aria-label', 'Node name');
      name.addEventListener('change', () => {
        const value = name.value.trim();
        if (!value) { name.value = item.name; announce('Node name cannot be empty.', 'error'); return; }
        commitFieldChange(item, 'name', value, name);
      });
      elements.inspector.appendChild(makeField('Name', name));
      const description = textControl(item.description || '', 'Describe this system…', true);
      description.setAttribute('aria-label', 'Node description');
      description.addEventListener('change', () => commitFieldChange(item, 'description', description.value.trim(), description));
      elements.inspector.appendChild(makeField('Description', description));
      const status = document.createElement('p');
      status.className = 'detail-row';
      status.textContent = `Status: ${item.status}`;
      elements.inspector.appendChild(status);
      const connections = document.createElement('p');
      connections.className = 'detail-row';
      connections.textContent = `Connections: ${state.links.filter(link => link.source === item.id || link.target === item.id).length}`;
      elements.inspector.appendChild(connections);
      return;
    }

    const source = nodeById(item.source);
    const target = nodeById(item.target);
    const title = document.createElement('p');
    title.className = 'selection-type';
    title.textContent = `Dependency: ${source?.name ?? 'Unknown'} ${item.direction === 'bidirectional' ? '↔' : '→'} ${target?.name ?? 'Unknown'}`;
    elements.inspector.appendChild(title);
    const direction = selectControl([['directed', 'Directed (one way)'], ['bidirectional', 'Bidirectional']], item.direction);
    direction.setAttribute('aria-label', 'Link direction');
    direction.addEventListener('change', () => {
      if (hasConflictingLink(item, direction.value)) {
        direction.value = item.direction;
        announce('That direction would duplicate an existing connection.', 'error');
        return;
      }
      commitFieldChange(item, 'direction', direction.value, direction);
    });
    elements.inspector.appendChild(makeField('Direction', direction));
    const type = textControl(item.type || '', 'e.g. API call');
    type.setAttribute('aria-label', 'Link type');
    type.addEventListener('change', () => {
      const value = type.value.trim() || 'dependency';
      commitFieldChange(item, 'type', value, type);
    });
    elements.inspector.appendChild(makeField('Link type', type));
    const latency = document.createElement('input');
    latency.type = 'number'; latency.min = '0'; latency.max = '999999'; latency.step = '1'; latency.value = String(item.latency ?? 0);
    latency.setAttribute('aria-label', 'Latency in milliseconds');
    latency.addEventListener('change', () => {
      const value = Math.max(0, Math.min(999999, Number(latency.value) || 0));
      commitFieldChange(item, 'latency', value, latency);
    });
    elements.inspector.appendChild(makeField('Latency (ms)', latency));
    const traffic = selectControl([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], item.traffic || 'medium');
    traffic.setAttribute('aria-label', 'Traffic level');
    traffic.addEventListener('change', () => commitFieldChange(item, 'traffic', traffic.value, traffic));
    elements.inspector.appendChild(makeField('Traffic level', traffic));
  }
  function hasConflictingLink(candidate, direction = candidate.direction) {
    return state.links.some(other => {
      if (other.id === candidate.id) return false;
      const same = other.source === candidate.source && other.target === candidate.target;
      const reverse = other.source === candidate.target && other.target === candidate.source;
      return same || (direction === 'bidirectional' && reverse) || (other.direction === 'bidirectional' && reverse);
    });
  }
  function selectItem(kind, id, focus = false) {
    state.selected = { kind, id };
    render();
    if (focus) {
      const selector = kind === 'node' ? `[data-node-id="${CSS.escape(id)}"]` : `[data-link-id="${CSS.escape(id)}"]`;
      elements.svg.querySelector(selector)?.focus({ preventScroll: true });
    }
  }
  function setLinkMode(enabled) {
    state.linkMode = enabled;
    state.linkSourceId = null;
    elements.linkButton.classList.toggle('active', enabled);
    elements.linkButton.setAttribute('aria-pressed', String(enabled));
    announce(enabled ? 'Link mode: choose a source node, then its target. Press Escape to cancel.' : 'Select a node or dependency to inspect and edit it.');
  }
  function addConnection(sourceId, targetId) {
    if (sourceId === targetId) { announce('A system cannot link to itself. Choose a different target.', 'error'); return; }
    const candidate = { id: `link-${Date.now()}-${state.links.length}`, source: sourceId, target: targetId, direction: 'directed', type: 'dependency', latency: 0, traffic: 'medium' };
    if (hasConflictingLink(candidate)) { announce('That dependency already exists. Choose a different target.', 'error'); return; }
    const before = snapshot();
    state.links.push(candidate);
    state.selected = { kind: 'link', id: candidate.id };
    setLinkMode(false);
    render();
    recordHistory(before);
    announce('Directed dependency created. Edit its details in the inspector.', 'success');
  }
  function activateNode(id, focus = false) {
    const node = nodeById(id);
    if (!node) return;
    if (state.linkMode) {
      if (!state.linkSourceId) {
        state.linkSourceId = id;
        state.selected = { kind: 'node', id };
        render();
        announce(`Source selected: ${node.name}. Now choose its target.`);
      } else addConnection(state.linkSourceId, id);
      return;
    }
    selectItem('node', id, focus);
    announce(`${node.name} selected.`);
  }
  function pointFromEvent(event) {
    const rect = elements.svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: state.view.x, y: state.view.y };
    return {
      x: state.view.x + (event.clientX - rect.left) * state.view.width / rect.width,
      y: state.view.y + (event.clientY - rect.top) * state.view.height / rect.height
    };
  }
  function closestDataTarget(target, selector) {
    const element = target instanceof Element ? target.closest(selector) : null;
    return element && elements.svg.contains(element) ? element : null;
  }
  function nodeTarget(target) { return closestDataTarget(target, '[data-node-id]'); }
  function linkTarget(target) { return closestDataTarget(target, '[data-link-id]'); }

  elements.svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 && event.button !== 1) return;
    const nodeElement = nodeTarget(event.target);
    if (nodeElement && event.button === 0 && !state.linkMode) {
      const node = nodeById(nodeElement.dataset.nodeId);
      if (!node) return;
      event.preventDefault();
      state.drag = { id: node.id, before: snapshot(), offsetX: pointFromEvent(event).x - node.x, offsetY: pointFromEvent(event).y - node.y, moved: false };
      elements.svg.setPointerCapture?.(event.pointerId);
      return;
    }
    if (!nodeElement && !linkTarget(event.target)) {
      event.preventDefault();
      state.pan = { pointerId: event.pointerId, start: pointFromEvent(event), viewX: state.view.x, viewY: state.view.y, moved: false };
      elements.svg.classList.add('panning');
      elements.svg.setPointerCapture?.(event.pointerId);
    }
  });
  elements.svg.addEventListener('pointermove', event => {
    if (state.drag) {
      const point = pointFromEvent(event);
      const node = nodeById(state.drag.id);
      if (!node) return;
      const x = point.x - state.drag.offsetX;
      const y = point.y - state.drag.offsetY;
      if (!state.drag.moved && Math.hypot(x - node.x, y - node.y) < 3) return;
      state.drag.moved = true;
      node.x = x; node.y = y; clampNode(node);
      render();
      return;
    }
    if (state.pan) {
      const point = pointFromEvent(event);
      const dx = point.x - state.pan.start.x;
      const dy = point.y - state.pan.start.y;
      if (Math.hypot(dx, dy) > 1) state.pan.moved = true;
      state.view.x = state.pan.viewX - dx;
      state.view.y = state.pan.viewY - dy;
      applyView();
    }
  });
  function finishPointer(event) {
    if (state.drag) {
      const drag = state.drag;
      state.drag = null;
      if (drag.moved) {
        state.selected = { kind: 'node', id: drag.id };
        recordHistory(drag.before);
        state.suppressClick = true;
        render();
        announce(`${nodeById(drag.id)?.name ?? 'System'} moved.`, 'success');
        window.setTimeout(() => { state.suppressClick = false; }, 0);
      }
    }
    if (state.pan) {
      const panned = state.pan.moved;
      state.pan = null;
      elements.svg.classList.remove('panning');
      if (panned) {
        state.suppressClick = true;
        window.setTimeout(() => { state.suppressClick = false; }, 0);
      }
    }
    if (event && elements.svg.hasPointerCapture?.(event.pointerId)) elements.svg.releasePointerCapture(event.pointerId);
  }
  elements.svg.addEventListener('pointerup', finishPointer);
  elements.svg.addEventListener('pointercancel', finishPointer);
  elements.svg.addEventListener('click', event => {
    if (state.suppressClick) { state.suppressClick = false; return; }
    const node = nodeTarget(event.target);
    if (node) { activateNode(node.dataset.nodeId); return; }
    const link = linkTarget(event.target);
    if (link && !state.linkMode) { selectItem('link', link.dataset.linkId); return; }
    if (!state.linkMode && !node && !link) { state.selected = null; render(); }
  });
  elements.svg.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.linkMode) {
      event.preventDefault(); setLinkMode(false); render(); return;
    }
    const nodeElement = nodeTarget(event.target);
    const linkElement = linkTarget(event.target);
    if (linkElement && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); selectItem('link', linkElement.dataset.linkId, true); return;
    }
    if (!nodeElement) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); activateNode(nodeElement.dataset.nodeId, true); return;
    }
    const node = nodeById(nodeElement.dataset.nodeId);
    if (!node) return;
    const step = event.shiftKey ? 20 : 5;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const before = snapshot();
    node.x += delta[0]; node.y += delta[1]; clampNode(node);
    state.selected = { kind: 'node', id: node.id };
    render(); focusSelectedNode(); recordHistory(before);
    announce(`${node.name} moved with the keyboard.`, 'success');
  });
  function focusSelectedNode() {
    const id = state.selected?.id;
    if (!id) return;
    elements.svg.querySelector(`[data-node-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }

  function zoomAt(factor, clientX, clientY) {
    const rect = elements.svg.getBoundingClientRect();
    const anchor = clientX == null ? { x: state.view.x + state.view.width / 2, y: state.view.y + state.view.height / 2 } : pointFromEvent({ clientX, clientY });
    const width = Math.max(320, Math.min(1800, state.view.width * factor));
    const height = width * WORLD.height / WORLD.width;
    const ratio = width / state.view.width;
    state.view.x = anchor.x - (anchor.x - state.view.x) * ratio;
    state.view.y = anchor.y - (anchor.y - state.view.y) * ratio;
    state.view.width = width;
    state.view.height = height;
    if (!rect.width) return;
    applyView();
  }
  elements.zoomIn.addEventListener('click', () => zoomAt(0.8));
  elements.zoomOut.addEventListener('click', () => zoomAt(1.25));
  elements.resetView.addEventListener('click', () => {
    state.view = { x: 0, y: 0, width: WORLD.width, height: WORLD.height };
    applyView(); announce('Canvas view reset.', 'success');
  });
  elements.svg.addEventListener('wheel', event => {
    event.preventDefault();
    zoomAt(event.deltaY < 0 ? 0.9 : 1.1, event.clientX, event.clientY);
  }, { passive: false });

  elements.linkButton.addEventListener('click', () => setLinkMode(!state.linkMode));
  elements.undoButton.addEventListener('click', undo);
  elements.redoButton.addEventListener('click', redo);
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault(); redo();
    }
  });
  elements.failButton.addEventListener('click', () => {
    const selected = state.selected?.kind === 'node' ? nodeById(state.selected.id) : null;
    if (!selected) { announce('Select a system node first, then choose Fail selected.', 'error'); return; }
    for (const node of state.nodes) node.status = 'healthy';
    const affected = new Set([selected.id]);
    const pending = [selected.id];
    while (pending.length) {
      const sourceId = pending.shift();
      for (const link of state.links) {
        if (link.source === sourceId && !affected.has(link.target)) { affected.add(link.target); pending.push(link.target); }
      }
    }
    for (const node of state.nodes) if (affected.has(node.id)) node.status = 'failed';
    render();
    announce(`${affected.size} system${affected.size === 1 ? '' : 's'} failed, following outgoing dependencies from ${selected.name}.`, 'error');
  });
  elements.deleteButton.addEventListener('click', () => {
    const item = selectedItem();
    if (!item) return;
    const before = snapshot();
    const selection = state.selected;
    if (selection.kind === 'node') {
      state.nodes = state.nodes.filter(node => node.id !== item.id);
      state.links = state.links.filter(link => link.source !== item.id && link.target !== item.id);
      announce(`${item.name} and its connected links were deleted.`, 'success');
    } else {
      state.links = state.links.filter(link => link.id !== item.id);
      announce('Dependency deleted.', 'success');
    }
    state.selected = null;
    if (state.linkSourceId === item.id) setLinkMode(false);
    render(); recordHistory(before);
  });
  elements.resetButton.addEventListener('click', () => {
    const before = snapshot();
    state.nodes = clone(defaultNodes);
    state.links = clone(defaultLinks);
    state.selected = null; state.drag = null; state.pan = null;
    state.view = { x: 0, y: 0, width: WORLD.width, height: WORLD.height };
    setLinkMode(false); render(); recordHistory(before);
    announce('Topology reset to the five default systems.', 'success');
  });

  state.nodes = clone(defaultNodes);
  state.links = clone(defaultLinks);
  render();
})();
