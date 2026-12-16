import { useCallback, useState } from "react";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

export const panelStorageKey = (page: string) => `mercur.storefront-preview.${page}`;

/** Whether the panel was left open on this page. Closed when unknown or storage is unavailable. */
export function readPanelOpen(store: KeyValueStore | undefined, page: string): boolean {
  try {
    return store?.getItem(panelStorageKey(page)) === "1";
  } catch {
    return false;
  }
}

export function writePanelOpen(store: KeyValueStore | undefined, page: string, open: boolean): void {
  try {
    store?.setItem(panelStorageKey(page), open ? "1" : "0");
  } catch {
    // Private mode or storage full: the panel still works for this visit.
  }
}

const browserStore = (): KeyValueStore | undefined => (typeof window === "undefined" ? undefined : window.localStorage);

/**
 * Whether a settings page shows its preview panel. Closed by default, and the
 * choice is remembered in this browser.
 */
export const usePreviewPanel = (page: string) => {
  const [open, setOpen] = useState(() => readPanelOpen(browserStore(), page));
  const set = useCallback(
    (value: boolean) => {
      setOpen(value);
      writePanelOpen(browserStore(), page, value);
    },
    [page]
  );
  return [open, set] as const;
};
