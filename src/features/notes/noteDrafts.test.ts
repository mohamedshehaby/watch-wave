import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { confirmDropNoteDrafts, dropNoteDrafts, rebaseNoteDraft, setNoteDraft, useNoteDraft } from "./noteDrafts";

const prompts = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("signing out with an open note", () => {
  afterEach(() => {
    dropNoteDrafts();
    vi.restoreAllMocks();
  });

  it("asks when there are unsaved changes, and keeps the draft when the user says no", () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    setNoteDraft("u1:movie:1", { opened: "", version: null, text: "half a thought" });
    expect(confirmDropNoteDrafts("Lose it?")).toBe(false);
    expect(ask).toHaveBeenCalledOnce();
    expect(prompts()).toBe(true);
  });

  it("drops the draft and the reload prompt when the user says yes", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setNoteDraft("u1:movie:1", { opened: "", version: null, text: "half a thought" });
    expect(confirmDropNoteDrafts("Lose it?")).toBe(true);
    expect(prompts()).toBe(false);
  });

  it("does not ask without unsaved changes", () => {
    const ask = vi.spyOn(window, "confirm");
    setNoteDraft("u1:movie:1", { opened: "same", version: "2026-12-20T10:00:00.000Z", text: "same" });
    expect(confirmDropNoteDrafts("Lose it?")).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("a save refused because the note changed elsewhere", () => {
  const V1 = "2026-12-20T10:00:00.000Z";
  const V2 = "2026-12-21T08:30:00.250Z";
  const draft = (key: string) => renderHook(() => useNoteDraft(key)).result.current;
  afterEach(() => dropNoteDrafts());

  it("keeps the text and takes the stored note as what the draft is judged and saved against", () => {
    setNoteDraft("u1:movie:1", { opened: "old", version: V1, text: "mine" });
    rebaseNoteDraft("u1:movie:1", { body: "theirs", updatedAt: V2 });
    expect(draft("u1:movie:1")).toEqual({ opened: "theirs", version: V2, text: "mine", conflict: true });
    expect(prompts()).toBe(true);
  });

  it("a note deleted elsewhere is no note and no version", () => {
    setNoteDraft("u1:movie:1", { opened: "old", version: V1, text: "mine" });
    rebaseNoteDraft("u1:movie:1", { body: null, updatedAt: null });
    expect(draft("u1:movie:1")).toEqual({ opened: "", version: null, text: "mine", conflict: true });
  });

  it("stops asking before a reload once the text is what is stored", () => {
    setNoteDraft("u1:movie:1", { opened: "old", version: V1, text: "theirs" });
    rebaseNoteDraft("u1:movie:1", { body: "theirs", updatedAt: V2 });
    expect(prompts()).toBe(false);
  });

  it("does not reopen an editor closed meanwhile (signing out drops the drafts)", () => {
    setNoteDraft("u1:movie:1", { opened: "old", version: V1, text: "mine" });
    dropNoteDrafts();
    rebaseNoteDraft("u1:movie:1", { body: "theirs", updatedAt: V2 });
    expect(draft("u1:movie:1")).toBeNull();
    expect(prompts()).toBe(false);
  });
});
