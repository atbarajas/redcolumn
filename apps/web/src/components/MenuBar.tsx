import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { msg } from '@nb/i18n';
import type { Command } from '../commands/appCommands';
import { shortcutLabel } from '../commands/shortcuts';
import { desktop, type UpdateState } from '../desktop/host';
import { useNativeMenu } from '../desktop/nativeMenu';
import { isStandalone } from '../offline/install';
import { MEASURE_TOOLS } from './ToolBar';
import { menuEntries, menus, type MenuContext, type MenuEntry, type MenuId } from './menuModel';
import { MenuSearch } from './MenuSearch';
import { createPortal } from 'react-dom';
import { MENUBAR_SLOT_ID, useSearchSlot } from './menubarSlot';
import { settings, useSettings } from '../settings/settings';
import type { PrefEntry } from './PreferencesDialog';

import type { BottomTab, LeftTab } from '../workspace/panels';
export type { BottomTab, LeftTab } from '../workspace/panels';
export { LEFT_TABS } from '../workspace/panels';

/** Each panel's name as shown. */
export const leftTitles = (): Record<LeftTab, string> => ({
  files: msg('File Access'),
  pages: msg('Thumbnails'),
  bookmarks: msg('Bookmarks'),
  toolchest: msg('Tool Library'),
  properties: msg('Properties'),
  modify: msg('Modify'),
  layers: msg('Layers'),
  measurements: msg('Measurements'),
  spaces: msg('Spaces'),
  signatures: msg('Signatures'),
  flags: msg('Flags'),
  stitching: msg('Stitching'),
  geospatial: msg('Geospatial'),
  ai: msg('Compare'),
  search: msg('Search'),
  forms: msg('Forms'),
  sets: msg('Sets'),
  sessions: msg('Sessions'),
  projects: msg('Projects'),
  markups: msg('Markups'),
  model3d: msg('Model Tree'),
  model3dViews: msg('Views'),
  model3dSets: msg('Sets & Appearance'),
  model3dIssues: msg('Issues'),
  model3dSheets: msg('Sheets'),
  model3dReview: msg('Takeoff & Compare'),
  model3dProps: msg('Properties'),
  model3dDisplay: msg('Display & Scene'),
});

export interface RecentFile {
  id: string;
  name: string;
}

export interface MenuBarProps {
  /** The Quick Access Toolbar, shown beside the menus (null: hidden). */
  quickAccess?: ReactNode;
  /** Every command by id (see commands/appCommands.ts): labels, shortcuts, state and actions. */
  commands: ReadonlyMap<string, Command>;
  author: string;
  onAuthorChange: (value: string) => void;
  recents: RecentFile[];
  profiles: { id: string; name: string }[];
  activeProfileId: string;
  /** Side panels the active profile hides. */
  hiddenPanels: readonly string[];
  panels: { showLeft: boolean; showBottom: boolean; leftTab: LeftTab; bottomTab: BottomTab };
  /** The stamp library, for Tools › Stamp. */
  stamps: { id: string; name: string }[];
  /** The desktop app's update state; the header shows a button while a newer version exists. */
  update?: UpdateState | null;
  on: {
    /** The update button: opens the release page, or restarts into the downloaded version. */
    update?: () => void;
    placeStamp: (id: string) => void;
    openRecent: (id: string) => void;
    /** Takes every file off the Open Recent list (they stay on the device). */
    clearRecents?: () => void;
    switchProfile: (id: string) => void;
    showLeft: (tab: LeftTab) => void;
    showBottom: (tab: BottomTab) => void;
    /** The Install App button: opens the dialog that downloads the desktop app. */
    install: () => void;
    /** A preference picked in the search box: opens Preferences on its tab. */
    openSetting: (setting: PrefEntry) => void;
  };
}

function Item({
  label,
  shortcut,
  disabled,
  checked,
  onClick,
}: {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  onClick?: () => void;
}) {
  return (
    <button role="menuitem" className={`menu-item${checked ? ' checked' : ''}`} disabled={disabled} onClick={onClick}>
      <span className="check">{checked ? '✓' : ''}</span>
      <span className="label">{label}</span>
      {shortcut && <span className="sc">{shortcut}</span>}
    </button>
  );
}

