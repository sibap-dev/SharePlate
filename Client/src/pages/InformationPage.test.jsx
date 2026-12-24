import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import InformationPage from "./InformationPage.jsx";

afterEach(cleanup);

function renderPage(page, path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<InformationPage page={page} />} path={path} />
      </Routes>
    </MemoryRouter>
  );
}

describe("InformationPage", () => {
  test("explains safe food sharing and private pickup", () => {
    renderPage("safety", "/safety");

    expect(screen.getByRole("heading", { name: "Safe food and pickup" })).toBeInTheDocument();
    expect(screen.getByText(/Do not post exact addresses or access codes/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  test("describes account and pickup data and links to account deletion settings", () => {
    renderPage("privacy", "/privacy");

    expect(screen.getByRole("heading", { name: "Privacy notice" })).toBeInTheDocument();
    expect(screen.getByText(/Exact pickup instructions are stored with a listing/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Account settings" })).toHaveAttribute("href", "/account");
  });

  test("marks draft terms as a template and surfaces local review placeholders", () => {
    renderPage("terms", "/terms");

    expect(screen.getByRole("heading", { name: "Terms of use" })).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Template — review required");
    expect(screen.getByText(/Add a monitored contact address before launch/)).toBeInTheDocument();
  });
});
