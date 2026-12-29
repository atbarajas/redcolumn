/** The windows now open for popped-out panels and documents (components/PopOutWindow.tsx). */
export const popOutWindows = new Set<Window>();

/** Which of the app's windows has the keyboard focus: a pop-out, or else the app's own. */
export function focusedWindow<W extends { document: { hasFocus(): boolean } }>(app: W, popOuts: Iterable<W>): W {
  for (const win of popOuts) if (win.document.hasFocus()) return win;
  return app;
}
