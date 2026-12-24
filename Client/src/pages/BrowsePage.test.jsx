import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../api.js";
import BrowsePage from "./BrowsePage.jsx";

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock("../api.js", () => ({
  api: {
    getPickupAreas: vi.fn(),
    listListings: vi.fn(),
    createListing: vi.fn(),
  },
}));
vi.mock("../auth/AuthContext.jsx", () => ({ useAuth: mockUseAuth }));

afterEach(cleanup);

const listings = [
  {
    _id: "listing-1",
    title: "Fresh bread",
    description: "A loaf of sourdough",
    category: "Bakery",
    quantity: 2,
    pickupArea: "North neighborhood",
    pickupInstructions: "Collect from the side porch",
    availableUntil: new Date(Date.now() + 86400000).toISOString(),
    status: "Available",
  },
];
const listingResult = { listings, pagination: { limit: 24, hasMore: false, nextCursor: null } };

function renderBrowse() {
  return render(
    <MemoryRouter>
      <BrowsePage />
    </MemoryRouter>
  );
}

describe("BrowsePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({ user: { id: "neighbor-1", role: "user" } });
    api.getPickupAreas.mockResolvedValue(["North neighborhood", "Central neighborhood"]);
    api.listListings.mockResolvedValue(listingResult);
  });

  test("loads and displays listings and their filters", async () => {
    renderBrowse();

    expect(await screen.findByRole("heading", { name: "Fresh bread" })).toBeInTheDocument();
    expect(screen.getByText("2 available")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Bakery" })).toBeInTheDocument();
    expect(api.listListings).toHaveBeenCalledWith({
      search: "",
      category: "",
      status: "",
      limit: 24,
    });
  });

  test("sends search and status filters to the API", async () => {
    const user = userEvent.setup();
    renderBrowse();
    await screen.findByRole("heading", { name: "Fresh bread" });

    await user.type(screen.getByRole("searchbox", { name: "Search food" }), "bread");
    await waitFor(() => {
      expect(api.listListings).toHaveBeenLastCalledWith({
        search: "bread",
        category: "",
        status: "",
        limit: 24,
      });
    });

    fireEvent.change(screen.getByLabelText("Availability"), { target: { value: "Available" } });
    await waitFor(() => {
      expect(api.listListings).toHaveBeenLastCalledWith({
        search: "bread",
        category: "",
        status: "Available",
        limit: 24,
      });
    });
  });

  test("shows API errors and an empty-results state", async () => {
    api.listListings.mockRejectedValueOnce(new Error("Service unavailable"));
    renderBrowse();
    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");

    api.listListings.mockResolvedValueOnce({
      listings: [],
      pagination: { limit: 24, hasMore: false, nextCursor: null },
    });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search food" }), {
      target: { value: "not found" },
    });
    expect(await screen.findByRole("heading", { name: "No matching food found" })).toBeInTheDocument();
  });

  test("supports server pagination", async () => {
    api.listListings
      .mockResolvedValueOnce({
        listings,
        pagination: { limit: 24, hasMore: true, nextCursor: "cursor-next" },
      })
      .mockResolvedValueOnce({
        listings: [{ ...listings[0], _id: "listing-2", title: "Ripe apples" }],
        pagination: { limit: 24, hasMore: true, nextCursor: "cursor-third" },
      })
      .mockResolvedValueOnce({
        listings: [{ ...listings[0], _id: "listing-3", title: "Local greens" }],
        pagination: { limit: 24, hasMore: false, nextCursor: null },
      })
      .mockResolvedValueOnce({
        listings: [{ ...listings[0], _id: "listing-2", title: "Ripe apples" }],
        pagination: { limit: 24, hasMore: false, nextCursor: null },
      });
    const user = userEvent.setup();
    renderBrowse();
    expect(await screen.findByText("Page 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "Ripe apples" })).toBeInTheDocument();
    expect(await screen.findByText("Page 2")).toBeInTheDocument();
    expect(api.listListings).toHaveBeenLastCalledWith({
      search: "",
      category: "",
      status: "",
      cursor: "cursor-next",
      limit: 24,
    });
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "Local greens" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("heading", { name: "Ripe apples" })).toBeInTheDocument();
    expect(api.listListings).toHaveBeenLastCalledWith({
      search: "",
      category: "",
      status: "",
      cursor: "cursor-next",
      limit: 24,
    });
  });

  test("opens the create form and displays server validation errors", async () => {
    api.createListing.mockRejectedValueOnce(new Error("title is required"));
    const user = userEvent.setup();
    renderBrowse();
    await screen.findByRole("heading", { name: "Fresh bread" });
    await user.click(screen.getByRole("button", { name: /share food/i }));

    await user.type(screen.getByLabelText("Food title"), "Apples");
    await user.type(screen.getByPlaceholderText("Bakery, produce…"), "Produce");
    await screen.findByRole("option", { name: "North neighborhood" });
    await user.selectOptions(
      screen.getByLabelText("Pickup area (shown publicly)"),
      "North neighborhood"
    );
    await user.type(screen.getByLabelText("Description"), "Fresh local apples");
    await user.type(screen.getByLabelText("Exact pickup instructions (private)"), "At the garden gate");
    await user.click(screen.getByRole("button", { name: "Post listing" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("title is required");
  });

  test("requires sign-in before offering listing creation", async () => {
    mockUseAuth.mockReturnValue({ user: null });
    renderBrowse();

    expect(await screen.findByRole("link", { name: "Sign in to share food" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("button", { name: "Create a listing" })).not.toBeInTheDocument();
  });
});
