import type { KeyboardEvent as ElectronKeyboardEvent, MenuItemConstructorOptions } from 'electron';

/**
 * The macOS menu bar (#557). The page describes its menus as data and this module draws them; when
 * an item is chosen the page is told its key and runs the command. Nothing here knows what any
 * command does, so the page gains no new power: it can only be told of a key it sent itself.
 *
 * The page stays the only judge of keyboard shortcuts. On macOS a key goes to the page first and
 * reaches the menu only if the page left it alone, so a shortcut chosen by its key is one the page
 * already declined, and is not run. The exceptions are the Edit commands of text fields (Copy,
 * Paste…), which macOS does only through the menu.
 */

const TEXT_ACTIONS = {
  undo: { accelerator: 'Cmd+Z', selector: 'undo:' },
  redo: { accelerator: 'Shift+Cmd+Z', selector: 'redo:' },
  cut: { accelerator: 'Cmd+X', selector: 'cut:' },
  copy: { accelerator: 'Cmd+C', selector: 'copy:' },
  paste: { accelerator: 'Cmd+V', selector: 'paste:' },
  selectAll: { accelerator: 'Cmd+A', selector: 'selectAll:' },
} as const;
export type TextAction = keyof typeof TEXT_ACTIONS;

export function isTextAction(value: unknown): value is TextAction {
  return typeof value === 'string' && Object.hasOwn(TEXT_ACTIONS, value);
}

/**
 * The Edit command a page's item stands for, from its key alone (`edit.copy`). The page has no say in
 * it, so it cannot hide a paste behind an item of another name.
 */
function textActionOf(key: string): TextAction | undefined {
  const action = key.startsWith('edit.') ? key.slice('edit.'.length) : '';
  return isTextAction(action) ? action : undefined;
}

export type MenuNode =
  | { type: 'separator' }
  | { type: 'item'; key: string; label: string; enabled: boolean; checked?: boolean; shortcuts: string[]; text?: TextAction }
  | { type: 'submenu'; label: string; items: MenuNode[] };

export interface PageMenu {
  id: string;
  label: string;
  items: MenuNode[];
}

const MAX_NODES = 3000;
const MAX_DEPTH = 5;
const MAX_TEXT = 500;
const MAX_SHORTCUT = 50;

/** The page's menus, checked and copied; null when anything in them is not as it should be. */
export function checkMenus(value: unknown): PageMenu[] | null {
  let nodes = 0;
  const text = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_TEXT;
  const items = (list: unknown, depth: number): MenuNode[] | null => {
    if (!Array.isArray(list) || depth > MAX_DEPTH) return null;
    const out: MenuNode[] = [];
    for (const raw of list as unknown[]) {
      if (++nodes > MAX_NODES || !raw || typeof raw !== 'object') return null;
      const n = raw as Record<string, unknown>;
      if (n.type === 'separator') out.push({ type: 'separator' });
      else if (n.type === 'submenu' && text(n.label)) {
        const children = items(n.items, depth + 1);
        if (!children) return null;
        out.push({ type: 'submenu', label: n.label, items: children });
      } else if (n.type === 'item' && text(n.key) && text(n.label) && typeof n.enabled === 'boolean') {
        if (n.checked !== undefined && typeof n.checked !== 'boolean') return null;
        const shortcuts = n.shortcuts ?? [];
        if (!Array.isArray(shortcuts) || shortcuts.length > 20 || !shortcuts.every((s) => text(s) && s.length <= MAX_SHORTCUT)) return null;
        out.push({ type: 'item', key: n.key, label: n.label, enabled: n.enabled, checked: n.checked, shortcuts: [...shortcuts], text: textActionOf(n.key) });
      } else return null;
    }
    return out;
  };
  if (!Array.isArray(value) || value.length > 20) return null;
  const menus: PageMenu[] = [];
  for (const raw of value as unknown[]) {
    const m = raw as Record<string, unknown> | null;
    if (!m || typeof m !== 'object' || !text(m.id) || !text(m.label)) return null;
    const children = items(m.items, 1);
    if (!children) return null;
    menus.push({ id: m.id, label: m.label, items: children });
  }
  return menus;
}

/** Keys the app menu and the text commands own, which no other item may show. */
const RESERVED = new Set<string>(['Cmd+H', 'Alt+Cmd+H', 'Cmd+Q', ...Object.values(TEXT_ACTIONS).map((a) => a.accelerator)]);
const KEY_NAMES: Record<string, string> = { Minus: '-' };

/**
 * The first of a command's shortcuts (`Ctrl+Shift+S`, see apps/web/src/commands/keys.ts) that a Mac
 * menu can show. Only ones with Ctrl, which is Cmd on a Mac: a menu shortcut on a bare letter or an
 * Option key would answer to typing, and macOS gives function keys to the menu before the page.
 */
export function acceleratorFor(shortcuts: readonly string[]): string | undefined {
  for (const combo of shortcuts) {
    const m = /^Ctrl\+(Alt\+)?(Shift\+)?([A-Z0-9]|Plus|Minus|\[|\])$/.exec(combo);
    if (!m) continue;
    const accelerator = `${m[1] ?? ''}${m[2] ?? ''}Cmd+${KEY_NAMES[m[3]!] ?? m[3]!}`;
    if (!RESERVED.has(accelerator)) return accelerator;
  }
  return undefined;
}

