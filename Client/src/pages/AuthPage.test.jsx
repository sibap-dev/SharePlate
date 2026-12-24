import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { api } from "../api.js";
import { AuthProvider } from "../auth/AuthContext.jsx";
import ProtectedRoute from "../auth/ProtectedRoute.jsx";
import AccountPage from "./AccountPage.jsx";
import AuthPage from "./AuthPage.jsx";

vi.mock("../api.js", () => ({
  api: {
    getCurrentUser: vi.fn(),
    registerAccount: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    deleteAccount: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

function renderAt(path, element) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route element={element} path={path.split("?")[0]} />
          <Route element={<AuthPage mode="login" />} path="/login" />
          <Route element={<h1>Home</h1>} path="/" />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("account pages", () => {
  test("submits registration and explains that sign-in is available without email verification", async () => {
    api.getCurrentUser.mockResolvedValue(null);
    api.registerAccount.mockResolvedValue({ message: "Registration request received. You can now try signing in." });
    const user = userEvent.setup();
    renderAt("/register", <AuthPage mode="register" />);

    await user.type(screen.getByLabelText("Name"), "Asha");
    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "a secure passphrase");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("status")).toHaveTextContent("You can now try signing in");
    expect(api.registerAccount).toHaveBeenCalledWith({
      displayName: "Asha",
      email: "asha@example.com",
      password: "a secure passphrase",
    });
  });

  test("signs in without persisting session data in browser storage", async () => {
    api.getCurrentUser.mockResolvedValue(null);
    api.login.mockResolvedValue({
      user: {
        id: "user-1",
        email: "asha@example.com",
        displayName: "Asha",
        role: "user",
        emailVerified: true,
      },
      csrfToken: "in-memory-csrf-token",
    });
    const user = userEvent.setup();
    renderAt("/login", <AuthPage mode="login" />);

    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "a secure passphrase");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Home" })).toBeInTheDocument();
    expect(api.login).toHaveBeenCalledWith({
      email: "asha@example.com",
      password: "a secure passphrase",
    });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  test("protects the account page and redirects signed-out visitors to sign in", async () => {
    api.getCurrentUser.mockResolvedValue(null);
    renderAt("/account", <ProtectedRoute><AccountPage /></ProtectedRoute>);

    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  test("explains that email verification is deferred in account settings", async () => {
    api.getCurrentUser.mockResolvedValue({
      id: "user-1",
      email: "asha@example.com",
      displayName: "Asha",
      role: "user",
      emailVerified: false,
    });
    renderAt("/account", <ProtectedRoute><AccountPage /></ProtectedRoute>);

    expect(await screen.findByText("Not required yet; planned for a future update")).toBeInTheDocument();
  });

  test("shows the server error on account forms", async () => {
    api.getCurrentUser.mockResolvedValue(null);
    api.requestPasswordReset.mockRejectedValue(new Error("Email service unavailable"));
    const user = userEvent.setup();
    renderAt("/forgot-password", <AuthPage mode="forgot" />);
    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.click(screen.getByRole("button", { name: "Send instructions" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email service unavailable");
  });
});
