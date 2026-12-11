import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const danger = vi.hoisted(() => vi.fn());
vi.mock("@heroui/react", () => ({ toast: { danger } }));

import { useSaveFailedToast } from "@/features/common/saveFailedToast";

describe("useSaveFailedToast", () => {
  it("shows the one save-failed sentence, unchanged in English", () => {
    const { result } = renderHook(() => useSaveFailedToast());
    result.current();
    expect(danger).toHaveBeenCalledExactlyOnceWith("Could not save. Try again.");
  });
});
