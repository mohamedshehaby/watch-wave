import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_PREFERENCES, type Preferences, type PreferencesInput } from "@/lib/preferences";

const m = vi.hoisted(() => ({ set: vi.fn(), refresh: vi.fn(), saveFailed: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/actions/preferences", () => ({ setPreferences: m.set }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("@/features/common/saveFailedToast", () => ({ useSaveFailedToast: () => m.saveFailed }));
vi.mock("@heroui/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@heroui/react")>();
  return { ...actual, toast: { ...actual.toast, success: m.success } };
});
vi.mock("@/features/media/DiscoverFilters", async () => {
  const { Filter, Option } = await import("./preferencesTestPickers");
  return { Filter, Option };
});
vi.mock("@/features/profiles/WhereToWatchPickers", async () => {
  const { GenresPicker } = await import("./preferencesTestPickers");
  return { GenresPicker };
});

import PreferencesForm from "./PreferencesForm";

const movieGenres = [{ id: 18, name: "Drama" }, { id: 28, name: "Action" }];
const tvGenres = [{ id: 35, name: "Comedy" }];
const assign = vi.fn();
let client: QueryClient;
let rerender: ReturnType<typeof render>["rerender"];
// The email switch as the database has it. The unsubscribe link can turn it off behind the form's back,
// which a test does by setting this after the form has rendered.
const server = { emailNewEpisodes: false };

const form = (initial: Preferences, welcome = false, emailVerified = true) => (
  <QueryClientProvider client={client}>
    <PreferencesForm
      emailVerified={emailVerified}
      initial={initial}
      movieGenres={movieGenres}
      tvGenres={tvGenres}
      welcome={welcome}
    />
  </QueryClientProvider>
);

function renderForm(initial: Preferences = DEFAULT_PREFERENCES, welcome = false, emailVerified = true) {
  server.emailNewEpisodes = initial.emailNewEpisodes;
  client = new QueryClient();
  vi.spyOn(client, "invalidateQueries");
  ({ rerender } = render(form(initial, welcome, emailVerified)));
  return userEvent.setup();
}

/** What the form sent to setPreferences on its nth save. */
const sentBy = (save = 0) => m.set.mock.calls[save][0] as PreferencesInput;

beforeEach(() => {
  vi.resetAllMocks();
  // Like the action: the email switch is written only when it is sent, and the answer is the row as stored.
  m.set.mockImplementation(async (input: PreferencesInput) => {
    if (input.emailNewEpisodes !== undefined) server.emailNewEpisodes = input.emailNewEpisodes;
    return { ...input, emailNewEpisodes: server.emailNewEpisodes };
  });
  vi.stubGlobal("location", { assign });
});

describe("PreferencesForm on /profiles", () => {
  it("shows the saved values", () => {
    renderForm({
      language: "ar", startPage: "upcoming", movieGenreIds: [28], tvGenreIds: [], hideSpoilers: true, emailNewEpisodes: true,
    });
    expect(screen.getByLabelText("Language after sign-in")).toHaveValue("ar");
    expect(screen.getByLabelText("Start page")).toHaveValue("upcoming");
    expect(within(screen.getByTestId("genres-movie")).getByLabelText("Action")).toBeChecked();
    expect(within(screen.getByTestId("genres-movie")).getByLabelText("Drama")).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Hide spoilers" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Email me when a new episode airs" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
  });

  it("saves every field in one write, then refreshes, invalidates the preferences read and toasts", async () => {
    const user = renderForm();
    await user.selectOptions(screen.getByLabelText("Language after sign-in"), "ar");
    await user.selectOptions(screen.getByLabelText("Start page"), "watchlist");
    await user.click(screen.getByLabelText("Drama"));
    await user.click(screen.getByLabelText("Comedy"));
    await user.click(screen.getByRole("switch", { name: "Hide spoilers" }));
    await user.click(screen.getByRole("switch", { name: "Email me when a new episode airs" }));
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(m.success).toHaveBeenCalledWith("Saved your preferences."));
    expect(m.set).toHaveBeenCalledExactlyOnceWith({
      language: "ar", startPage: "watchlist", movieGenreIds: [18], tvGenreIds: [35], hideSpoilers: true, emailNewEpisodes: true,
    });
    expect(m.refresh).toHaveBeenCalledTimes(1);
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["preferences"] });
    expect(assign).not.toHaveBeenCalled();
  });

  it("stores no language for Site default", async () => {
    const user = renderForm({ ...DEFAULT_PREFERENCES, language: "ar" });
    await user.selectOptions(screen.getByLabelText("Language after sign-in"), "Site default");
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(m.set).toHaveBeenCalledWith(expect.objectContaining({ language: null })));
  });

  it("adopts what the server stored (ids it dropped disappear)", async () => {
    m.set.mockResolvedValue({ ...DEFAULT_PREFERENCES, movieGenreIds: [18] });
    const user = renderForm({ ...DEFAULT_PREFERENCES, movieGenreIds: [18, 28] });
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(screen.getByLabelText("Action")).not.toBeChecked());
    expect(screen.getByLabelText("Drama")).toBeChecked();
  });

  it("tells each picker when it is at the limit", () => {
    renderForm({ ...DEFAULT_PREFERENCES, movieGenreIds: Array.from({ length: 10 }, (_, i) => i + 1) });
    expect(screen.getByTestId("genres-movie")).toHaveAttribute("data-at-limit", "true");
    expect(screen.getByTestId("genres-tv")).toHaveAttribute("data-at-limit", "false");
  });

  it("says so when the server refuses the input, with no toast", async () => {
    m.set.mockResolvedValue({ error: "invalid" });
    const user = renderForm();
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose at most 10 genres of each kind.");
    expect(m.success).not.toHaveBeenCalled();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("refreshes (to the /auth redirect) when signed out meanwhile, with no toast", async () => {
    m.set.mockResolvedValue({ error: "unauthenticated" });
    const user = renderForm();
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(m.refresh).toHaveBeenCalledTimes(1));
    expect(m.success).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the save-failed toast when the action throws, and keeps what was picked", async () => {
    m.set.mockRejectedValue(new Error("offline"));
    const user = renderForm();
    await user.click(screen.getByLabelText("Drama"));
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(m.saveFailed).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Drama")).toBeChecked();
    expect(m.success).not.toHaveBeenCalled();
    expect(m.refresh).not.toHaveBeenCalled();
  });
});

