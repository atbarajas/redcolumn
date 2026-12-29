import assert from 'node:assert/strict';
import test from 'node:test';
import type { Command } from '../commands/appCommands.ts';
import { menuEntries, menus, type MenuContext, type MenuEntry } from '../components/menuModel.ts';
import type { NativeMenuNode } from './host.ts';
import { nativeMenus, routeChoice } from './nativeMenu.ts';

const ran: string[] = [];
const noop = () => {};

/** A context in which every command the menus name exists, with `changes` made to some. */
function context(changes: Record<string, Partial<Command>> = {}, extra: Partial<MenuContext> = {}): MenuContext {
  const commands = new Map<string, Command>();
  const ctx: MenuContext = { commands, recents: [], profiles: [], activeProfileId: '', stamps: [], measureTools: ['length'], inDesktop: true, on: { placeStamp: noop, openRecent: noop, switchProfile: noop }, ...extra };
  const add = (e: MenuEntry): void => {
    if (e.type === 'submenu') e.items.forEach(add);
    if (e.type === 'command') commands.set(e.id, { id: e.id, label: e.id, category: 'File', run: () => void ran.push(e.id), enabled: true, ...changes[e.id] });
  };
  // The stamps need the Stamp tool, which the menus do not list itself.
  add({ type: 'command', id: 'tool.stamp' });
  for (const { id } of menus()) menuEntries(id, ctx).forEach(add);
  return ctx;
}

const flat = (nodes: NativeMenuNode[]): NativeMenuNode[] => nodes.flatMap((n) => (n.type === 'submenu' ? [n, ...flat(n.items)] : [n]));
const itemOf = (ctx: MenuContext, key: string, blocked = false) => {
  const found = nativeMenus(ctx, {}, blocked).menus.flatMap((m) => flat(m.items)).find((n) => n.type === 'item' && n.key === key);
  return found as Extract<NativeMenuNode, { type: 'item' }> | undefined;
};

test('the menu bar has the window’s menus, in the same order', () => {
  assert.deepEqual(nativeMenus(context(), {}, false).menus.map((m) => m.label), ['File', 'Edit', 'View', 'Document', 'Bulk', 'Tools', 'Window', 'Help']);
});

test('an item carries its command’s name, state and shortcuts, and runs it', () => {
  const ctx = context({ 'view.grid': { label: 'Grid', checked: true } });
  assert.deepEqual(itemOf(ctx, 'view.grid'), { type: 'item', key: 'view.grid', label: 'Grid', enabled: true, checked: true, shortcuts: ['Shift+F9'], text: undefined });
  nativeMenus(ctx, {}, false).actions.get('view.grid')!();
  assert.deepEqual(ran.splice(0), ['view.grid']);
});

test('a shortcut the user changed is the one shown', () => {
  const { menus: shown } = nativeMenus(context(), { 'file.save': ['Ctrl+J'] }, false);
  const save = shown[0]!.items.find((n) => n.type === 'item' && n.key === 'file.save');
  assert.deepEqual(save?.type === 'item' && save.shortcuts, ['Ctrl+J']);
});

test('a disabled command, or any while a dialog is open, is greyed and cannot run', () => {
  const ctx = context({ 'file.save': { enabled: false } });
  assert.equal(itemOf(ctx, 'file.save')!.enabled, false);
  assert.equal(nativeMenus(ctx, {}, false).actions.has('file.save'), false);
  assert.equal(itemOf(ctx, 'file.open', true)!.enabled, false);
  assert.equal(nativeMenus(ctx, {}, true).actions.size, 0);
});

test('a command removed by policy is left out, with no doubled separators', () => {
  const ctx = context({ 'batch.sign': { managed: true } });
  assert.equal(itemOf(ctx, 'batch.sign'), undefined);
  // Bulk has batch.sign alone between two separators.
  const bulk = nativeMenus(ctx, {}, false).menus.find((m) => m.id === 'batch')!.items;
  assert.equal(bulk.some((n, i) => n.type === 'separator' && bulk[i + 1]?.type === 'separator'), false);
});

test('Edit does not end in the separator that stood above the Author field', () => {
  const edit = nativeMenus(context(), {}, false).menus.find((m) => m.id === 'edit')!.items;
  assert.equal(edit.at(-1)?.type, 'item');
});

test('recent files, profiles and stamps run what the window’s menus run', () => {
  const opened: string[] = [];
  const ctx = context({}, {
    recents: [{ id: 'r1', name: 'plan.pdf' }],
    profiles: [{ id: 'p1', name: 'Default' }],
    activeProfileId: 'p1',
    stamps: [{ id: 's1', name: 'Approved' }],
    on: { openRecent: (id) => void opened.push(id), switchProfile: (id) => void opened.push(id), placeStamp: (id) => void opened.push(id) },
  });
  const { actions } = nativeMenus(ctx, {}, false);
  for (const key of ['recent:r1', 'profile:p1', 'stamp:s1']) actions.get(key)!();
  assert.deepEqual(opened, ['r1', 'p1', 's1']);
  assert.equal(itemOf(ctx, 'profile:p1')!.checked, true);
});

test('a submenu with everything removed by policy is left out', () => {
  const gone = { managed: true as const };
  const ctx = context({ 'capture.addPhotos': gone, 'capture.takePhoto': gone, 'capture.viewPhotos': gone });
  const tools = nativeMenus(ctx, {}, false).menus.find((m) => m.id === 'tools')!.items;
  assert.equal(tools.some((n) => n.type === 'submenu' && n.label === 'Capture'), false);
});

test('choosing an item acts on text or on the drawing, whichever is in use', () => {
  const on = { typing: false, runs: true, textSelected: false };
  assert.equal(routeChoice('edit.cut', { ...on, typing: true }), 'text');
  assert.equal(routeChoice('edit.cut', on), 'command');
  // Text selected in a dialog, where the markup command is off.
  assert.equal(routeChoice('edit.copy', { ...on, runs: false, textSelected: true }), 'text');
  assert.equal(routeChoice('edit.copy', { ...on, textSelected: true }), 'command');
  // Behind a dialog nothing runs, and the field keeps the focus.
  assert.equal(routeChoice('file.save', { typing: true, runs: false, textSelected: false }), 'none');
  assert.equal(routeChoice('file.save', { ...on, typing: true }), 'command');
});
