import { msg, msgc } from '@nb/i18n';
import type { Command } from '../commands/appCommands';
import type { Tool } from '../markup/MarkupTools';

/**
 * What is in each menu, as data. The menus in the window (MenuBar.tsx) and the macOS menu bar
 * (desktop/nativeMenu.ts) are both made from it, so they cannot differ.
 */
export type MenuEntry =
  | { type: 'separator' }
  /** A command by id; `label` overrides the command's own name. */
  | { type: 'command'; id: string; label?: string }
  /** Something that is not a command, such as a recent file. `key` is unique in all the menus. */
  | { type: 'action'; key: string; label: string; checked?: boolean; disabled?: boolean; run?: () => void }
  | { type: 'submenu'; label: string; items: MenuEntry[] }
  /** The Author field, which only the menus in the window can hold. */
  | { type: 'author' };

/** What the menus list besides commands. */
export interface MenuContext {
  commands: ReadonlyMap<string, Command>;
  recents: readonly { id: string; name: string }[];
  profiles: readonly { id: string; name: string }[];
  activeProfileId: string;
  stamps: readonly { id: string; name: string }[];
  /** The Measure tools, in toolbar order (ToolBar.tsx). */
  measureTools: readonly Tool[];
  inDesktop: boolean;
  on: {
    placeStamp: (id: string) => void;
    openRecent: (id: string) => void;
    clearRecents?: () => void;
    switchProfile: (id: string) => void;
  };
}

/**
 * Tools › Markup, in groups. Left out because the menus list them elsewhere: Stamp, File
 * Attachment, Hyperlink, Eraser, Redaction and Snapshot. Select and Lasso are not markups.
 */
const markupGroups = (): { label: string; tools: Tool[] }[] => [
  { label: msg('Lines & Shapes'), tools: ['line', 'arrow', 'dimension', 'polyline', 'arc', 'ellipticalArc', 'rect', 'ellipse', 'polygon', 'cloud', 'polygonCloud', 'cloudPlus'] },
  { label: msg('Freehand'), tools: ['pen', 'highlighter'] },
  { label: msg('Text Markup'), tools: ['textHighlight', 'underline', 'strikeout', 'squiggly', 'replaceText'] },
  { label: msg('Text & Notes'), tools: ['text', 'callout', 'typewriter', 'flagLabel', 'note'] },
  { label: msg('Other'), tools: ['image', 'legend', 'table', 'space'] },
];

export type MenuId = 'file' | 'edit' | 'view' | 'document' | 'batch' | 'tools' | 'window' | 'help';

export const menus = (): { id: MenuId; label: string }[] => [
  { id: 'file', label: msg('File') },
  { id: 'edit', label: msg('Edit') },
  { id: 'view', label: msg('View') },
  { id: 'document', label: msg('Document') },
  { id: 'batch', label: msg('Bulk') },
  { id: 'tools', label: msg('Tools') },
  { id: 'window', label: msg('Window') },
  { id: 'help', label: msg('Help') },
];

const SEP: MenuEntry = { type: 'separator' };
const cmd = (id: string, label?: string): MenuEntry => ({ type: 'command', id, label });
const sub = (label: string, items: MenuEntry[]): MenuEntry => ({ type: 'submenu', label, items });

