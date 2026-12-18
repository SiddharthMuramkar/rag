import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import { AccountMenu, avatarInitial, type AccountMenuProps } from "./AccountMenu";
import { PREFERENCES_CHANGED_EVENT } from "./preferencesEvent";

const routerRefresh = vi.hoisted(() => vi.fn());
const applyThemeSpy = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: routerRefresh }) }));
vi.mock("@/components/theme/theme", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/theme/theme")>();
  return {
    ...actual,
    applyTheme: (theme: "light" | "dark") => {
      applyThemeSpy(theme);
      actual.applyTheme(theme);
    },
  };
});

const USER = { email: "alex@example.com", firstName: "Alex" };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => json(200, { unlock_all: false }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  routerRefresh.mockReset();
  applyThemeSpy.mockReset();
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
});

function renderMenu(props: Partial<AccountMenuProps> = {}) {
  return render(<AccountMenu user={USER} signOutAction={vi.fn()} {...props} />);
}

async function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  const menu = screen.getByRole("menu", { name: "Account" });
  await waitFor(() =>
    expect(within(menu).getByRole("menuitemcheckbox")).not.toHaveAttribute("aria-disabled"),
  );
  return menu;
}

describe("avatarInitial", () => {
  it("uses the first name, then the email, then nothing", () => {
    expect(avatarInitial({ firstName: " sam ", email: "zed@example.com" })).toBe("S");
    expect(avatarInitial({ firstName: null, email: "zed@example.com" })).toBe("Z");
    expect(avatarInitial({ firstName: "  ", email: " " })).toBeNull();
    expect(avatarInitial(null)).toBeNull();
  });
});

