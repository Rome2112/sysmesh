(() => {
  'use strict';

  const button = document.getElementById('run');
  const results = document.getElementById('results');
  const summary = document.getElementById('summary');
  const frame = document.getElementById('app');

  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  function appWindow() { return frame.contentWindow; }
  function appDocument() { return frame.contentDocument; }
  function assert(condition, message) { if (!condition) throw new Error(message); }
  async function waitFor(check, message, timeout = 1500) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (check()) return;
      await pause(20);
    }
    assert(false, message);
  }
  function click(selector) {
    const element = appDocument().querySelector(selector);
    assert(element, `Missing app control: ${selector}`);
    element.click();
    return element;
  }
  function node(id) {
    const element = appDocument().querySelector(`[data-node-id="${id}"]`);
    assert(element, `Expected topology node ${id} to exist`);
    element.dispatchEvent(new (appWindow().MouseEvent)('click', { bubbles: true }));
    return element;
  }
  async function freshApp() {
    frame.src = `../index.html?test=${Date.now()}-${Math.random()}`;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out loading app iframe')), 5000);
      frame.onload = () => { clearTimeout(timeout); resolve(); };
    });
    appWindow().confirm = () => true;
    await pause(40);
  }
  async function setImportFile(contents) {
    const win = appWindow();
    const file = new win.File([contents], 'workspace.json', { type: 'application/json' });
    const transfer = new win.DataTransfer();
    transfer.items.add(file);
    const input = appDocument().getElementById('import-file');
    input.files = transfer.files;
    input.dispatchEvent(new (win.Event)('change', { bubbles: true }));
    await pause(80);
  }
  async function test(name, fn) {
    try {
      await fn();
      results.insertAdjacentHTML('beforeend', `<li class="pass">PASS — ${name}</li>`);
      return true;
    } catch (error) {
      const escaped = String(error.message).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[character]));
      results.insertAdjacentHTML('beforeend', `<li class="fail">FAIL — ${name}: ${escaped}</li>`);
      return false;
    }
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    results.replaceChildren();
    summary.textContent = 'Running…';
    let passed = 0;
    let total = 0;
    const run = async (name, fn) => { total++; if (await test(name, fn)) passed++; };

    await run('default topology initializes five nodes and four links', async () => {
      await freshApp();
      assert(appDocument().querySelectorAll('[data-node-id]').length === 5, 'Expected five initial nodes');
      assert(appDocument().querySelectorAll('[data-link-id]').length === 4, 'Expected four initial links');
    });

    await run('link creation and duplicate/self-link validation', async () => {
      await freshApp();
      click('#add-link'); node('auth'); node('worker');
      assert(appDocument().querySelectorAll('[data-link-id]').length === 5, 'New directed link was not created');
      click('#add-link'); node('auth'); node('worker');
      assert(appDocument().querySelectorAll('[data-link-id]').length === 5, 'Duplicate link should not be added');
      assert(appDocument().getElementById('status-message').textContent.toLowerCase().includes('already exists'), 'Duplicate rejection should be announced');
      click('#add-link'); node('auth'); node('auth');
      assert(appDocument().querySelectorAll('[data-link-id]').length === 5, 'Self-link should not be added');
    });

    await run('selected node deletion removes its connected links', async () => {
      await freshApp(); appWindow().confirm = () => true;
      node('auth'); click('#delete-selected');
      assert(!appDocument().querySelector('[data-node-id="auth"]'), 'Node should be deleted');
      assert(appDocument().querySelectorAll('[data-link-id]').length === 3, 'Connected links should also be deleted');
    });

    await run('topology reset restores defaults', async () => {
      await freshApp(); appWindow().confirm = () => true;
      node('auth'); click('#delete-selected'); click('#reset');
      assert(appDocument().querySelectorAll('[data-node-id]').length === 5, 'Reset should restore five nodes');
      assert(appDocument().querySelectorAll('[data-link-id]').length === 4, 'Reset should restore four links');
    });

    await run('cascade processes scheduled links in delay order', async () => {
      await freshApp();
      node('gateway'); click('#fail-selected');
      click('#step-simulation');
      const queue = appDocument().querySelector('[data-node-id="queue"]');
      assert(queue?.getAttribute('aria-label').includes('failed'), 'Lowest-delay gateway→queue event should fail first');
      assert(appDocument().getElementById('cascade-trace').textContent.includes('Message Queue'), 'Trace should list first affected system');
    });

    await run('JSON schema/version validation rejects unsupported documents without replacing graph', async () => {
      await freshApp();
      const invalid = JSON.stringify({ format: 'sysmesh-workspace', version: 999, nodes: [], links: [], simulation: { speed: 1 } });
      await setImportFile(invalid);
      assert(appDocument().querySelectorAll('[data-node-id]').length === 5, 'Invalid import must leave current graph intact');
      assert(appDocument().getElementById('status-message').textContent.includes('Unsupported workspace version'), 'Version error should be reported');
    });

    await run('localStorage save and load restore workspace edits and SVG label', async () => {
      await freshApp();
      const storageKey = 'sysmesh.workspace.v1';
      appWindow().localStorage.removeItem(storageKey);
      node('gateway');

      let name = appDocument().querySelector('[aria-label="Node name"]');
      assert(name, 'Node inspector name field should exist');
      name.value = 'Saved Gateway';
      name.dispatchEvent(new (appWindow().Event)('input', { bubbles: true }));
      name.dispatchEvent(new (appWindow().Event)('change', { bubbles: true }));
      await waitFor(
        () => appDocument().querySelector('[data-node-id="gateway"] .node-label')?.textContent === 'Saved Gateway',
        'Name edit should update the SVG label before save'
      );
      click('#save-local');

      const saved = JSON.parse(appWindow().localStorage.getItem(storageKey) || 'null');
      assert(saved?.nodes?.find(item => item.id === 'gateway')?.name === 'Saved Gateway', 'Save should serialize the current edited name');

      // A change event re-renders the inspector, so always edit the fresh input.
      name = appDocument().querySelector('[aria-label="Node name"]');
      assert(name, 'Inspector name field should remain available after save');
      name.value = 'Temporary';
      name.dispatchEvent(new (appWindow().Event)('input', { bubbles: true }));
      name.dispatchEvent(new (appWindow().Event)('change', { bubbles: true }));
      await waitFor(
        () => appDocument().querySelector('[data-node-id="gateway"] .node-label')?.textContent === 'Temporary',
        'Second edit should update the SVG label'
      );

      click('#load-local');
      await waitFor(
        () => appDocument().querySelector('[data-node-id="gateway"] .node-label')?.textContent === 'Saved Gateway',
        'Load should restore the saved SVG node label'
      );
      node('gateway');
      assert(appDocument().querySelector('[aria-label="Node name"]')?.value === 'Saved Gateway', 'Inspector should show the restored name when the node is selected');
    });

    summary.textContent = `${passed}/${total} tests passed${passed === total ? ' — all clear.' : ' — review failures above.'}`;
    button.disabled = false;
  });
})();