describe("the new-episode email switch", () => {
  const NAME = "Email me when a new episode airs";
  const EXPLAINED = /Verify your email address to turn this on/;

  it("is off by default, usable with a verified address, and says nothing about verifying", () => {
    renderForm();
    const control = screen.getByRole("switch", { name: NAME });
    expect(control).not.toBeChecked();
    expect(control).toBeEnabled();
    expect(screen.queryByText(EXPLAINED)).toBeNull();
    expect(screen.getByText(/never the episode title or plot/)).toBeInTheDocument();
  });

  it("is shown but cannot be turned on without a verified address, and says why", async () => {
    const user = renderForm(DEFAULT_PREFERENCES, false, false);
    const control = screen.getByRole("switch", { name: NAME });
    expect(control).toBeDisabled();
    expect(screen.getByText(EXPLAINED)).toBeInTheDocument();
    await user.click(control);
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(m.set).toHaveBeenCalledTimes(1));
    // The click did nothing, so the save does not carry the switch at all.
    expect(sentBy()).not.toHaveProperty("emailNewEpisodes");
  });

  it("can still be turned off by an account that is no longer verified", async () => {
    const user = renderForm({ ...DEFAULT_PREFERENCES, emailNewEpisodes: true }, false, false);
    const control = screen.getByRole("switch", { name: NAME });
    expect(control).toBeEnabled();
    expect(screen.getByText(EXPLAINED)).toBeInTheDocument();
    await user.click(control);
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(m.set).toHaveBeenCalledWith(expect.objectContaining({ emailNewEpisodes: false })));
  });

  // On: an account that had it on before it opened /welcome again.
  it.each([[false], [true]])("is not on /welcome, where no account is verified yet, and a save there never sends it (stored %j)", async (stored) => {
    const user = renderForm({ ...DEFAULT_PREFERENCES, emailNewEpisodes: stored }, true, false);
    expect(screen.queryByRole("switch", { name: NAME })).toBeNull();
    expect(screen.queryByText(EXPLAINED)).toBeNull();
    await user.selectOptions(screen.getByLabelText("Start page"), "watchlist");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(sentBy()).toMatchObject({ startPage: "watchlist" });
    expect(sentBy()).not.toHaveProperty("emailNewEpisodes");
  });
});

