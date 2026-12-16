import { describe, expect, test } from "bun:test";

import { readPanelOpen, writePanelOpen } from "../use-preview-panel";

const memoryStore = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe("preview panel setting", () => {
  test("is closed until the vendor opens it, then remembered per page", () => {
    const store = memoryStore();
    expect(readPanelOpen(store, "pages")).toBe(false);
    writePanelOpen(store, "pages", true);
    expect(readPanelOpen(store, "pages")).toBe(true);
    expect(readPanelOpen(store, "navigation")).toBe(false);
    writePanelOpen(store, "pages", false);
    expect(readPanelOpen(store, "pages")).toBe(false);
  });

  test("stays closed and does not throw when storage is unavailable", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readPanelOpen(broken, "pages")).toBe(false);
    expect(() => writePanelOpen(broken, "pages", true)).not.toThrow();
    expect(readPanelOpen(undefined, "pages")).toBe(false);
  });
});
