import { useEffect, useRef } from 'react';
import type { Command } from '../commands/appCommands';
import { keysFor, type KeyOverrides } from '../commands/keys';
import { menuEntries, menus, type MenuContext, type MenuEntry } from '../components/menuModel';
import { isTypingTarget } from '../viewer/hostWindow';
import { popOutWindows, windowNamed } from '../popOutWindows';
import { profiles } from '../workspace/profiles';
import { desktop, type NativeMenu, type NativeMenuNode, type NativeTextAction } from './host';

/** Edit commands that act on a text field while one has the focus, and on markups otherwise. appMenu.ts knows them by the same ids. */
const TEXT_COMMANDS: Readonly<Record<string, NativeTextAction>> = {
  'edit.undo': 'undo',
  'edit.redo': 'redo',
  'edit.cut': 'cut',
  'edit.copy': 'copy',
  'edit.paste': 'paste',
  'edit.selectAll': 'selectAll',
};

/** The app's menus for the macOS menu bar, and what each item runs, by the key sent with it. */
export function nativeMenus(context: MenuContext, overrides: KeyOverrides, blocked: boolean): { menus: NativeMenu[]; actions: Map<string, () => void> } {
  const actions = new Map<string, () => void>();
  const node = (e: MenuEntry): NativeMenuNode[] => {
    switch (e.type) {
      case 'separator':
        return [{ type: 'separator' }];
      case 'submenu': {
        const items = tidy(e.items.flatMap(node));
        return items.length ? [{ type: 'submenu', label: e.label, items }] : [];
      }
      case 'author':
        // A menu bar has no text fields. Preferences has the author's name too.
        return [];
      case 'action': {
        const enabled = !blocked && !e.disabled && !!e.run;
        if (enabled) actions.set(e.key, e.run!);
        return [{ type: 'item', key: e.key, label: e.label, enabled, checked: e.checked }];
      }
      case 'command': {
        const c: Command | undefined = context.commands.get(e.id);
        // Removed by the organisation's policy, as in the window's menus.
        if (!c || c.managed) return [];
        const enabled = !blocked && c.enabled;
        if (enabled) actions.set(e.id, c.run);
        return [{ type: 'item', key: e.id, label: e.label ?? c.label, enabled, checked: c.checked, shortcuts: keysFor(e.id, overrides) }];
      }
    }
  };
  return { menus: menus().map(({ id, label }) => ({ id, label, items: tidy(menuEntries(id, context).flatMap(node)) })), actions };
}

/** Without separators at either end or next to each other, which leaving items out can cause. */
function tidy(nodes: NativeMenuNode[]): NativeMenuNode[] {
  return nodes.filter((n, i) => n.type !== 'separator' || (i > 0 && nodes[i - 1]!.type !== 'separator' && nodes.slice(i + 1).some((m) => m.type !== 'separator')));
}

/** A dialog is open: the menus in the window are behind it, so the menu bar's items wait too. */
const dialogOpen = () => document.getElementsByClassName('modal-backdrop').length > 0;

/**
 * What choosing an item does: the text command where text has the focus or is selected, otherwise
 * the app's command if it can run. Paste is never here: the menu does it itself (appMenu.ts).
 */
export function routeChoice(key: string, { typing, runs, textSelected }: { typing: boolean; runs: boolean; textSelected: boolean }): 'text' | 'command' | 'none' {
  if (TEXT_COMMANDS[key] && typing) return 'text';
  // Text selected in a dialog or a message, with no markup to copy instead.
  if (key === 'edit.copy' && textSelected && !runs) return 'text';
  return runs ? 'command' : 'none';
}

/** Keeps the macOS menu bar the same as the app's menus. Does nothing on Windows, Linux and the web. */
export function useNativeMenu(context: MenuContext) {
  const latest = useRef(context);
  latest.current = context;
  const sent = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const schedule = useRef(() => {
    const host = desktop()?.menu;
    if (!host || timer.current) return;
    // The app renders many times a second while drawing: send a few times a second, and only changes.
    timer.current = setTimeout(() => {
      timer.current = undefined;
      const { menus } = nativeMenus(latest.current, profiles.active().state.shortcuts, dialogOpen());
      const text = JSON.stringify(menus);
      if (text === sent.current) return;
      sent.current = text;
      host.set(menus);
    }, 150);
  }).current;

  useEffect(schedule);

  // A dialog a panel opens by itself does not render the menus again.
  useEffect(() => {
    if (!desktop()?.menu) return;
    let was = dialogOpen();
    const observer = new MutationObserver(() => {
      if (dialogOpen() === was) return;
      was = !was;
      schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [schedule]);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    },
    [],
  );

  useEffect(() => {
    const host = desktop()?.menu;
    if (!host) return;
    return host.onChosen((key, popOut) => {
      const front = windowNamed(popOut, window, popOutWindows);
      if (!front) return;
      const focused = front.document.activeElement;
      const typing = isTypingTarget(focused);
      const run = nativeMenus(latest.current, {}, dialogOpen()).actions.get(key);
      const route = routeChoice(key, { typing, runs: !!run, textSelected: !!front.getSelection()?.toString() });
      if (route === 'text') return host.editText(TEXT_COMMANDS[key]!);
      if (route === 'none') return;
      // Clicking a menu in the window takes the focus from a text field, which keeps what was typed.
      // The menu bar does not, so do it here, and let the app take the text in before the command.
      if (typing) (focused as HTMLElement).blur();
      setTimeout(() => nativeMenus(latest.current, {}, dialogOpen()).actions.get(key)?.());
    });
  }, []);
}