/** The Feedback dropdown's items: Help-menu commands, labelled for what the user is trying to do. */
const feedbackItems = (): [string, string][] => [
  ['help.support', msg('Report a Bug / Get Support')],
  ['help.suggest', msg('Suggest a Feature')],
  ['help.sponsor', msg('Sponsor redcolumn')],
];

function Sep() {
  return <div className="menu-sep" role="separator" />;
}

/** How long a flyout stays after the pointer leaves it, so a diagonal move to its items does not close it. */
const FLYOUT_CLOSE_DELAY = 400;
/** How long the pointer must rest on a submenu row before it replaces a sibling's open flyout. */
const SIBLING_OPEN_DELAY = 300;

/**
 * A submenu that pops out to the side, as in desktop menus. The flyout is fixed-positioned so the
 * scrolling menu it sits in does not clip it; it flips left or shifts up near the window's edges.
 */
function Submenu({ label, children }: { label: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = () => {
    const r = row.current?.getBoundingClientRect();
    if (r) setPos({ left: r.right - 2, top: r.top - 5 });
  };
  const openFly = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    // Another submenu in the same menu is open: the pointer may only be passing over this row on a
    // diagonal to that submenu's items, so wait to see if it stays before taking over.
    const sibling = !pos && row.current?.parentElement?.querySelector(':scope > .menu-sub > .menu-flyout');
    if (sibling) openTimer.current = setTimeout(show, SIBLING_OPEN_DELAY);
    else show();
  };
  const closeFly = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    closeTimer.current = setTimeout(() => {
      // A field in the flyout is being typed in (Edit › Author): it stays until focus leaves it.
      if (fly.current?.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;
      setPos(null);
    }, FLYOUT_CLOSE_DELAY);
  };
  useEffect(
    () => () => {
      clearTimeout(closeTimer.current);
      clearTimeout(openTimer.current);
    },
    [],
  );
  useLayoutEffect(() => {
    const el = fly.current;
    const r = row.current?.getBoundingClientRect();
    if (!el || !pos || !r) return;
    const f = el.getBoundingClientRect();
    const left = f.right > window.innerWidth - 4 ? Math.max(4, r.left - f.width + 2) : pos.left;
    const top = Math.max(4, Math.min(pos.top, window.innerHeight - f.height - 4));
    if (left !== pos.left || top !== pos.top) setPos({ left, top });
  }, [pos]);
  return (
    <div className="menu-sub" ref={row} onMouseEnter={openFly} onMouseLeave={closeFly} onFocus={openFly} onBlur={closeFly}>
      <div className={`menu-item has-sub${pos ? ' open' : ''}`} tabIndex={-1}>
        <span className="check" />
        <span className="label">{label}</span>
        <span className="sc">▸</span>
      </div>
      {pos && (
        <div ref={fly} className="menu-flyout" role="menu" style={pos}>
          {children}
        </div>
      )}
    </div>
  );
}

/** What the header's update button says and does for each update state; null while there is nothing to show. */
export function updateButton(update: UpdateState | null | undefined): { label: string; title: string; busy: boolean } | null {
  if (!update) return null;
  const latest = update.latest ?? '';
  if (update.status === 'available')
    return {
      label: latest ? msg('Update to {latest}', { latest }) : msg('Update available'),
      title: latest ? msg('redcolumn {latest} is available. Click to open the download page.', { latest }) : msg('A new version is available. Click to open the download page.'),
      busy: false,
    };
  if (update.status === 'downloading')
    return {
      label: msg('Downloading update {percent}%', { percent: update.percent ?? 0 }),
      title: latest ? msg('redcolumn {latest} is downloading in the background. It installs when you close redcolumn.', { latest }) : msg('A new version is downloading in the background. It installs when you close redcolumn.'),
      busy: true,
    };
  if (update.status === 'ready')
    return {
      label: msg('Restart to update'),
      title: latest ? msg('redcolumn {latest} is ready. Click to restart into it; it also installs when you close redcolumn.', { latest }) : msg('A new version is ready. Click to restart into it; it also installs when you close redcolumn.'),
      busy: false,
    };
  return null;
}

