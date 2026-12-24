import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { api } from "../api.js";
import MyClaimsPage from "./MyClaimsPage.jsx";

vi.mock("../api.js", () => ({
  api: { getMyClaims: vi.fn() },
}));

afterEach(cleanup);

describe("MyClaimsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("shows claim state and private pickup instructions for an accepted claim", async () => {
    api.getMyClaims.mockResolvedValue({
      claims: [{
        id: "claim-1",
        status: "accepted",
        message: "I can collect at 5pm",
        listing: {
          id: "listing-1",
          title: "Fresh bread",
          category: "Bakery",
          pickupArea: "North neighborhood",
          status: "Claimed",
          pickupInstructions: "Collect from the side porch",
        },
      }],
      pagination: { hasMore: false, nextCursor: null },
    });
    render(<MemoryRouter><MyClaimsPage /></MemoryRouter>);

    expect(await screen.findByRole("link", { name: "Fresh bread" })).toHaveAttribute("href", "/listings/listing-1");
    expect(screen.getByText("accepted")).toBeInTheDocument();
    expect(screen.getByText("Collect from the side porch")).toBeInTheDocument();
    expect(screen.getByText("Your note: I can collect at 5pm")).toBeInTheDocument();
  });

  test("shows an empty state and surfaces API errors", async () => {
    api.getMyClaims.mockResolvedValueOnce({
      claims: [],
      pagination: { hasMore: false, nextCursor: null },
    });
    render(<MemoryRouter><MyClaimsPage /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "No claim requests yet" })).toBeInTheDocument();

    cleanup();
    api.getMyClaims.mockRejectedValueOnce(new Error("Service unavailable"));
    render(<MemoryRouter><MyClaimsPage /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
  });

  test("does not render pickup instructions for a pending claim", async () => {
    api.getMyClaims.mockResolvedValue({
      claims: [{
        id: "claim-1",
        status: "pending",
        listing: {
          id: "listing-1",
          title: "Fresh bread",
          category: "Bakery",
          pickupArea: "North neighborhood",
          status: "Available",
          pickupInstructions: "Private address: 12 Main Street",
        },
      }],
      pagination: { hasMore: false, nextCursor: null },
    });
    render(<MemoryRouter><MyClaimsPage /></MemoryRouter>);

    expect(await screen.findByRole("link", { name: "Fresh bread" })).toBeInTheDocument();
    expect(screen.queryByText("Private address: 12 Main Street")).not.toBeInTheDocument();
  });

  test("loads the next claims page using the API cursor", async () => {
    api.getMyClaims
      .mockResolvedValueOnce({
        claims: [{
          id: "claim-1",
          status: "pending",
          listing: { id: "listing-1", title: "Fresh bread", category: "Bakery", pickupArea: "North", status: "Available" },
        }],
        pagination: { hasMore: true, nextCursor: "next-claim-page" },
      })
      .mockResolvedValueOnce({
        claims: [{
          id: "claim-2",
          status: "declined",
          listing: { id: "listing-2", title: "Fresh apples", category: "Produce", pickupArea: "South", status: "Available" },
        }],
        pagination: { hasMore: true, nextCursor: "third-claim-page" },
      })
      .mockResolvedValueOnce({
        claims: [{
          id: "claim-3",
          status: "pending",
          listing: { id: "listing-3", title: "Local greens", category: "Produce", pickupArea: "Central", status: "Available" },
        }],
        pagination: { hasMore: false, nextCursor: null },
      })
      .mockResolvedValueOnce({
        claims: [{
          id: "claim-2",
          status: "declined",
          listing: { id: "listing-2", title: "Fresh apples", category: "Produce", pickupArea: "South", status: "Available" },
        }],
        pagination: { hasMore: false, nextCursor: null },
      });
    const user = userEvent.setup();
    render(<MemoryRouter><MyClaimsPage /></MemoryRouter>);

    expect(await screen.findByRole("link", { name: "Fresh bread" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("link", { name: "Fresh apples" })).toBeInTheDocument();
    expect(api.getMyClaims).toHaveBeenLastCalledWith({ limit: 24, cursor: "next-claim-page" });
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("link", { name: "Local greens" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("link", { name: "Fresh apples" })).toBeInTheDocument();
    expect(api.getMyClaims).toHaveBeenLastCalledWith({ limit: 24, cursor: "next-claim-page" });
  });
});
