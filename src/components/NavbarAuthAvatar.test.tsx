import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NavbarAuthAvatar from "@/components/NavbarAuthAvatar";

const user = vi.hoisted(() => ({ current: { name: "E2E Tester", email: "e2e@example.test", image: null } as { name: string | null; email: string; image: null } }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ user: user.current, isLoading: false }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));

describe("NavbarAuthAvatar", () => {
  it("names the menu button for what it opens and whose it is", () => {
    render(
      <nav>
        <NavbarAuthAvatar />
      </nav>,
    );
    const button = screen.getByRole("button", { name: "Account menu for E2E Tester" });
    expect(button).toHaveAttribute("aria-haspopup");
    // The signed-in harness finds the button by the image's alt or the initials: keep one of them inside it.
    expect(button.querySelector('img[alt="E2E Tester"]') ?? Array.from(button.querySelectorAll("*")).find((el) => el.textContent === "ET")).toBeTruthy();
  });

  it("falls back to “User” for an account with no name", () => {
    user.current = { ...user.current, name: null };
    render(<NavbarAuthAvatar />);
    expect(screen.getByRole("button", { name: "Account menu for User" })).toBeInTheDocument();
  });
});
