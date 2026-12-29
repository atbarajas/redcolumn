/** The windows now open for popped-out panels and documents (components/PopOutWindow.tsx). */
export const popOutWindows = new Set<Window>();

/** The pop-out of that name, or the app's own window when no name is given; undefined once it has closed. */
export function windowNamed<W extends { name: string }>(name: string | undefined, app: W, popOuts: Iterable<W>): W | undefined {
  if (name === undefined) return app;
  return [...popOuts].find((win) => win.name === name);
}