// The unsubscribe link in the email writes the same column (src/lib/actions/unsubscribe.ts). A form that was
// open before must not write its old "on" back when the user saves something else.
describe("the new-episode email switch and a value changed outside the form", () => {
  const NAME = "Email me when a new episode airs";
  const ON = { ...DEFAULT_PREFERENCES, emailNewEpisodes: true };
  const control = () => screen.getByRole("switch", { name: NAME });
  const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Save preferences" }));
  const saved = (times: number) => waitFor(() => expect(m.success).toHaveBeenCalledTimes(times));

  it("saving another field leaves the switch out of the save", async () => {
    const user = renderForm(ON);
    await user.selectOptions(screen.getByLabelText("Start page"), "watchlist");
    await save(user);
    await saved(1);
    expect(sentBy()).toStrictEqual({ language: null, startPage: "watchlist", movieGenreIds: [], tvGenreIds: [], hideSpoilers: false });
    expect(control()).toBeChecked();
  });

  it("does not turn the email back on after an unsubscribe, and shows it off from then on", async () => {
    const user = renderForm(ON);
    // In another tab: the email's link, then "Stop these emails".
    server.emailNewEpisodes = false;
    expect(control()).toBeChecked();
    await user.selectOptions(screen.getByLabelText("Start page"), "watchlist");
    await save(user);
    await saved(1);
    expect(sentBy()).not.toHaveProperty("emailNewEpisodes");
    expect(server.emailNewEpisodes).toBe(false);
    // The form adopts the stored row.
    expect(control()).not.toBeChecked();
    await save(user);
    await saved(2);
    expect(sentBy(1)).not.toHaveProperty("emailNewEpisodes");
    expect(server.emailNewEpisodes).toBe(false);
  });

  it("still does not when another section refreshed the page meanwhile (a renewed `initial`, the old value on screen)", async () => {
    const user = renderForm(ON);
    server.emailNewEpisodes = false;
    // The name form's router.refresh(), say: the server view hands the form the row as it is now.
    rerender(form({ ...ON, emailNewEpisodes: false }));
    expect(control()).toBeChecked();
    await user.selectOptions(screen.getByLabelText("Start page"), "watchlist");
    await save(user);
    await saved(1);
    expect(sentBy()).not.toHaveProperty("emailNewEpisodes");
    expect(server.emailNewEpisodes).toBe(false);
    expect(control()).not.toBeChecked();
  });

  it("sends a change the user made, then compares with what that save stored", async () => {
    const user = renderForm();
    await user.click(control());
    await save(user);
    await saved(1);
    expect(sentBy()).toHaveProperty("emailNewEpisodes", true);
    // Stored on now: an untouched switch is not sent again, and turning it off is.
    await save(user);
    await saved(2);
    expect(sentBy(1)).not.toHaveProperty("emailNewEpisodes");
    await user.click(control());
    await save(user);
    await saved(3);
    expect(sentBy(2)).toHaveProperty("emailNewEpisodes", false);
    expect(server.emailNewEpisodes).toBe(false);
  });

  it("sends nothing for a switch moved and moved back", async () => {
    const user = renderForm(ON);
    await user.click(control());
    await user.click(control());
    await save(user);
    await saved(1);
    expect(sentBy()).not.toHaveProperty("emailNewEpisodes");
  });

  it("an unsubscribed user who turns the switch off here as well just saves off", async () => {
    const user = renderForm(ON);
    server.emailNewEpisodes = false;
    await user.click(control());
    await save(user);
    await saved(1);
    expect(sentBy()).toHaveProperty("emailNewEpisodes", false);
    expect(control()).not.toBeChecked();
  });
});

describe("PreferencesForm on /welcome", () => {
  it("Save and continue writes, then loads the home page in the chosen language", async () => {
    const user = renderForm(DEFAULT_PREFERENCES, true);
    expect(screen.queryByRole("button", { name: "Save preferences" })).toBeNull();
    await user.selectOptions(screen.getByLabelText("Language after sign-in"), "ar");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/ar"));
    expect(m.set).toHaveBeenCalledTimes(1);
    expect(m.success).not.toHaveBeenCalled();
  });

  it("Save and continue with no language goes to this page's home", async () => {
    const user = renderForm(DEFAULT_PREFERENCES, true);
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
  });

  it("Skip for now writes nothing and goes home in the chosen language", async () => {
    const user = renderForm(DEFAULT_PREFERENCES, true);
    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(assign).toHaveBeenCalledWith("/");
    expect(m.set).not.toHaveBeenCalled();
  });

  it("stays on the page when the save fails", async () => {
    m.set.mockRejectedValue(new Error("offline"));
    const user = renderForm(DEFAULT_PREFERENCES, true);
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(m.saveFailed).toHaveBeenCalledTimes(1));
    expect(assign).not.toHaveBeenCalled();
  });
});