/**
 * The top bar: by default the redcolumn mark opens one menu holding File, Edit, View… as flyouts
 * and the toolbar (ribbon tabs or simplified row) shares the row. With Preferences › Interface ›
 * Display › Show Menu Bar on, the menus sit directly across the top bar and the toolbar sits below.
 */
export function MenuBar({ quickAccess, commands, author, onAuthorChange, recents, profiles, activeProfileId, hiddenPanels, panels, stamps, update, on }: MenuBarProps) {
  const [open, setOpen] = useState<'brand' | MenuId | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const brand = useRef<HTMLDivElement>(null);
  const menusRef = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const installed = isStandalone();
  const updateBtn = updateButton(update);
  const { autosave, showMenuBar } = useSettings();
  const commandList = useMemo(() => [...commands.values()], [commands]);
  const searchSlot = useSearchSlot();
  const search = <MenuSearch commands={commandList} onOpenSetting={on.openSetting} />;

  useEffect(() => {
    setOpen(null);
  }, [showMenuBar]);

  useEffect(() => {
    if (!open) return;
    const container = open === 'brand' ? brand.current : menusRef.current;
    const close = (e: MouseEvent) => {
      if (!container?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!feedbackOpen) return;
    const close = (e: MouseEvent) => {
      if (!feedback.current?.contains(e.target as Node)) setFeedbackOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFeedbackOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [feedbackOpen]);

  const run = (fn: () => void) => () => {
    setOpen(null);
    fn();
  };

  /** A menu item for a command; `label` overrides the command's own name. */
  const Cmd = ({ id, label }: { id: string; label?: string }) => {
    const c = commands.get(id);
    if (!c) return <Item label={label ?? id} disabled />;
    // Removed by the organisation's policy (desktop/policy.ts).
    if (c.managed) return null;
    return <Item label={label ?? c.label} shortcut={shortcutLabel(id)} checked={c.checked} disabled={!c.enabled} onClick={run(c.run)} />;
  };

  const context: MenuContext = { commands, recents, profiles, activeProfileId, stamps, measureTools: MEASURE_TOOLS.map((t) => t.tool), inDesktop: !!desktop(), on };
  useNativeMenu(context);

  const entries = (list: MenuEntry[]): ReactNode =>
    list.map((e, i) => {
      switch (e.type) {
        case 'separator':
          return <Sep key={i} />;
        case 'command':
          return <Cmd key={i} id={e.id} label={e.label} />;
        case 'action':
          return <Item key={e.key} label={e.label} checked={e.checked} disabled={e.disabled} onClick={e.run && run(e.run)} />;
        case 'submenu':
          return (
            <Submenu key={i} label={e.label}>
              {entries(e.items)}
            </Submenu>
          );
        case 'author':
          return (
            <label key={i} className="menu-field" title={msg('Name recorded on your markups')}>
              {msg('Author')}
              <input value={author} onChange={(ev) => onAuthorChange(ev.target.value)} onClick={(ev) => ev.stopPropagation()} />
            </label>
          );
      }
    });

  const menu = (id: MenuId): ReactNode => entries(menuEntries(id, context));

  const feedbackEl = (
    <div className={`menu feedback-menu${feedbackOpen ? ' open' : ''}`} ref={feedback}>
      <button
        type="button"
        className="menubar-icon-btn feedback-btn"
        aria-haspopup="true"
        aria-expanded={feedbackOpen}
        aria-label={msg('Feedback')}
        title={msg('Report a bug, suggest a feature or sponsor redcolumn')}
        onClick={() => setFeedbackOpen(!feedbackOpen)}
      >
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" d="M2.5 3h11v7.5H8L5 13.5v-3H2.5z" />
        </svg>
        <span className="feedback-label">{msg('Feedback')}</span>
        <span className="brand-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {feedbackOpen && (
        <div className="menu-drop feedback-drop" role="menu">
          {feedbackItems().map(([id, label]) => {
            const c = commands.get(id);
            return c && !c.managed ? <Item key={id} label={label} disabled={!c.enabled} onClick={() => { setFeedbackOpen(false); c.run(); }} /> : null;
          })}
        </div>
      )}
    </div>
  );

  const autosaveEl = (
    <button
      type="button"
      role="switch"
      className={`menubar-icon-btn autosave-btn${autosave ? ' on' : ''}`}
      aria-checked={autosave}
      aria-label={msg('Autosave')}
      title={autosave ? msg('Autosave is on: changes are saved to the file a few seconds after you make them. Click to turn off.') : msg('Autosave is off. Click to save changes to the file in the background.')}
      onClick={() => settings.set({ autosave: !autosave })}
    >
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
        <path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" d="M2.5 2.5h8l3 3v8h-11z M5 2.5v3.5h5V2.5 M5 13.5V9.5h6v4" />
      </svg>
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  );

  return (
    <div className={`menubar${showMenuBar ? ' classic' : ''}`} role="menubar">
      {showMenuBar ? (
        <>
          <span className="brand-mark brand-static" aria-hidden="true">
            <img className="brand-col" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" draggable={false} />
            <span className="brand-word">
              {/* i18n-ignore: product name, never translated */}
              <b>red</b>column
            </span>
          </span>
          <div className="menubar-menus" ref={menusRef}>
            {menus().map(({ id, label }) => (
              <div key={id} className={`menu${open === id ? ' open' : ''}`}>
                <button
                  type="button"
                  className="menu-title"
                  role="menuitem"
                  aria-haspopup="true"
                  aria-expanded={open === id}
                  onClick={() => setOpen(open === id ? null : id)}
                  onMouseEnter={() => {
                    if (open && open !== 'brand') setOpen(id);
                  }}
                >
                  {label}
                </button>
                {open === id && (
                  <div className="menu-drop" role="menu">
                    {menu(id)}
                  </div>
                )}
              </div>
            ))}
          </div>
          {quickAccess}
          <span className="grow" />
          {search}
          {feedbackEl}
          {autosaveEl}
          {updateBtn && (
            <button type="button" className={`update-app-btn${updateBtn.busy ? ' busy' : ''}`} title={updateBtn.title} disabled={updateBtn.busy} onClick={on.update}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path fill="none" stroke="currentColor" strokeWidth="1.8" d="M8 13V4m-3.5 3.5L8 4l3.5 3.5M3 2h10" />
              </svg>
              {updateBtn.label}
            </button>
          )}
        </>
      ) : (
        <>
          <div className={`menu brand-menu${open === 'brand' ? ' open' : ''}`} ref={brand}>
            <button
              type="button"
              className="brand-mark"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded={open === 'brand'}
              aria-label={msg('redcolumn menu')}
              title={updateBtn ? msg('redcolumn menu: {update}', { update: updateBtn.label }) : msg('redcolumn menu: File, Edit, View, search and more')}
              onClick={() => setOpen(open === 'brand' ? null : 'brand')}
            >
              <img className="brand-col" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" draggable={false} />
              <span className="brand-word">
                {/* i18n-ignore: product name, never translated */}
                <b>red</b>column
              </span>
              <span className="brand-caret" aria-hidden="true">
                ▾
              </span>
              {updateBtn && !updateBtn.busy && <span className="brand-badge" aria-hidden="true" />}
            </button>
            {open === 'brand' && (
              <div className="menu-drop brand-drop" role="menu">
                {menus().map(({ id, label }) => (
                  <Submenu key={id} label={label}>
                    {menu(id)}
                  </Submenu>
                ))}
                <Sep />
                <Item
                  label={msg('Autosave')}
                  checked={autosave}
                  onClick={() => settings.set({ autosave: !autosave })}
                />
                {updateBtn && <Item label={updateBtn.label} disabled={updateBtn.busy} onClick={on.update && run(on.update)} />}
                {!installed && <Item label={msg('Install App…')} onClick={run(on.install)} />}
              </div>
            )}
          </div>
          {quickAccess}
          <div id={MENUBAR_SLOT_ID} className="menubar-slot" />
          {searchSlot ? createPortal(search, searchSlot) : search}
          {feedbackEl}
          {autosaveEl}
        </>
      )}
    </div>
  );
}
