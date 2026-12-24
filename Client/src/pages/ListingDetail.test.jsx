import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { api } from "../api.js";
import ListingDetail from "./ListingDetail.jsx";

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock("../api.js", () => ({
  api: {
    getPickupAreas: vi.fn(),
    getListing: vi.fn(),
    getListingClaims: vi.fn(),
    getMyClaims: vi.fn(),
    createClaim: vi.fn(),
    reviewClaim: vi.fn(),
    completeClaim: vi.fn(),
    createReport: vi.fn(),
    updateListing: vi.fn(),
    deleteListing: vi.fn(),
  },
}));
vi.mock("../auth/AuthContext.jsx", () => ({ useAuth: mockUseAuth }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

beforeEach(() => {
  mockUseAuth.mockReturnValue({ user: { id: "owner-1", role: "user" } });
  api.getPickupAreas.mockResolvedValue(["North neighborhood", "Central neighborhood"]);
  api.getListingClaims.mockResolvedValue({
    claims: [],
    pagination: { hasMore: false, nextCursor: null },
  });
  api.getMyClaims.mockResolvedValue({
    claims: [],
    pagination: { hasMore: false, nextCursor: null },
  });
});

const listing = {
  _id: "listing-1",
  title: "Fresh bread",
  description: "A loaf of sourdough bread",
  category: "Bakery",
  quantity: 2,
  pickupArea: "North neighborhood",
  pickupInstructions: "Collect from the side porch",
  isOwner: true,
  availableUntil: new Date(Date.now() + 86400000).toISOString(),
  status: "Available",
};
const pendingClaim = {
  id: "claim-1",
  status: "pending",
  message: "I can collect this afternoon",
  claimant: { displayName: "Local Neighbor" },
};

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={["/listings/listing-1"]}>
      <Routes>
        <Route element={<ListingDetail />} path="/listings/:id" />
        <Route element={<h1>Browse food</h1>} path="/" />
      </Routes>
    </MemoryRouter>
  );
}

