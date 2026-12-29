import assert from 'node:assert/strict';
import test from 'node:test';
import type { MenuItemConstructorOptions } from 'electron';
import { acceleratorFor, AppMenu, checkMenus, type PageMenu } from './appMenu.ts';

const item = (key: string, extra: object = {}) => ({ type: 'item', key, label: key, enabled: true, ...extra });
const page = (items: unknown[], id = 'file') => checkMenus([{ id, label: 'File', items }])!;

/** Stands in for Electron: keeps what was built, and says which window is in front. */
function setup() {
  const log: string[] = [];
  const state = { installs: 0, resets: 0, appInFront: true, minimized: false, open: () => {}, close: () => {}, template: [] as MenuItemConstructorOptions[] };
  const live = (list: MenuItemConstructorOptions[]): any[] => list.map((t) => ({ ...t, enabled: t.enabled ?? true, checked: t.checked ?? false, submenu: Array.isArray(t.submenu) ? { items: live(t.submenu) } : null }));
  let items: any[] = [];
  const menu = new AppMenu({
    install: (template, onOpen, onClose) => {
      Object.assign(state, { open: onOpen, close: onClose });
      state.installs++;
      state.template = template;
      items = live(template);
      return { items };
    },
    reset: () => void state.resets++,
    minimized: () => state.minimized,
    send: (key) => state.appInFront && log.push(`send ${key}`) > 0,
    toFirstResponder: (selector) => void log.push(`responder ${selector}`),
  });
  const find = (label: string, list = items): any => {
    for (const i of list) {
      if (i.label === label && !i.submenu) return i;
      const inside = i.submenu && find(label, i.submenu.items);
      if (inside) return inside;
    }
    return undefined;
  };
  const choose = (label: string, byKey = false) => find(label).click(find(label), undefined, { triggeredByAccelerator: byKey, metaKey: byKey });
  return { menu, state, log, find, choose, titles: () => items.map((i) => i.role ?? i.label) };
}

test('the page’s menus follow the app menu, and choosing an item tells the page its key', () => {
  const s = setup();
  s.menu.show(page([item('file.open'), { type: 'submenu', label: 'Export', items: [item('file.exportCsv')] }]));
  assert.deepEqual(s.titles(), ['appMenu', 'File']);
  s.choose('file.open');
  s.choose('file.exportCsv');
  assert.deepEqual(s.log, ['send file.open', 'send file.exportCsv']);
});

test('a shortcut the page declined does not run the command after all', () => {
  const s = setup();
  s.menu.show(page([item('file.save', { shortcuts: ['Ctrl+S'] })]));
  assert.equal(s.find('file.save').accelerator, 'Cmd+S');
  s.choose('file.save', true);
  assert.deepEqual(s.log, []);
});

test('Edit commands reach text fields and system dialogs, even while no markup is selected', () => {
  const s = setup();
  s.menu.show(page([item('edit.copy', { enabled: false }), item('edit.paste')]));
  assert.equal(s.find('edit.copy').enabled, true);
  assert.equal(s.find('edit.paste').role, 'paste');
  s.choose('edit.copy', true);
  s.choose('edit.copy');
  s.state.appInFront = false;
  s.choose('edit.copy');
  assert.deepEqual(s.log, ['responder copy:', 'send edit.copy', 'responder copy:']);
});

test('ticks and greying change in place; the menu is built again only when its items change', () => {
  const s = setup();
  s.menu.show(page([item('view.grid', { checked: false }), item('edit.group', { enabled: false })]));
  s.menu.show(page([item('view.grid', { checked: true }), item('edit.group')]));
  assert.equal(s.state.installs, 1);
  assert.equal(s.find('view.grid').checked, true);
  assert.equal(s.find('edit.group').enabled, true);
  s.menu.show(page([item('view.grid', { checked: true })]));
  assert.equal(s.state.installs, 2);
});

test('a tick that macOS flips is put back until the page says it changed', () => {
  const s = setup();
  s.menu.show(page([item('view.grid', { checked: true })]));
  s.find('view.grid').checked = false;
  s.choose('view.grid');
  assert.equal(s.find('view.grid').checked, true);
});

test('with no window left, the plain menu comes back once', () => {
  const s = setup();
  s.menu.show(undefined);
  assert.equal(s.state.resets, 0);
  s.menu.show(page([item('a')]));
  s.menu.show(undefined);
  s.menu.show(undefined);
  assert.equal(s.state.resets, 1);
  s.menu.show(page([item('a')]));
  assert.equal(s.state.installs, 2);
});

test('an ampersand in a name is shown, not taken as a mnemonic', () => {
  const s = setup();
  s.menu.show(page([item('sign', { label: 'Sign & Certify' })]));
  assert.ok(s.find('Sign && Certify'));
});

