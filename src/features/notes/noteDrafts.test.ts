import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmDropNoteDrafts, dropNoteDrafts, setNoteDraft } from "./noteDrafts";

const prompts = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("signing out with an open note", () => {
  afterEach(() => {
    dropNoteDrafts();
    vi.restoreAllMocks();
  });

  it("asks when there are unsaved changes, and keeps the draft when the user says no", () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    setNoteDraft("u1:movie:1", { opened: "", text: "half a thought" });
    expect(confirmDropNoteDrafts("Lose it?")).toBe(false);
    expect(ask).toHaveBeenCalledOnce();
    expect(prompts()).toBe(true);
  });

  it("drops the draft and the reload prompt when the user says yes", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setNoteDraft("u1:movie:1", { opened: "", text: "half a thought" });
    expect(confirmDropNoteDrafts("Lose it?")).toBe(true);
    expect(prompts()).toBe(false);
  });

  it("does not ask without unsaved changes", () => {
    const ask = vi.spyOn(window, "confirm");
    setNoteDraft("u1:movie:1", { opened: "same", text: "same" });
    expect(confirmDropNoteDrafts("Lose it?")).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});