describe("ListingDetail", () => {
  test("lets only the owner review requests and complete an accepted pickup", async () => {
    api.getListing
      .mockResolvedValueOnce(listing)
      .mockResolvedValue({ ...listing, status: "Claimed" });
    api.getListingClaims
      .mockResolvedValueOnce({ claims: [pendingClaim], pagination: { hasMore: false, nextCursor: null } })
      .mockResolvedValue({ claims: [{ ...pendingClaim, status: "accepted" }], pagination: { hasMore: false, nextCursor: null } });
    api.reviewClaim.mockResolvedValue({ noticeSent: true });
    api.completeClaim.mockResolvedValue({ noticeSent: true });
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText("Local Neighbor")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Claim this food" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept" }));
    expect(api.reviewClaim).toHaveBeenCalledWith("claim-1", "accepted");
    expect(await screen.findByRole("button", { name: "Mark pickup complete" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark pickup complete" }));

    expect(api.completeClaim).toHaveBeenCalledWith("claim-1");
    expect(await screen.findByText("Pickup marked complete.")).toBeInTheDocument();
  });

  test("returns an owner to the immediately previous claim page", async () => {
    api.getListing.mockResolvedValue(listing);
    api.getListingClaims
      .mockResolvedValueOnce({
        claims: [{ ...pendingClaim, id: "claim-1", message: "Page one" }],
        pagination: { hasMore: true, nextCursor: "claim-page-2" },
      })
      .mockResolvedValueOnce({
        claims: [{ ...pendingClaim, id: "claim-2", message: "Page two" }],
        pagination: { hasMore: true, nextCursor: "claim-page-3" },
      })
      .mockResolvedValueOnce({
        claims: [{ ...pendingClaim, id: "claim-3", message: "Page three" }],
        pagination: { hasMore: false, nextCursor: null },
      })
      .mockResolvedValueOnce({
        claims: [{ ...pendingClaim, id: "claim-2", message: "Page two" }],
        pagination: { hasMore: false, nextCursor: null },
      });
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText("Page one")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More requests" }));
    expect(await screen.findByText("Page two")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More requests" }));
    expect(await screen.findByText("Page three")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous requests" }));
    expect(await screen.findByText("Page two")).toBeInTheDocument();

    expect(api.getListingClaims).toHaveBeenLastCalledWith("listing-1", {
      limit: 24,
      cursor: "claim-page-2",
    });
  });

  test("lets a signed-in neighbor request food and report a listing", async () => {
    mockUseAuth.mockReturnValue({ user: { id: "claimant-1", role: "user" } });
    api.getListing.mockResolvedValue({ ...listing, isOwner: false, pickupInstructions: undefined });
    api.getMyClaims
      .mockResolvedValueOnce({ claims: [], pagination: { hasMore: false, nextCursor: null } })
      .mockResolvedValue({ claims: [{ ...pendingClaim, listing: { id: "listing-1" } }], pagination: { hasMore: false, nextCursor: null } });
    api.createClaim.mockResolvedValue({ noticeSent: true });
    api.createReport.mockResolvedValue({ report: { status: "open" } });
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByRole("heading", { name: "Fresh bread" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Note for the donor (optional)"), "Can collect at 5pm");
    await user.click(screen.getByRole("button", { name: "Send claim request" }));
    expect(api.createClaim).toHaveBeenCalledWith("listing-1", "Can collect at 5pm");
    expect(await screen.findByText("Your request was sent to the listing owner.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Reason"), "unsafe_food");
    await user.type(screen.getByLabelText("Details (optional)"), "The packaging is damaged.");
    await user.click(screen.getByRole("button", { name: "Send report" }));

    expect(api.createReport).toHaveBeenCalledWith("listing-1", {
      reason: "unsafe_food",
      details: "The packaging is damaged.",
    });
    expect(await screen.findByText("Thank you. Your report has been sent to the moderation team.")).toBeInTheDocument();
  });

  test("shows exact pickup instructions to an accepted claimant, not a public visitor", async () => {
    mockUseAuth.mockReturnValue({ user: { id: "claimant-1", role: "user" } });
    api.getListing.mockResolvedValue({
      ...listing,
      isOwner: false,
      status: "Claimed",
    });
    api.getMyClaims.mockResolvedValue({
      claims: [{ ...pendingClaim, status: "accepted", listing: { id: "listing-1" } }],
      pagination: { hasMore: false, nextCursor: null },
    });
    const { rerender } = renderDetail();
    expect(await screen.findByText(/Exact pickup instructions: Collect from the side porch/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit listing" })).not.toBeInTheDocument();

    mockUseAuth.mockReturnValue({ user: null });
    api.getListing.mockResolvedValue({ ...listing, isOwner: false, pickupInstructions: undefined });
    rerender(
      <MemoryRouter initialEntries={["/listings/listing-1"]}>
        <Routes><Route element={<ListingDetail />} path="/listings/:id" /></Routes>
      </MemoryRouter>
    );
    await screen.findAllByRole("link", { name: "Sign in" });
    expect(screen.queryByText(/Exact pickup instructions/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Sign in" })).toHaveLength(2);
  });

  test("edits and deletes only an owned listing and shows API errors", async () => {
    api.getListing.mockResolvedValue(listing);
    api.updateListing.mockRejectedValue(new Error("Pickup location is invalid"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderDetail();
    await screen.findByRole("heading", { name: "Fresh bread" });
    await user.click(screen.getByRole("button", { name: "Edit listing" }));
    await user.clear(screen.getByLabelText("Food title"));
    await user.type(screen.getByLabelText("Food title"), "Garden bread");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Pickup location is invalid");
    expect(api.updateListing).toHaveBeenCalledWith("listing-1", expect.objectContaining({
      title: "Garden bread",
      status: "Available",
    }));

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    api.deleteListing.mockResolvedValue({ message: "Listing deleted" });
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(api.deleteListing).toHaveBeenCalledWith("listing-1");
    expect(await screen.findByRole("heading", { name: "Browse food" })).toBeInTheDocument();
  });

  test("shows an API error when the listing cannot be loaded", async () => {
    api.getListing.mockRejectedValue(new Error("Listing not found"));
    renderDetail();

    expect(await screen.findByRole("alert")).toHaveTextContent("Listing not found");
  });
});