/** What AppMenu keeps of an Electron menu item, to update it in place. */
interface LiveItem {
  id?: string;
  enabled: boolean;
  checked: boolean;
  submenu?: { items: LiveItem[] } | null;
}

export interface AppMenuHost {
  /** Builds the menu and puts it in the menu bar. */
  install: (template: MenuItemConstructorOptions[], onOpen: () => void, onClose: () => void) => { items: LiveItem[] };
  /** Puts back the menu shown when no window has sent one. */
  reset: () => void;
  /** Tells the app window in front that an item was chosen; false when another window is in front. `text` is set for an Edit command. */
  send: (key: string, text?: TextAction) => boolean;
  /** The app's window is minimized, so no page can have seen a shortcut. */
  minimized: () => boolean;
  /** Does a standard Edit action wherever the keyboard focus is (a text field, or a system dialog). */
  toFirstResponder: (selector: string) => void;
}

/** `&` marks a menu mnemonic, which macOS drops: doubled, it is shown. */
const menuLabel = (label: string) => label.replace(/&/g, '&&');

export class AppMenu {
  private readonly host: AppMenuHost;
  private layout: string | null = null;
  private live: LiveItem[] = [];
  private states: { enabled: boolean; checked: boolean }[] = [];
  /** A menu is open: replacing the menu bar now would close it under the pointer. */
  private open = false;
  /** What to show once the open menu has closed. */
  private waiting: { menus: PageMenu[] | undefined } | null = null;

  constructor(host: AppMenuHost) {
    this.host = host;
  }

  /**
   * Shows a window's menus. What is enabled and ticked changes with every selection, so those are
   * updated in place, and the menu is only built again when its items change.
   */
  show(menus: PageMenu[] | undefined) {
    this.waiting = null;
    if (!menus?.length) {
      if (this.open) {
        this.waiting = { menus };
        return;
      }
      if (this.layout !== null) this.host.reset();
      this.layout = null;
      this.live = [];
      this.states = [];
      return;
    }
    // Ticks and greying do not change the layout, but an item gaining or losing its tick box does.
    const layout = JSON.stringify(menus, (name, v: unknown) => (name === 'enabled' ? undefined : name === 'checked' && v !== undefined ? true : v));
    if (this.open && layout !== this.layout) {
      this.waiting = { menus };
      return;
    }
    const states: { enabled: boolean; checked: boolean }[] = [];
    const template = (nodes: MenuNode[]): MenuItemConstructorOptions[] =>
      nodes.map((n): MenuItemConstructorOptions => {
        if (n.type === 'separator') return { type: 'separator' };
        if (n.type === 'submenu') return { label: menuLabel(n.label), submenu: template(n.items) };
        // Paste is macOS's own everywhere: only its paste event brings the page the system clipboard.
        if (n.text === 'paste') return { role: 'paste', label: menuLabel(n.label) };
        const text = n.text && TEXT_ACTIONS[n.text];
        // A text command stays on: a disabled item's shortcut would do nothing in a text field.
        const state = { enabled: text ? true : n.enabled, checked: n.checked === true };
        const id = `page-${states.push(state) - 1}`;
        return {
          id,
          label: menuLabel(n.label),
          ...state,
          type: n.checked === undefined ? 'normal' : 'checkbox',
          accelerator: text ? text.accelerator : acceleratorFor(n.shortcuts),
          click: (_item, _window, event: ElectronKeyboardEvent) => {
            // A tick item ticks itself when chosen; what the page says is what counts.
            this.apply();
            // Electron calls Return in an open menu, and a choice in Help's search, an accelerator too.
            // Every shortcut shown has Cmd (acceleratorFor), and those have not.
            const shortcut = event.triggeredByAccelerator && event.metaKey;
            if (shortcut && (text || !this.host.minimized())) {
              if (text) this.host.toFirstResponder(text.selector);
            } else if (!this.host.send(n.key, n.text) && text) this.host.toFirstResponder(text.selector);
          },
        };
      });
    const built = menus.map((m): MenuItemConstructorOptions => ({
      label: menuLabel(m.label),
      // The Help role adds macOS's own search of every menu item.
      ...(m.id === 'help' ? { role: 'help' as const } : {}),
      submenu: template(m.items),
    }));
    this.states = states;
    if (layout !== this.layout) {
      this.live = [];
      const collect = (items: LiveItem[]) => {
        for (const item of items) {
          if (item.id?.startsWith('page-')) this.live[Number(item.id.slice(5))] = item;
          if (item.submenu) collect(item.submenu.items);
        }
      };
      const onOpen = () => void (this.open = true);
      const onClose = () => {
        this.open = false;
        // The chosen item's click comes after the close, and moving along the menu bar closes one
        // menu to open the next: wait for both.
        setTimeout(() => {
          if (!this.open && this.waiting) this.show(this.waiting.menus);
        });
      };
      collect(this.host.install([{ role: 'appMenu' }, ...built], onOpen, onClose).items);
      this.layout = layout;
    }
    this.apply();
  }

  private apply() {
    this.states.forEach((state, i) => {
      const item = this.live[i];
      if (!item) return;
      if (item.enabled !== state.enabled) item.enabled = state.enabled;
      if (item.checked !== state.checked) item.checked = state.checked;
    });
  }
}
