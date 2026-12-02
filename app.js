const svg = document.getElementById('topology');
const addNodeButton = document.getElementById('add-node');
const addLinkButton = document.getElementById('add-link');
const simulateButton = document.getElementById('simulate');
const resetButton = document.getElementById('reset');
const deleteButton = document.getElementById('delete-selected');
const modeBanner = document.getElementById('mode-banner');

const selectedName = document.getElementById('selected-name');
const selectedStatus = document.getElementById('selected-status');
const selectedLinks = document.getElementById('selected-links');

const NS = 'http://www.w3.org/2000/svg';
let selectedId = null;
let linkSourceId = null;
let linkMode = false;
let drag = null;

const initialNodes = [
  { id: 'gateway', name: 'API Gateway', x: 390, y: 90, status: 'healthy' },
  { id: 'auth', name: 'Auth Service', x: 180, y: 250, status: 'healthy' },
  { id: 'database', name: 'Primary Database', x: 390, y: 250, status: 'healthy' },
  { id: 'queue', name: 'Message Queue', x: 600, y: 250, status: 'healthy' },
  { id: 'worker', name: 'Background Worker', x: 600, y: 420, status: 'healthy' }
];

const initialLinks = [
  { id: 'gateway-auth', source: 'gateway', target: 'auth' },
  { id: 'gateway-db', source: 'gateway', target: 'database' },
  { id: 'gateway-queue', source: 'gateway', target: 'queue' },
  { id: 'queue-worker', source: 'queue', target: 'worker' }
];

let nodes = [];
let links = [];

function createSvgElement(name, attributes = {}) {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  return element;
}

function cloneInitialState() {
  nodes = initialNodes.map(node => ({ ...node }));
  links = initialLinks.map(link => ({ ...link }));
  selectedId = null;
  linkSourceId = null;
  setLinkMode(false);
}

function pointFromEvent(event) {
  const rect = svg.getBoundingRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function render() {
  svg.replaceChildren();

  const linkLayer = createSvgElement('g', { 'aria-label': 'Connections' });
  for (const link of links) {
    const source = nodes.find(node => node.id === link.source);
    const target = nodes.find(node => node.id === link.target);
    if (!source || !target) continue;

    const line = createSvgElement('line', {
      x1: source.x,
      y1: source.y,
      x2: target.x,
      y2: target.y,
      class: `link ${source.status === 'failed' || target.status === 'failed' ? 'failed' : ''}`
    });
    linkLayer.appendChild(line);
  }
  svg.appendChild(linkLayer);

  const nodeLayer = createSvgElement('g', { 'aria-label': 'Nodes' });
  for (const node of nodes) {
    const group = createSvgElement('g', {
      class: `node ${node.status} ${node.id === selectedId ? 'selected' : ''}`,
      transform: `translate(${node.x - 70} ${node.y - 42})`,
      tabindex: '0',
      role: 'button',
      'aria-label': `${node.name}, ${node.status}`,
      'data-id': node.id
    });

    group.appendChild(createSvgElement('rect', { class: 'node-shell', width: 140, height: 84, rx: 8 }));
    group.appendChild(createSvgElement('rect', { class: 'status-bar', width: 140, height: 5, rx: 8 }));

    const label = createSvgElement('text', { class: 'node-label', x: 12, y: 34 });
    label.textContent = node.name;
    group.appendChild(label);

    const status = createSvgElement('text', { class: 'status', x: 12, y: 56 });
    status.textContent = node.status.toUpperCase();
    group.appendChild(status);

    const connections = links.filter(link => link.source === node.id || link.target === node.id).length;
    const meta = createSvgElement('text', { class: 'node-meta', x: 12, y: 73 });
    meta.textContent = `${connections} connection${connections === 1 ? '' : 's'}`;
    group.appendChild(meta);

    group.addEventListener('pointerdown', event => startDrag(event, node));
    group.addEventListener('click', event => {
      event.stopPropagation();
      if (!drag) handleNodeClick(node.id);
    });
    group.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventEvent();
        handleNodeClick(node.id);
      }
    });

    nodeLayer.appendChild(group);
  }
  svg.appendChild(nodeLayer);

  updateInspector();
}