/** The entries of one menu. */
export function menuEntries(id: MenuId, { commands, recents, profiles, activeProfileId, stamps, measureTools, inDesktop, on }: MenuContext): MenuEntry[] {
  const stampReady = !!commands.get('tool.stamp')?.enabled;
  const modelOpen = !!commands.get('window.model3d')?.enabled;
  switch (id) {
    case 'file':
      return [
        cmd('file.about'),
        cmd('file.preferences'),
        sub(msg('Profiles'), [
          ...profiles.map((p): MenuEntry => ({ type: 'action', key: `profile:${p.id}`, label: p.name, checked: p.id === activeProfileId, run: () => on.switchProfile(p.id) })),
          SEP,
          cmd('file.manageProfiles'),
        ]),
        cmd('file.shortcuts'),
        cmd('file.migrateRevu'),
        ...(inDesktop ? [cmd('server.join')] : []),
        SEP,
        cmd('file.newPdf'),
        cmd('file.newFromTemplate'),
        cmd('file.open'),
        sub(msg('Open Recent'), [
          ...(recents.length === 0
            ? [{ type: 'action', key: 'recent:none', label: msg('No recent files'), disabled: true } as const]
            : [
                ...recents.map((f): MenuEntry => ({ type: 'action', key: `recent:${f.id}`, label: f.name, run: () => on.openRecent(f.id) })),
                ...(on.clearRecents ? [SEP, { type: 'action', key: 'recent:clear', label: msg('Clear Recent Files'), run: () => on.clearRecents?.() } as const] : []),
              ]),
        ]),
        sub(msg('Create'), [
          cmd('file.newPdf', msg('Blank PDF…')),
          cmd('file.fromCamera'),
        ]),
        cmd('file.combine'),
        cmd('file.stapler'),
        SEP,
        cmd('file.close'),
        cmd('file.closeAll'),
        cmd('file.save'),
        cmd('file.saveAs'),
        cmd('file.saveAll'),
        cmd('file.revert'),
        SEP,
        cmd('file.publish'),
        cmd('file.share'),
        sub(msg('Export'), [
          cmd('file.save', msg('PDF with markups')),
          cmd('file.exportImages'),
          cmd('file.exportCsv', msg('Markups CSV')),
          cmd('file.exportXlsx', msg('Markups for Excel')),
          cmd('file.exportRegister', msg('Comment Register…')),
          cmd('file.registerTemplates'),
          cmd('file.exportXfdf'),
          cmd('file.exportFdf'),
          cmd('file.exportBax'),
          cmd('file.exportSummary'),
        ]),
        sub(msg('Import'), [
          cmd('file.importXfdf', msg('Markups from XFDF…')),
          cmd('file.importFdf', msg('Markups from FDF…')),
          cmd('file.importBax', msg('Markups from Bluebeam BAX…')),
          cmd('file.importPdfMarkups', msg('Markups from Another PDF…')),
          cmd('file.importXlsx', msg('Markups from Excel…')),
        ]),
        cmd('file.print'),
      ];
    case 'edit':
      return [
        cmd('edit.undo'),
        cmd('edit.redo'),
        cmd('edit.undoHistory'),
        SEP,
        cmd('edit.cut'),
        cmd('edit.copy'),
        cmd('edit.paste'),
        cmd('edit.pasteInPlace'),
        cmd('edit.offset'),
        cmd('edit.multiply'),
        sub(msg('Modify'), [
          cmd('edit.move'),
          cmd('edit.copyBase'),
          cmd('edit.offset'),
          cmd('edit.trim'),
          cmd('edit.extend'),
          cmd('edit.break'),
          cmd('edit.lengthen'),
          cmd('edit.fillet'),
          cmd('edit.chamfer'),
          cmd('edit.join'),
          cmd('edit.explode'),
          cmd('edit.reverse'),
          cmd('edit.toCloud'),
          SEP,
          cmd('edit.mirror'),
          cmd('edit.rotate'),
          cmd('edit.scale'),
          cmd('edit.alignPoints'),
          cmd('edit.stretch'),
          cmd('edit.scaleToLength'),
          cmd('edit.createViewport'),
          SEP,
          cmd('edit.cropImage'),
          cmd('edit.resetCrop'),
          cmd('edit.adjustImage'),
          cmd('edit.pictureColours'),
          SEP,
          cmd('edit.arrayPolar'),
          cmd('edit.arrayPath'),
          cmd('edit.divide'),
        ]),
        cmd('edit.hide'),
        cmd('edit.showHidden'),
        cmd('edit.delete'),
        SEP,
        cmd('tool.pan'),
        cmd('tool.select', msg('Select')),
        cmd('edit.selectAll'),
        cmd('edit.selectSimilar'),
        cmd('tool.lasso'),
        cmd('tool.snapshot'),
        cmd('edit.formatPainter'),
        cmd('edit.scaleToLength'),
        cmd('edit.createViewport'),
        cmd('edit.group'),
        cmd('edit.ungroup'),
        cmd('edit.lock'),
        cmd('edit.find'),
        sub(msg('PDF Content'), [
          cmd('edit.selectText'),
          cmd('edit.eraseContent'),
          cmd('tools.bulkRedact'),
          cmd('edit.cutContent'),
          cmd('edit.editText'),
        ]),
        cmd('edit.checkSpelling'),
        SEP,
        { type: 'author' },
      ];
    case 'view':
      return [
        cmd('view.fitPage'),
        cmd('view.fitWidth'),
        cmd('view.actualSize'),
        cmd('view.zoomIn'),
        cmd('view.zoomOut'),
        SEP,
        cmd('view.singlePage'),
        cmd('view.continuous'),
        cmd('view.sideBySide'),
        cmd('view.continuousSideBySide'),
        cmd('view.coverPage'),
        sub(msg('Rotate View'), [
          cmd('view.rotateClockwise', msg('Clockwise')),
          cmd('view.rotateCounterclockwise', msg('Counterclockwise')),
        ]),
        SEP,
        cmd('view.split'),
        cmd('view.splitHorizontal'),
        cmd('view.splitSame'),
        cmd('view.newWindow'),
        cmd('view.switchPanes', msgc('verb: swap the two panes', 'Switch')),
        cmd('view.balance', msgc('verb: make the two panes equal', 'Balance')),
        cmd('view.unsplit'),
        cmd('view.stitched'),
        cmd('view.syncDocument'),
        cmd('view.syncPage'),
        SEP,
        cmd('view.rulers'),
        cmd('view.crosshair'),
        cmd('view.grid'),
        cmd('view.snapGrid'),
        cmd('view.snapContent'),
        cmd('view.snapMarkup'),
        cmd('view.polarTracking'),
        cmd('view.objectSnapTracking'),
        cmd('view.showLinks'),
        cmd('document.teachMark'),
        SEP,
        cmd('view.darkPages'),
        cmd('view.dimmer'),
        cmd('view.replyIndicators'),
        cmd('view.thinLines'),
        cmd('view.keepView'),
        cmd('view.magnifier'),
        cmd('view.fullScreen'),
        sub(msg('Navigation Tools'), [
          cmd('tool.pan'),
          cmd('tool.zoomBox'),
          cmd('tool.dynamicZoom'),
        ]),
        SEP,
        cmd('view.back', msg('Back')),
        cmd('view.forward', msg('Forward')),
      ];
    case 'document':
      return [
        cmd('document.properties'),
        cmd('document.addBookmark'),
        cmd('document.pageSetup'),
        cmd('document.rotatePages', msg('Rotate Pages…')),
        cmd('document.rotateCounterclockwise', msg('Rotate Counterclockwise')),
        sub(msg('Insert'), [
          cmd('document.insertPages', msg('Pages from PDF…')),
          cmd('document.bulkInsertPages', msg('Bulk Insert PDFs…')),
          cmd('document.insertBlank', msg('Blank Pages…')),
        ]),
        cmd('document.extractPages'),
        cmd('document.splitDocument'),
        cmd('document.replacePages'),
        cmd('document.deletePages'),
        cmd('document.cropPages'),
        cmd('document.numberPages'),
        sub(msg('Page Labels'), [
          cmd('document.labelRegions', msg('From Page Region…')),
          cmd('document.thumbnails', msg('Edit in Thumbnails…')),
        ]),
        cmd('document.scaleRegions', msg('Bulk Apply Page Scale…')),
        cmd('document.scaleReview'),
        cmd('document.drawingStandards'),
        cmd('document.headerFooter'),
        cmd('tools.bulkRedact'),
        cmd('document.security'),
        SEP,
        cmd('document.compare'),
        cmd('document.semanticCompare'),
        cmd('document.overlay'),
        cmd('document.slipSheet'),
        cmd('document.revisions'),
        cmd('document.closeOut'),
        cmd('document.stitching'),
        cmd('document.geospatial'),
        cmd('document.stitchToPage'),
        cmd('document.applyStitching'),
        cmd('document.convertDrawingAgain'),
        cmd('document.ocr'),
        cmd('document.colour'),
        SEP,
        cmd('document.reduceSize'),
        cmd('document.repair'),
        cmd('document.pdfa'),
        cmd('document.flatten'),
        cmd('document.unflatten'),
      ];
    case 'batch':
      return [
        cmd('file.combine', msg('Combine PDFs…')),
        cmd('document.slipSheet'),
        cmd('batch.link'),
        cmd('document.compare'),
        cmd('document.overlay'),
        SEP,
        cmd('batch.flatten'),
        cmd('batch.unflatten'),
        cmd('batch.ocr'),
        cmd('batch.reduce'),
        cmd('batch.repair'),
        cmd('batch.colour'),
        cmd('batch.headerFooter'),
        cmd('batch.removeHeaderFooter'),
        cmd('tools.bulkRedact'),
        cmd('batch.stamp'),
        SEP,
        cmd('batch.crop'),
        cmd('batch.pageSetup'),
        cmd('batch.split'),
        cmd('batch.pageLabels'),
        SEP,
        cmd('batch.sign'),
        SEP,
        cmd('batch.summary'),
        cmd('batch.print'),
        cmd('batch.download'),
        SEP,
        cmd('batch.script'),
        cmd('batch.sequences'),
      ];
    case 'tools':
      return [
        sub(msg('Markup'), markupGroups().map((group) => sub(group.label, group.tools.map((tool) => cmd(`tool.${tool}`))))),
        sub(msg('Stamp'), [
          ...stamps.map((s): MenuEntry => ({ type: 'action', key: `stamp:${s.id}`, label: s.name, disabled: !stampReady, run: () => on.placeStamp(s.id) })),
          SEP,
          cmd('tools.stamps'),
          cmd('tools.exportStamps'),
        ]),
        sub(msg('Measure'), measureTools.map((tool) => cmd(`tool.${tool}`))),
        sub(msg('Takeoff'), [
          cmd('tools.assemblies'),
          cmd('tools.quantities'),
          cmd('tools.takeoffReview'),
          cmd('takeoff.items'),
          cmd('takeoff.productLists'),
          cmd('takeoff.templates'),
          cmd('takeoff.saveTemplate'),
          cmd('tools.library'),
          cmd('tool.cutout'),
          cmd('takeoff.manual'),
          cmd('takeoff.reports'),
          cmd('takeoff.syncExcel'),
          cmd('takeoff.definePortal'),
          cmd('takeoff.portals'),
          cmd('takeoff.breakPortalLink'),
          cmd('takeoff.hip'),
          cmd('takeoff.valley'),
        ]),
        cmd('tools.lineStyles'),
        cmd('tools.sketchToScale'),
        cmd('tools.scripts'),
        sub(msg('Capture'), [
          cmd('capture.addPhotos'),
          cmd('capture.takePhoto'),
          cmd('capture.viewPhotos'),
        ]),
        sub(msg('Sign & Certify'), [
          cmd('tools.sign'),
          cmd('tools.digitalIds'),
        ]),
        sub(msg('Markups List'), [
          cmd('tools.columns', msg('Columns & Statuses…')),
          cmd('file.exportSummary', msg('Summary…')),
        ]),
        sub(msg('Form'), [
          cmd('tools.formField', msg('Draw Field')),
          cmd('tools.autoFields'),
          cmd('tools.forms', msg('Forms Panel')),
        ]),
        sub(msg('Redaction'), [
          cmd('tool.redaction', msg('Mark for Redaction')),
          cmd('tools.applyRedactions'),
          cmd('tools.bulkRedact'),
        ]),
        cmd('tool.hyperlink'),
        cmd('tool.attachment'),
        cmd('tools.sound'),
        cmd('tools.video'),
        sub(msg('Eraser'), [
          cmd('tool.eraser', msg('Eraser')),
          cmd('tools.eraserSmall', msg('Small')),
          cmd('tools.eraserMedium', msg('Medium')),
          cmd('tools.eraserLarge', msg('Large')),
          cmd('tools.eraserWhole'),
        ]),
        sub(msg('Toolbars'), [
          cmd('window.toolbar'),
          SEP,
          cmd('window.ribbon'),
          cmd('window.ribbonTabs'),
          cmd('window.simplifiedToolbar'),
        ]),
        cmd('view.reuse', msg('Reuse')),
      ];
    case 'window':
      return [
        cmd('window.toolbar'),
        sub(msg('Toolbar Display'), [
          cmd('window.ribbon', msg('Ribbon: Tabs and Commands')),
          cmd('window.ribbonTabs', msg('Ribbon: Tabs Only')),
          cmd('window.simplifiedToolbar'),
          SEP,
          cmd('window.collapseRibbon'),
        ]),
        cmd('window.leftPanel'),
        cmd('window.rightPanel'),
        cmd('window.bottomPanel'),
        cmd('window.panels'),
        cmd('window.resetLayout'),
        cmd('window.customizeToolbars'),
        cmd('window.quickAccess'),
        SEP,
        sub(msg('Panels'), [
          cmd('window.files'),
          ...(modelOpen
            ? [
                SEP,
                cmd('window.model3d'),
                cmd('window.model3dViews'),
                cmd('window.model3dSets'),
                cmd('window.model3dIssues'),
                cmd('window.model3dSheets'),
                cmd('window.model3dReview'),
                SEP,
                cmd('window.model3dProps'),
                cmd('window.model3dDisplay'),
              ]
            : [
                cmd('window.pages'),
                cmd('window.bookmarks'),
                cmd('window.toolchest'),
                cmd('window.properties'),
                cmd('window.modify'),
                cmd('window.layers'),
                cmd('window.measurements'),
                cmd('window.spaces'),
                cmd('window.signatures'),
                cmd('window.search'),
                cmd('window.forms'),
                cmd('window.sets'),
                cmd('window.sessions'),
                cmd('window.markups'),
                cmd('window.links'),
              ]),
        ]),
      ];
    case 'help':
      return [
        cmd('help.commands'),
        cmd('help.docs'),
        cmd('help.community'),
        cmd('help.updates'),
        ...(inDesktop ? [] : [cmd('help.install')]),
        cmd('help.support'),
        cmd('help.suggest'),
        cmd('help.sponsor'),
        cmd('help.logs'),
        SEP,
        cmd('help.home'),
        cmd('help.downloads'),
        cmd('help.whatsNew'),
        cmd('file.shortcuts', msg('Keyboard Shortcuts Guide')),
      ];
  }
}
