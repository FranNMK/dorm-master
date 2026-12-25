import {
  blockNavigationIfUnsaved,
  hasUnsavedDrafts,
  NAVIGATION_BLOCKED_MESSAGE,
  acquireUnloadWarning,
  saveDraft,
  loadDraft,
  hasDraft,
  clearDraft,
  beforeUnloadHandler,
  confirmDiscardIfDirty,
  isAnyRowDirty,
  isRowDirty,
  registerBeforeUnloadWarning,
  DISCARD_CHANGES_MESSAGE,
} from "../unsaved-changes";

describe("unsaved-changes helpers", () => {
  it("beforeUnloadHandler prevents default and sets returnValue", () => {
    const e = { preventDefault: jest.fn(), returnValue: undefined } as unknown as BeforeUnloadEvent;
    beforeUnloadHandler(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.returnValue).toBe("");
  });

  it("registerBeforeUnloadWarning adds and removes the listener", () => {
    const target = { addEventListener: jest.fn(), removeEventListener: jest.fn() };
    const cleanup = registerBeforeUnloadWarning(target);
    expect(target.addEventListener).toHaveBeenCalledWith("beforeunload", beforeUnloadHandler);
    cleanup();
    expect(target.removeEventListener).toHaveBeenCalledWith("beforeunload", beforeUnloadHandler);
  });

  describe("confirmDiscardIfDirty", () => {
    it("returns true without prompting when not dirty", () => {
      const confirmFn = jest.fn();
      expect(confirmDiscardIfDirty(false, undefined, confirmFn)).toBe(true);
      expect(confirmFn).not.toHaveBeenCalled();
    });

    it("returns the confirm result when dirty", () => {
      const confirmFn = jest.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
      expect(confirmDiscardIfDirty(true, undefined, confirmFn)).toBe(false);
      expect(confirmDiscardIfDirty(true, "custom", confirmFn)).toBe(true);
      expect(confirmFn).toHaveBeenNthCalledWith(1, DISCARD_CHANGES_MESSAGE);
      expect(confirmFn).toHaveBeenNthCalledWith(2, "custom");
    });
  });

  describe("isRowDirty / isAnyRowDirty", () => {
    it("treats empty and whitespace-only rows as clean", () => {
      expect(isRowDirty({ a: "", b: "  ", c: null, d: undefined })).toBe(false);
    });

    it("detects user-entered values", () => {
      expect(isRowDirty({ a: "", b: "x" })).toBe(true);
      expect(isRowDirty({ n: 0 })).toBe(true);
    });

    it("ignores values equal to the baseline", () => {
      expect(isRowDirty({ prefix: "KIG", name: "" }, { prefix: "KIG" })).toBe(false);
      expect(isRowDirty({ prefix: "ABC", name: "" }, { prefix: "KIG" })).toBe(true);
    });

    it("isAnyRowDirty is true when any row is dirty", () => {
      expect(isAnyRowDirty([{ a: "" }, { a: "" }])).toBe(false);
      expect(isAnyRowDirty([{ a: "" }, { a: "x" }])).toBe(true);
      expect(isAnyRowDirty([])).toBe(false);
    });
  });

  describe("drafts and shared warning (tab switching)", () => {
    const win = { addEventListener: jest.fn(), removeEventListener: jest.fn() };

    beforeEach(() => {
      win.addEventListener.mockClear();
      win.removeEventListener.mockClear();
      (globalThis as unknown as { window: unknown }).window = win;
    });
    afterEach(() => {
      clearDraft("k1");
      clearDraft("k2");
      delete (globalThis as unknown as { window?: unknown }).window;
    });

    it("keeps a dirty draft so it can be restored after switching tabs", () => {
      saveDraft("k1", [{ a: "x" }], true);
      expect(hasDraft("k1")).toBe(true);
      expect(loadDraft("k1")).toEqual([{ a: "x" }]);
    });

    it("drops the draft when it is no longer dirty", () => {
      saveDraft("k1", [{ a: "x" }], true);
      saveDraft("k1", [{ a: "" }], false);
      expect(hasDraft("k1")).toBe(false);
      expect(loadDraft("k1")).toBeUndefined();
    });

    it("a stored draft keeps the refresh warning on until cleared", () => {
      saveDraft("k1", [1], true);
      saveDraft("k1", [2], true);
      expect(win.addEventListener).toHaveBeenCalledTimes(1);
      clearDraft("k1");
      expect(win.removeEventListener).toHaveBeenCalledTimes(1);
    });

    it("refuses in-app navigation while a draft exists and allows it after", () => {
      const notify = jest.fn();
      expect(hasUnsavedDrafts()).toBe(false);
      expect(blockNavigationIfUnsaved(notify)).toBe(false);
      expect(notify).not.toHaveBeenCalled();

      saveDraft("k1", [{ a: "x" }], true);
      expect(hasUnsavedDrafts()).toBe(true);
      expect(blockNavigationIfUnsaved(notify)).toBe(true);
      expect(notify).toHaveBeenCalledWith(NAVIGATION_BLOCKED_MESSAGE);

      clearDraft("k1");
      expect(blockNavigationIfUnsaved(notify)).toBe(false);
    });

    it("ref-counts the warning across several owners", () => {
      const a = acquireUnloadWarning();
      const b = acquireUnloadWarning();
      expect(win.addEventListener).toHaveBeenCalledTimes(1);
      a();
      a(); // idempotent
      expect(win.removeEventListener).not.toHaveBeenCalled();
      b();
      expect(win.removeEventListener).toHaveBeenCalledTimes(1);
    });
  });
});
