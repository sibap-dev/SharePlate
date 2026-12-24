import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute.jsx";

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));
vi.mock("./AuthContext.jsx", () => ({ useAuth: mockUseAuth }));

afterEach(cleanup);

function renderModeratorRoute() {
  return render(
    <MemoryRouter initialEntries={["/moderation"]}>
      <Routes>
        <Route
          element={<ProtectedRoute roles={["moderator", "admin"]}><h1>Moderation queue</h1></ProtectedRoute>}
          path="/moderation"
        />
        <Route element={<h1>Sign in</h1>} path="/login" />
      </Routes>
    </MemoryRouter>
  );
}

describe("ProtectedRoute roles", () => {
  test("blocks regular accounts from moderator pages", () => {
    mockUseAuth.mockReturnValue({ user: { id: "neighbor-1", role: "user" }, loading: false });
    renderModeratorRoute();

    expect(screen.getByRole("alert")).toHaveTextContent("You do not have permission");
    expect(screen.queryByRole("heading", { name: "Moderation queue" })).not.toBeInTheDocument();
  });

  test("allows moderators and administrators", () => {
    mockUseAuth.mockReturnValue({ user: { id: "moderator-1", role: "moderator" }, loading: false });
    renderModeratorRoute();

    expect(screen.getByRole("heading", { name: "Moderation queue" })).toBeInTheDocument();
  });

  test("redirects signed-out visitors to sign in", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    renderModeratorRoute();

    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });
});
