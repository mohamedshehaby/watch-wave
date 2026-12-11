import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ServiceOption } from "@/lib/whereToWatch";

const { mockSetPrefs, mockCatalogue, mockRefresh, mockSaveFailed, mockSuccess } = vi.hoisted(() => ({
  mockSetPrefs: vi.fn(),
  mockCatalogue: vi.fn(),
  mockRefresh: vi.fn(),
  mockSaveFailed: vi.fn(),
  mockSuccess: vi.fn(),
}));
vi.mock("@/lib/actions/watchPrefs", () => ({ setWatchPrefs: mockSetPrefs, getServiceCatalogue: mockCatalogue }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => mockSaveFailed }));
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  return { ...actual, toast: { ...actual.toast, success: mockSuccess } };
});
// The HeroUI Autocompletes need matchMedia/ResizeObserver (absent in jsdom): native controls stand in, with the
// same props. The real pickers are covered by scripts/visual/signed-in/where-to-watch.mjs.
vi.mock("@/features/profiles/WhereToWatchPickers", () => ({
  CountryPicker: (p: { regions: { code: string; name: string }[]; value: string | null; onChange: (c: string | null) => void; description?: ReactNode }) => (
    <>
      <label>
        Country
        <select value={p.value ?? ""} onChange={(e) => p.onChange(e.target.value || null)}>
          <option value="">None</option>
          {p.regions.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {p.description && <span>{p.description}</span>}
    </>
  ),
  ServicesPicker: (p: { catalogue: ServiceOption[]; value: number[]; onChange: (ids: number[]) => void; isDisabled: boolean; atLimit: boolean }) => (
    <fieldset aria-label="Services" disabled={p.isDisabled}>
      {p.catalogue.map((s) => (
        <label key={s.id}>
          <input
            type="checkbox"
            checked={p.value.includes(s.id)}
            disabled={p.atLimit && !p.value.includes(s.id)}
            onChange={(e) => p.onChange(e.target.checked ? [...p.value, s.id] : p.value.filter((id) => id !== s.id))}
          />
          {s.name}
        </label>
      ))}
      {p.atLimit && <span>Up to 50 services.</span>}
    </fieldset>
  ),
}));

import WhereToWatchForm from "./WhereToWatchForm";

const regions = [
  { code: "SE", name: "Sweden" },
  { code: "GB", name: "United Kingdom" },
  { code: "US", name: "United States" },
];
const gb: ServiceOption[] = [
  { id: 8, name: "Netflix", logoPath: "/n.png" },
  { id: 9, name: "Amazon Prime Video", logoPath: null },
  { id: 38, name: "BBC iPlayer", logoPath: "/b.png" },
];
const se: ServiceOption[] = [
  { id: 8, name: "Netflix", logoPath: "/n.png" },
  { id: 76, name: "Viaplay", logoPath: "/v.png" },
];

type Props = Partial<React.ComponentProps<typeof WhereToWatchForm>>;
function setup(props: Props = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <WhereToWatchForm
        regions={regions}
        initialRegion="GB"
        suggested={false}
        savedIds={[]}
        initialCatalogue={gb}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { invalidate, user: userEvent.setup() };
}
const saveButton = () => screen.getByRole("button", { name: "Save country and services" });
const SUGGESTION = "Suggested from your location. Nothing is saved until you press Save.";

beforeEach(() => vi.clearAllMocks());

describe("WhereToWatchForm", () => {
  it("explains what counts and credits JustWatch", () => {
    setup();
    expect(
      screen.getByText(
        "Titles count as on your services when they're included with your subscription or free. Rentals and purchases don't count. Streaming data by JustWatch.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the location hint only for a suggested country, and drops it once the country changes", async () => {
    mockCatalogue.mockResolvedValue(se);
    const { user } = setup({ suggested: true });
    expect(screen.getByText(SUGGESTION)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Country"), "SE");
    expect(screen.queryByText(SUGGESTION)).not.toBeInTheDocument();
  });

  it("never shows the hint for a saved country", () => {
    setup({ suggested: false });
    expect(screen.queryByText(SUGGESTION)).not.toBeInTheDocument();
  });

  it("saves the country and the chosen services, then refreshes the user and the page", async () => {
    mockSetPrefs.mockResolvedValue({ region: "GB", providerIds: [8, 38] });
    const { invalidate, user } = setup();
    await user.click(screen.getByLabelText("Netflix"));
    await user.click(screen.getByLabelText("BBC iPlayer"));
    await user.click(saveButton());
    await waitFor(() => expect(mockSetPrefs).toHaveBeenCalledWith({ region: "GB", providerIds: [8, 38] }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(mockRefresh).toHaveBeenCalled();
    expect(mockSuccess).toHaveBeenCalledWith("Saved your country and services.");
  });

  it("loads the new country's services and warns about picks it does not list, which the save drops", async () => {
    mockCatalogue.mockResolvedValue(se);
    mockSetPrefs.mockResolvedValue({ region: "SE", providerIds: [8] });
    const { user } = setup({ savedIds: [8, 9, 38] });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Country"), "SE");
    await waitFor(() => expect(mockCatalogue).toHaveBeenCalledWith("SE"));
    expect(
      await screen.findByText("2 services you picked aren't listed for this country and will be removed when you save."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Netflix")).toBeChecked();
    await user.click(saveButton());
    await waitFor(() => expect(mockSetPrefs).toHaveBeenCalledWith({ region: "SE", providerIds: [8] }));
  });

  it("names a single unlisted pick in the singular", () => {
    setup({ savedIds: [8, 1899] });
    expect(
      screen.getByText("1 service you picked isn't listed for this country and will be removed when you save."),
    ).toBeInTheDocument();
  });

  it("keeps a pick the new country lacks, in case the user switches back", async () => {
    mockCatalogue.mockResolvedValue(se);
    const { user } = setup({ savedIds: [38] });
    await user.selectOptions(screen.getByLabelText("Country"), "SE");
    await screen.findByLabelText("Viaplay");
    await user.selectOptions(screen.getByLabelText("Country"), "GB");
    expect(await screen.findByLabelText("BBC iPlayer")).toBeChecked();
  });

  it("disables saving and services until a country is chosen", () => {
    setup({ initialRegion: null, initialCatalogue: [] });
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("group", { name: "Services" })).toBeDisabled();
  });

  it("says when a country's services could not be loaded, and does not save", async () => {
    mockCatalogue.mockRejectedValue(new Error("tmdb down"));
    const { user } = setup();
    await user.selectOptions(screen.getByLabelText("Country"), "SE");
    expect(await screen.findByText("Couldn't load streaming services. Try again later.")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("stops offering more services at 50", () => {
    const many = Array.from({ length: 51 }, (_, i) => ({ id: i + 1, name: `Service ${i + 1}`, logoPath: null }));
    setup({ initialCatalogue: many, savedIds: many.slice(0, 50).map((s) => s.id) });
    expect(screen.getByText("Up to 50 services.")).toBeInTheDocument();
    expect(screen.getByLabelText("Service 51")).toBeDisabled();
  });

  it("clears the country and services", async () => {
    mockSetPrefs.mockResolvedValue({ region: null, providerIds: [] });
    const { invalidate, user } = setup({ savedIds: [8] });
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(mockSetPrefs).toHaveBeenCalledWith({ region: null, providerIds: [] }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user"] }));
    expect(mockSuccess).toHaveBeenCalledWith("Cleared your country and services.");
    expect(screen.getByLabelText("Country")).toHaveValue("");
  });

  it("shows an inline error when the server finds the choice invalid", async () => {
    mockSetPrefs.mockResolvedValue({ error: "invalid" });
    const { invalidate, user } = setup();
    await user.click(saveButton());
    expect(await screen.findByText("Choose a country from the list and at most 50 services.")).toBeInTheDocument();
    expect(invalidate).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("refreshes, so the page redirects, when signed out meanwhile", async () => {
    mockSetPrefs.mockResolvedValue({ error: "unauthenticated" });
    const { invalidate, user } = setup();
    await user.click(saveButton());
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(invalidate).not.toHaveBeenCalled();
    expect(mockSuccess).not.toHaveBeenCalled();
  });

  it("toasts when the save throws", async () => {
    mockSetPrefs.mockRejectedValue(new Error("network"));
    const { user } = setup();
    await user.click(saveButton());
    await waitFor(() => expect(mockSaveFailed).toHaveBeenCalled());
    expect(mockSuccess).not.toHaveBeenCalled();
  });
});