function handleNodeClick(id) {
  if (linkMode) {
    if (!linkSourceId) {
      linkSourceId = id;
      selectedId = id;
      modeBanner.textContent = 'Choose a second node to complete the link.';
    } else if (linkSourceId === id) {
      modeBanner.textContent = 'Choose a different second node.';
    } else {
      const duplicate = links.some(link =>
        (link.source === linkSourceId && link.target === id) ||
        (link.source === id && link.target === linkSourceId)
      );
      if (!duplicate) {
        links.push({ id: `link-${Date.now()}`, source: linkSourceId, target: id });
      }
      setLinkMode(false);
      linkSourceId = null;
    }
  } else {
    selectedId = id;
  }
  render();
}

function startDrag(event, node) {
  event.stopPropagation();
  if (linkMode) return;
  svg.setPointerCapture?.(event.pointerId);
  const point = pointFromEvent(event);
  drag = { id: node.id, dx: point.x - node.x, dy: point.y - node.y, moved: false };
}

svg.addEventListener('pointermove', event => {
  if (!drag) return;
  const point = pointFromEvent(event);
  const node = nodes.find(item => item.id === drag.id);
  if (!node) return;
  node.x = Math.max(70, Math.min(svg.clientWidth - 70, point.x - drag.dx));
  node.y = Math.max(42, Math.min(svg.clientHeight - 42, point.y - drag.dy));
  drag.moved = true;
  render();
});

svg.addEventListener('pointerup', () => {
  if (drag?.moved) selectedId = drag.id;
  drag = null;
});

svg.addEventListener('pointerleave', () => {
  if (drag) drag = null;
});

svg.addEventListener('click', () => {
  if (!linkMode) {
    selectedId = null;
    render();
  }
});

function setLinkMode(enabled) {
  linkMode = enabled;
  linkSourceId = null;
  addLinkButton.classList.toggle('active', enabled);
  modeBanner.classList.toggle('active', enabled);
  modeBanner.textContent = enabled ? 'Select the first node for the new link.' : '';
  if (enabled) selectedId = null;
}

function addNode() {
  const count = nodes.length + 1;
  const id = `node-${Date.now()}`;
  nodes.push({
    id,
    name: `Node ${count}`,
    x: 120 + ((count * 137) % Math.max(280, svg.clientWidth - 260)),
    y: 150 + ((count * 97) % Math.max(220, svg.clientHeight - 220)),
    status: 'healthy'
  });
  selectedId = id;
  setLinkMode(false);
  render();
}

function failCascade() {
  if (!selectedId) {
    modeBanner.textContent = 'Select a node first, then trigger Fail selected.';
    modeBanner.classList.add('active');
    setTimeout(() => {
      modeBanner.textContent = '';
      modeBanner.classList.remove('active');
    }, 2200);
    return;
  }

  nodes.forEach(node => node.status = 'healthy');
  const affected = new Set([selectedId]);
  let changed = true;

  while (changed) {
    changed = false;
    for (const link of links) {
      if (affected.has(link.source) && !affected.has(link.target)) {
        affected.add(link.target);
        changed = true;
      }
      if (affected.has(link.target) && !affected.has(link.source)) {
        affected.add(link.source);
        changed = true;
      }
    }
  }

  nodes.forEach(node => {
    if (affected.has(node.id)) node.status = 'failed';
  });
  render();
}

function deleteSelected() {
  if (!selectedId) return;
  nodes = nodes.filter(node => node.id !== selectedId);
  links = links.filter(link => link.source !== selectedId && link.target !== selectedId);
  selectedId = null;
  setLinkMode(false);
  render();
}

function updateInspector() {
  const node = nodes.find(item => item.id === selectedId);
  if (!node) {
    selectedName.textContent = 'No node selected';
    selectedStatus.textContent = '—';
    selectedLinks.textContent = '—';
    deleteButton.disabled = true;
    return;
  }

  const connectionCount = links.filter(link => link.source === node.id || link.target === node.id).length;
  selectedName.textContent = node.name;
  selectedStatus.textContent = node.status;
  selectedLinks.textContent = String(connectionCount);
  deleteButton.disabled = false;
}

addNodeButton.addEventListener('click', addNode);
addLinkButton.addEventListener('click', () => setLinkMode(!linkMode));
simulateButton.addEventListener('click', failCascade);
resetButton.addEventListener('click', () => {
  cloneInitialState();
  render();
});
deleteButton.addEventListener('click', deleteSelected);

cloneInitialState();
render();