test('only Cmd shortcuts are shown, never ones that typing or macOS would set off', () => {
  assert.equal(acceleratorFor(['Ctrl+Shift+S']), 'Shift+Cmd+S');
  assert.equal(acceleratorFor(['Ctrl+Alt+I']), 'Alt+Cmd+I');
  assert.equal(acceleratorFor(['Ctrl+F4', 'Ctrl+W']), 'Cmd+W');
  assert.equal(acceleratorFor(['Plus', 'Shift+Plus', 'Ctrl+Plus']), 'Cmd+Plus');
  assert.equal(acceleratorFor(['Ctrl+Minus']), 'Cmd+-');
  for (const none of ['L', 'Alt+T', 'Shift+F9', 'F7', 'Ctrl+H', 'Ctrl+Q', 'Ctrl+C', 'nonsense']) assert.equal(acceleratorFor([none]), undefined, none);
});

test('anything malformed from the page is refused whole', () => {
  const bad: unknown[] = [
    null,
    {},
    [{ id: 'file', label: 'File' }],
    [{ id: 'file', label: 'File', items: [{ type: 'role', role: 'quit' }] }],
    [{ id: 'file', label: 'File', items: [item('a', { enabled: 'yes' })] }],
    [{ id: 'file', label: 'File', items: [item('a', { label: 'x'.repeat(501) })] }],
    [{ id: 'file', label: 'File', items: Array.from({ length: 3001 }, () => item('a')) }],
  ];
  for (const value of bad) assert.equal(checkMenus(value), null);
  let deep: unknown = item('a');
  for (let i = 0; i < 6; i++) deep = { type: 'submenu', label: 'x', items: [deep] };
  assert.equal(checkMenus([{ id: 'file', label: 'File', items: [deep] }]), null);
});

test('fields the page adds are dropped, so it cannot set a role or a click', () => {
  const menus: PageMenu[] = page([item('a', { role: 'quit', click: 'x' })]);
  assert.deepEqual(Object.keys(menus[0]!.items[0]!).sort(), ['checked', 'enabled', 'key', 'label', 'shortcuts', 'text', 'type']);
});

test('an item that gains or loses its tick box is built again', () => {
  const s = setup();
  s.menu.show(page([item('a')]));
  assert.equal(s.find('a').type, 'normal');
  s.menu.show(page([item('a', { checked: true })]));
  assert.equal(s.state.installs, 2);
  assert.equal(s.find('a').type, 'checkbox');
});

test('while a menu is open its ticks change, but new items wait until it closes', async () => {
  const s = setup();
  s.menu.show(page([item('a', { checked: false })]));
  s.state.open();
  s.menu.show(page([item('a', { checked: true })]));
  assert.equal(s.find('a').checked, true);
  s.menu.show(page([item('a', { checked: true }), item('b')]));
  s.menu.show(page([item('a', { checked: true }), item('c')]));
  assert.equal(s.state.installs, 1);
  s.state.close();
  s.choose('a'); // The click arrives after the close.
  assert.equal(s.state.installs, 1);
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(s.state.installs, 2);
  assert.ok(s.find('c'));
  assert.deepEqual(s.log, ['send a']);
});

test('moving to the next menu along does not replace the menu bar', async () => {
  const s = setup();
  s.menu.show(page([item('a')]));
  s.state.open();
  s.menu.show(undefined);
  s.state.close();
  s.state.open();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(s.state.resets, 0);
  s.state.close();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(s.state.resets, 1);
});

test('with the window minimized no page saw the shortcut, so it runs', () => {
  const s = setup();
  s.state.minimized = true;
  s.menu.show(page([item('file.open', { shortcuts: ['Ctrl+O'] })]));
  s.choose('file.open', true);
  assert.deepEqual(s.log, ['send file.open']);
});

test('Help is macOS’s Help menu, which has its search', () => {
  const s = setup();
  s.menu.show(page([item('help.docs')], 'help'));
  assert.deepEqual(s.titles(), ['appMenu', 'help']);
});

test('the limits on what a page may send', () => {
  const menu = (extra: object) => [{ id: 'file', label: 'File', items: [item('a', extra)] }];
  assert.ok(checkMenus(menu({ shortcuts: Array(20).fill('L') })));
  assert.equal(checkMenus(menu({ shortcuts: Array(21).fill('L') })), null);
  assert.equal(checkMenus(menu({ shortcuts: ['x'.repeat(51)] })), null);
  assert.equal(checkMenus(Array.from({ length: 21 }, () => ({ id: 'a', label: 'a', items: [] }))), null);
  assert.equal(checkMenus([{ id: 1, label: 'File', items: [] }]), null);
  assert.equal(checkMenus([{ id: 'file', label: {}, items: [] }]), null);
});

test('an item is an Edit command by its key, whatever else the page says', () => {
  const textOf = (key: string, extra = {}) => (page([item(key, extra)])[0]!.items[0] as { text?: string }).text;
  assert.equal(textOf('edit.selectAll'), 'selectAll');
  assert.equal(textOf('file.save', { text: 'paste' }), undefined);
  assert.equal(textOf('paste'), undefined);
  assert.equal(textOf('edit.constructor'), undefined);
});

test('an item chosen with Return, or from Help’s search, runs like a click', () => {
  const s = setup();
  s.menu.show(page([item('view.grid'), item('edit.copy')]));
  for (const label of ['view.grid', 'edit.copy']) s.find(label).click(s.find(label), undefined, { triggeredByAccelerator: true, metaKey: false });
  assert.deepEqual(s.log, ['send view.grid', 'send edit.copy']);
});
