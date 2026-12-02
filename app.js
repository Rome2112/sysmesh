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
    zoomIn: $('zoom-in'), zoomOut: $('zoom-out'), resetView: $('reset-view'),
    runPause: $('run-pause'), stepSimulation: $('step-simulation'), resetSimulation: $('reset-simulation'),
    speed: $('simulation-speed'), trace: $('cascade-trace'), simulationState: $('simulation-state')
  };

  const defaultNodes = [
    { id: 'gateway', name: 'API Gateway', description: 'Public entry point for application requests.', x: 500, y: 105, status: 'healthy' },
    { id: 'auth', name: 'Auth Service', description: 'Validates identities and issues access tokens.', x: 205, y: 300, status: 'healthy' },
    { id: 'database', name: 'Primary Database', description: 'Stores application records.', x: 500, y: 300, status: 'healthy' },
    { id: 'queue', name: 'Message Queue', description: 'Buffers asynchronous work.', x: 795, y: 300, status: 'healthy' },
    { id: 'worker', name: 'Background Worker', description: 'Processes queued jobs.', x: 795, y: 535, status: 'healthy' }
  ];
  const defaultLinks = [
    { id: 'gateway-auth', source: 'gateway', target: 'auth', direction: 'directed', type: 'dependency', latency: 20, probability: 100, traffic: 'medium' },
    { id: 'gateway-database', source: 'gateway', target: 'database', direction: 'directed', type: 'dependency', latency: 12, probability: 100, traffic: 'high' },
    { id: 'gateway-queue', source: 'gateway', target: 'queue', direction: 'directed', type: 'dependency', latency: 8, probability: 100, traffic: 'medium' },
    { id: 'queue-worker', source: 'queue', target: 'worker', direction: 'directed', type: 'dependency', latency: 35, probability: 100, traffic: 'low' }
  ];

  const state = {
    nodes: [], links: [], selected: null, linkMode: false, linkSourceId: null,
    drag: null, pan: null, suppressClick: false,
    view: { x: 0, y: 0, width: WORLD.width, height: WORLD.height },
    undoStack: [], redoStack: [],
    simulation: {
      running: false, started: false, queue: [], discovered: new Set(), trace: [],
      timer: null, clock: 0, speed: 1, sequence: 0
    }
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

  // Marker dimensions are specified in SVG user units, not multiplied by stroke width.
  function createMarkers() {
    const defs = svgElement('defs');
    for (const [id, fill] of [['arrowhead', '#71879f'], ['arrowhead-selected', '#42cad8']]) {
      const marker = svgElement('marker', {
        id, viewBox: '0 0 10 8', markerWidth: 10, markerHeight: 8,
        refX: 9, refY: 4, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse'
      });
      marker.appendChild(svgElement('path', { d: 'M0,0 L9,4 L0,8 z', fill }));
      defs.appendChild(marker);
    }
    return defs;
  }
  function clippedEndpoints(source, target) {
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    if (!dx && !dy) return { x1: source.x, y1: source.y, x2: target.x, y2: target.y };
    const scale = Math.min(
      (NODE_SIZE.width / 2) / Math.max(Math.abs(dx), 0.0001),
      (NODE_SIZE.height / 2) / Math.max(Math.abs(dy), 0.0001)
    );
    return {
      x1: source.x + dx * scale, y1: source.y + dy * scale,
      x2: target.x - dx * scale, y2: target.y - dy * scale
    };
  }
  function renderLinks(layer) {
    for (const link of state.links) {
      const source = nodeById(link.source);
      const target = nodeById(link.target);
      if (!source || !target) continue;
      const selected = state.selected?.kind === 'link' && state.selected.id === link.id;
      const endpoints = clippedEndpoints(source, target);
      const group = svgElement('g', {
        class: `link-group${selected ? ' selected' : ''}`,
        'data-link-id': link.id, tabindex: '0', role: 'button',
        'aria-label': `${source.name} ${link.direction === 'bidirectional' ? 'is connected bidirectionally with' : 'affects'} ${target.name}; ${link.type}, ${link.latency} milliseconds, ${link.probability ?? 100} percent probability, ${link.traffic} traffic. Press Enter or Space to edit.`
      });
      const markerId = selected ? 'arrowhead-selected' : 'arrowhead';
      const markerAttributes = { 'marker-end': `url(#${markerId})` };
      if (link.direction === 'bidirectional') markerAttributes['marker-start'] = `url(#${markerId})`;
      group.appendChild(svgElement('line', { ...endpoints, class: 'link-hit' }));
      group.appendChild(svgElement('line', {
        ...endpoints, ...markerAttributes,
        class: `link${selected ? ' selected' : ''}${source.status === 'failed' || target.status === 'failed' ? ' failed' : ''}`
      }));
      layer.appendChild(group);
    }
  }
  function renderNode(layer, node) {
    const selected = state.selected?.kind === 'node' && state.selected.id === node.id;
    const group = svgElement('g', {
      class: `node status-${node.status}${selected ? ' selected' : ''}`,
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
    renderSimulation();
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
  function commitFieldChange(target, property, value) {
    if (target[property] === value) return;
    const before = snapshot();
    target[property] = value;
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
        commitFieldChange(item, 'name', value);
      });
      elements.inspector.appendChild(makeField('Name', name));
      const description = textControl(item.description || '', 'Describe this system…', true);
      description.setAttribute('aria-label', 'Node description');
      description.addEventListener('change', () => commitFieldChange(item, 'description', description.value.trim()));
      elements.inspector.appendChild(makeField('Description', description));
      const status = document.createElement('p');
      status.className = `detail-row state-text state-${item.status}`;
      status.textContent = `Simulation status: ${item.status}`;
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
      commitFieldChange(item, 'direction', direction.value);
    });
    elements.inspector.appendChild(makeField('Direction', direction));
    const type = textControl(item.type || '', 'e.g. API call');
    type.setAttribute('aria-label', 'Link type');
    type.addEventListener('change', () => commitFieldChange(item, 'type', type.value.trim() || 'dependency'));
    elements.inspector.appendChild(makeField('Link type', type));
    const latency = document.createElement('input');
    latency.type = 'number'; latency.min = '0'; latency.max = '999999'; latency.step = '1'; latency.value = String(item.latency ?? 0);
    latency.setAttribute('aria-label', 'Propagation delay in milliseconds');
    latency.addEventListener('change', () => {
      const value = Math.max(0, Math.min(999999, Number(latency.value) || 0));
      commitFieldChange(item, 'latency', value);
    });
    elements.inspector.appendChild(makeField('Delay (ms)', latency, 'Propagation delay used by the cascade.'));
    const probability = document.createElement('input');
    probability.type = 'number'; probability.min = '0'; probability.max = '100'; probability.step = '1'; probability.value = String(item.probability ?? 100);
    probability.setAttribute('aria-label', 'Cascade probability percentage');
    probability.addEventListener('change', () => {
      const value = Math.max(0, Math.min(100, Number(probability.value) || 0));
      commitFieldChange(item, 'probability', value);
    });
    elements.inspector.appendChild(makeField('Failure probability (%)', probability, 'Chance that failure propagates across this link.'));
    const traffic = selectControl([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], item.traffic || 'medium');
    traffic.setAttribute('aria-label', 'Traffic level');
    traffic.addEventListener('change', () => commitFieldChange(item, 'traffic', traffic.value));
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
    const candidate = { id: `link-${Date.now()}-${state.links.length}`, source: sourceId, target: targetId, direction: 'directed', type: 'dependency', latency: 0, probability: 100, traffic: 'medium' };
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

  // Simulation is intentionally separate from topology history and does not alter link settings.
  function outgoingLinks(nodeId) {
    return state.links.filter(link => link.source === nodeId || (link.direction === 'bidirectional' && link.target === nodeId));
  }
  function targetFor(link, sourceId) {
    return link.source === sourceId ? link.target : link.source;
  }
  function addTrace(message, kind = '') {
    state.simulation.trace.push({ message, kind });
    if (state.simulation.trace.length > 200) state.simulation.trace.shift();
  }
  function scheduleFrom(node) {
    for (const link of outgoingLinks(node.id)) {
      const targetId = targetFor(link, node.id);
      if (!targetId || state.simulation.discovered.has(targetId)) continue;
      state.simulation.discovered.add(targetId);
      const target = nodeById(targetId);
      if (target) target.status = 'degraded';
      state.simulation.queue.push({
        type: 'propagate', linkId: link.id, sourceId: node.id, targetId,
        dueAt: state.simulation.clock + Math.max(0, Number(link.latency) || 0),
        sequence: state.simulation.sequence++
      });
    }
    sortSimulationQueue();
  }
  function sortSimulationQueue() {
    state.simulation.queue.sort((a, b) => a.dueAt - b.dueAt || a.sequence - b.sequence);
  }
  function clearSimulationTimer() {
    if (state.simulation.timer !== null) window.clearTimeout(state.simulation.timer);
    state.simulation.timer = null;
  }
  function startSimulation() {
    const selected = state.selected?.kind === 'node' ? nodeById(state.selected.id) : null;
    if (!selected) { announce('Select a system node first, then choose Start cascade.', 'error'); return; }
    clearSimulationTimer();
    state.simulation.running = false;
    state.simulation.started = true;
    state.simulation.queue = [];
    state.simulation.discovered = new Set([selected.id]);
    state.simulation.trace = [];
    state.simulation.clock = 0;
    state.simulation.sequence = 0;
    for (const node of state.nodes) node.status = 'healthy';
    selected.status = 'failed';
    addTrace(`${selected.name} — initial failure`, 'failed');
    scheduleFrom(selected);
    render();
    announce(`Cascade started at ${selected.name}. Run automatically or step through each event.`, 'success');
  }
  function processNextEvent() {
    const sim = state.simulation;
    if (!sim.queue.length) {
      sim.running = false;
      clearSimulationTimer();
      renderSimulation();
      return false;
    }
    const event = sim.queue.shift();
    sim.clock = event.dueAt;
    const target = nodeById(event.targetId);
    if (event.type === 'recover') {
      if (target && target.status === 'recovering') {
        target.status = 'healthy';
        addTrace(`${target.name} recovered; failure did not propagate`, 'healthy');
      }
      render();
      return true;
    }
    const link = linkById(event.linkId);
    if (!target || !link) { render(); return true; }
    const probability = Math.max(0, Math.min(100, Number(link.probability ?? 100)));
    const propagated = Math.random() * 100 < probability;
    const source = nodeById(event.sourceId);
    if (propagated) {
      target.status = 'failed';
      addTrace(`${target.name} failed from ${source?.name ?? 'upstream system'} (${probability}% link probability)`, 'failed');
      scheduleFrom(target);
    } else {
      target.status = 'recovering';
      addTrace(`${target.name} resisted propagation (${probability}% link probability); recovering`, 'recovering');
      sim.queue.push({ type: 'recover', targetId: target.id, dueAt: sim.clock + 500, sequence: sim.sequence++ });
      sortSimulationQueue();
    }
    render();
    return true;
  }
  function finishIfIdle() {
    const sim = state.simulation;
    if (!sim.queue.length && !sim.running) {
      elements.simulationState.textContent = sim.started ? 'Complete' : 'Idle';
      elements.simulationState.dataset.state = sim.started ? 'complete' : 'idle';
      elements.runPause.textContent = 'Run';
      elements.runPause.disabled = !sim.started;
      elements.stepSimulation.disabled = !sim.started;
      elements.resetSimulation.disabled = !sim.started;
    }
  }
  function runSimulation() {
    const sim = state.simulation;
    if (!sim.started) { announce('Choose a node and start the cascade first.', 'error'); return; }
    if (sim.running) {
      sim.running = false;
      clearSimulationTimer();
      renderSimulation();
      announce('Cascade paused. Use Step or Run to continue.');
      return;
    }
    if (!sim.queue.length) { finishIfIdle(); announce('Cascade is complete. Reset simulation to run it again.', 'success'); return; }
    sim.running = true;
    renderSimulation();
    announce('Cascade is running.', 'success');
    scheduleSimulationTick();
  }
  function scheduleSimulationTick() {
    const sim = state.simulation;
    if (!sim.running || !sim.queue.length) {
      sim.running = false;
      finishIfIdle();
      return;
    }
    sortSimulationQueue();
    const wait = Math.max(0, sim.queue[0].dueAt - sim.clock) / sim.speed;
    sim.timer = window.setTimeout(() => {
      sim.timer = null;
      if (!sim.running) return;
      processNextEvent();
      if (sim.running && sim.queue.length) scheduleSimulationTick();
      else {
        sim.running = false;
        renderSimulation();
        if (!sim.queue.length) announce('Cascade complete. Review the trace or reset the simulation.', 'success');
      }
    }, wait);
  }
  function stepSimulation() {
    const sim = state.simulation;
    if (!sim.started) { announce('Choose a node and start the cascade first.', 'error'); return; }
    if (sim.running) { announce('Pause the running cascade before stepping.', 'error'); return; }
    if (!sim.queue.length) { finishIfIdle(); announce('Cascade is complete.', 'success'); return; }
    processNextEvent();
    finishIfIdle();
    announce(sim.queue.length ? 'Processed one cascade event. Step again or press Run.' : 'Cascade complete. Review the trace or reset the simulation.', sim.queue.length ? 'success' : 'success');
  }
  function resetSimulation() {
    const sim = state.simulation;
    clearSimulationTimer();
    sim.running = false;
    sim.started = false;
    sim.queue = [];
    sim.discovered.clear();
    sim.trace = [];
    sim.clock = 0;
    sim.sequence = 0;
    for (const node of state.nodes) node.status = 'healthy';
    render();
    announce('Simulation reset. Topology edits and link settings were preserved.', 'success');
  }
  function renderSimulation() {
    const sim = state.simulation;
    elements.simulationState.textContent = sim.running ? 'Running' : sim.started ? (sim.queue.length ? 'Paused' : 'Complete') : 'Idle';
    elements.simulationState.dataset.state = sim.running ? 'running' : sim.started ? (sim.queue.length ? 'paused' : 'complete') : 'idle';
    elements.runPause.textContent = sim.running ? 'Pause' : 'Run';
    elements.runPause.disabled = !sim.started || (!sim.queue.length && !sim.running);
    elements.stepSimulation.disabled = !sim.started || sim.running || !sim.queue.length;
    elements.resetSimulation.disabled = !sim.started;
    elements.speed.value = String(sim.speed);
    elements.trace.replaceChildren();
    if (!sim.trace.length) {
      const empty = document.createElement('li');
      empty.className = 'trace-empty';
      empty.textContent = 'Start a cascade to see propagation order.';
      elements.trace.appendChild(empty);
    } else {
      for (const entry of sim.trace) {
        const row = document.createElement('li');
        row.className = `trace-entry trace-${entry.kind}`;
        row.textContent = entry.message;
        elements.trace.appendChild(row);
      }
      elements.trace.scrollTop = elements.trace.scrollHeight;
    }
  }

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
  elements.speed.addEventListener('change', () => {
    state.simulation.speed = Math.max(0.25, Number(elements.speed.value) || 1);
    if (state.simulation.running) {
      clearSimulationTimer();
      scheduleSimulationTick();
    }
    announce(`Simulation speed set to ${state.simulation.speed}×.`);
  });
  elements.failButton.addEventListener('click', startSimulation);
  elements.runPause.addEventListener('click', runSimulation);
  elements.stepSimulation.addEventListener('click', stepSimulation);
  elements.resetSimulation.addEventListener('click', resetSimulation);
  elements.deleteButton.addEventListener('click', () => {
    const item = selectedItem();
    if (!item) return;
    const before = snapshot();
    const selection = state.selected;
    if (selection.kind === 'node') {
      state.nodes = state.nodes.filter(node => node.id !== item.id);
      state.links = state.links.filter(link => link.source !== item.id && link.target !== item.id);
      if (state.simulation.started) resetSimulation();
      announce(`${item.name} and its connected links were deleted.`, 'success');
    } else {
      state.links = state.links.filter(link => link.id !== item.id);
      if (state.simulation.started) resetSimulation();
      announce('Dependency deleted.', 'success');
    }
    state.selected = null;
    if (state.linkSourceId === item.id) setLinkMode(false);
    render(); recordHistory(before);
  });
  elements.resetButton.addEventListener('click', () => {
    const before = snapshot();
    if (state.simulation.started) resetSimulation();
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