describe("AccountMenu", () => {
  it("renders a round avatar with only the initial and correct menu-button aria", () => {
    const { container } = renderMenu();
    const trigger = screen.getByRole("button", { name: "Account" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger.className).toContain("rounded-full");
    expect(trigger.className).toContain("h-9");
    expect(trigger).toHaveTextContent(/^A$/);
    expect(container.textContent).not.toMatch(/alex@|Alex/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows a person icon when no initial is known", () => {
    renderMenu({ user: null });
    const trigger = screen.getByRole("button", { name: "Account" });
    expect(trigger.textContent).toBe("");
    expect(trigger.querySelector("svg")).not.toBeNull();
  });

  it("opens a glass menu with the expected items, no name or email, and no jargon", async () => {
    const { container } = renderMenu();
    const menu = await openMenu();
    expect(screen.getByRole("button", { name: "Account" })).toHaveAttribute("aria-expanded", "true");
    expect(menu.className).toContain("lg-glass-popover");
    const radios = within(menu).getAllByRole("menuitemradio");
    expect(radios.map((r) => r.textContent)).toEqual(["Light", "Dark", "Auto"]);
    expect(within(menu).getByRole("group", { name: "Appearance" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Home" })).toHaveAttribute("href", "/");
    expect(within(menu).getByRole("menuitem", { name: "History" })).toHaveAttribute("href", "/history");
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Unlock all lessons" })).toBeInTheDocument();
    const signOut = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOut).toHaveAttribute("type", "submit");
    expect(menu.querySelector("form")).toContainElement(signOut);
    expect(document.activeElement).toBe(radios[0]);
    expect(container.contains(menu)).toBe(false);
    expect(container.textContent).not.toMatch(/alex@example\.com|Alex|signed in as/i);
    expect(menu.textContent).not.toMatch(/alex@example\.com|Alex|signed in as/i);
    expect(() => assertNoJargon(container)).not.toThrow();
    expect(() => assertNoJargon(menu)).not.toThrow();
  });

  it("supports roving focus, Escape focus restore, Tab close and outside click", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Account" });
    const menu = await openMenu();
    const items = [
      ...within(menu).getAllByRole("menuitemradio"),
      within(menu).getByRole("menuitem", { name: "Home" }),
      within(menu).getByRole("menuitem", { name: "History" }),
      within(menu).getByRole("menuitemcheckbox"),
      within(menu).getByRole("menuitem", { name: "Sign out" }),
    ];
    fireEvent.keyDown(menu, { key: "ArrowRight" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(items[6]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[6]);
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "x" });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(document.activeElement).toHaveTextContent("Sign out");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(document.activeElement).toHaveTextContent("Light");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("wires Light / Dark / Auto to the theme functions", async () => {
    window.localStorage.setItem("ragbot-theme", "dark");
    renderMenu();
    const menu = await openMenu();
    const radio = (name: string) => within(menu).getByRole("menuitemradio", { name });
    expect(radio("Dark")).toHaveAttribute("aria-checked", "true");
    expect(radio("Auto")).toHaveAttribute("aria-checked", "false");

    fireEvent.click(radio("Light"));
    expect(applyThemeSpy).toHaveBeenLastCalledWith("light");
    expect(window.localStorage.getItem("ragbot-theme")).toBe("light");
    expect(radio("Light")).toHaveAttribute("aria-checked", "true");

    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query }));
    fireEvent.click(radio("Auto"));
    expect(applyThemeSpy).toHaveBeenLastCalledWith("dark");
    expect(window.localStorage.getItem("ragbot-theme")).toBeNull();
    expect(document.documentElement).toHaveClass("dark");
    expect(radio("Auto")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("loads Unlock all lazily once and toggles it optimistically", async () => {
    const events: unknown[] = [];
    const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener(PREFERENCES_CHANGED_EVENT, onEvent);
    let resolvePut: (r: Response) => void = () => {};
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? new Promise<Response>((resolve) => (resolvePut = resolve))
        : json(200, { unlock_all: false, tracks: [] }),
    );
    renderMenu();
    const menu = await openMenu();
    expect(fetchMock).toHaveBeenCalledWith("/api/bff/api/curriculum", expect.anything());
    const box = within(menu).getByRole("menuitemcheckbox");
    expect(box).toHaveAttribute("aria-checked", "false");

    fireEvent.click(box);
    expect(box).toHaveAttribute("aria-checked", "true");
    const [, putInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/bff/api/curriculum/preferences");
    expect(putInit.body).toBe(JSON.stringify({ unlock_all: true }));
    fireEvent.click(box); // ignored while saving
    await act(async () => resolvePut(json(200, { unlock_all: true })));
    await waitFor(() => expect(routerRefresh).toHaveBeenCalledTimes(1));
    expect(events).toEqual([{ unlock_all: true }]);
    expect(box).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(menu, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    window.removeEventListener(PREFERENCES_CHANGED_EVENT, onEvent);
  });

  it("reverts Unlock all and explains in plain words when saving fails", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? json(500, { detail: { error: "model_execution_failed", call_id: "x" } })
        : json(200, { unlock_all: true }),
    );
    const { container } = renderMenu();
    const menu = await openMenu();
    const box = within(menu).getByRole("menuitemcheckbox", { name: "Unlock all lessons" });
    expect(box).toHaveAttribute("aria-checked", "true");
    fireEvent.click(box);
    expect(box).toHaveAttribute("aria-checked", "false");
    await waitFor(() => expect(box).toHaveAttribute("aria-checked", "true"));
    expect(box).toHaveAccessibleDescription("Something went wrong. Please try again.");
    expect(routerRefresh).not.toHaveBeenCalled();
    expect(() => assertNoJargon(container)).not.toThrow();
    expect(() => assertNoJargon(menu)).not.toThrow();
  });

  it("disables Unlock all when it cannot load and retries on the next open", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    const box = screen.getByRole("menuitemcheckbox", { name: "Unlock all lessons" });
    expect(box).toHaveAttribute("aria-disabled", "true");
    await waitFor(() =>
      expect(box).toHaveAccessibleDescription(
        "We couldn't reach the lesson service. Please try again in a moment.",
      ),
    );
    fireEvent.click(box);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await openMenu();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("signs out through the server action form and hides Sign out without one", async () => {
    const signOutAction = vi.fn(async () => {});
    const { unmount } = renderMenu({ signOutAction });
    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(signOutAction).toHaveBeenCalledTimes(1));
    unmount();

    renderMenu({ user: null, signOutAction: undefined });
    const plain = await openMenu();
    expect(within(plain).queryByRole("menuitem", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("closes when Home or History is chosen", async () => {
    renderMenu();
    const menu = await openMenu();
    const home = within(menu).getByRole("menuitem", { name: "Home" });
    home.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(home);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    const reopened = await openMenu();
    const history = within(reopened).getByRole("menuitem", { name: "History" });
    history.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(history);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
