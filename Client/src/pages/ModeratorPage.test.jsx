import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../api.js";
import ModeratorPage from "./ModeratorPage.jsx";

vi.mock("../api.js", () => ({
  api: {
    getModerationReports: vi.fn(),
    updateReportStatus: vi.fn(),
    setListingVisibility: vi.fn(),
  },
}));

afterEach(cleanup);

const report = {
  id: "report-1",
  reason: "unsafe_food",
  details: "The packaging looks damaged.",
  listing: {
    id: "listing-1",
    title: "Fresh bread",
    category: "Bakery",
    pickupArea: "North neighborhood",
    status: "Available",
    isPublic: true,
  },
  reporter: { displayName: "Local Neighbor" },
};

describe("ModeratorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getModerationReports.mockResolvedValue({
      reports: [report],
      pagination: { hasMore: false, nextCursor: null },
    });
    api.setListingVisibility.mockResolvedValue({});
    api.updateReportStatus.mockResolvedValue({});
  });

  test("lets moderators hide and restore listings and resolve reports", async () => {
    api.getModerationReports
      .mockResolvedValueOnce({
        reports: [report],
        pagination: { hasMore: false, nextCursor: null },
      })
      .mockResolvedValueOnce({ reports: [], pagination: { hasMore: false, nextCursor: null } });
    const user = userEvent.setup();
    render(<ModeratorPage />);

    expect(await screen.findByRole("heading", { name: "Moderation queue" })).toBeInTheDocument();
    expect(screen.getByText("The packaging looks damaged.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide listing" }));
    expect(api.setListingVisibility).toHaveBeenCalledWith("listing-1", false);
    await user.click(await screen.findByRole("button", { name: "Restore listing" }));
    expect(api.setListingVisibility).toHaveBeenLastCalledWith("listing-1", true);
    await user.click(screen.getByRole("button", { name: "Resolve" }));

    expect(api.updateReportStatus).toHaveBeenCalledWith("report-1", "resolved");
    expect(await screen.findByRole("heading", { name: "No open reports" })).toBeInTheDocument();
  });

  test("shows an empty state and API errors", async () => {
    api.getModerationReports.mockResolvedValueOnce({ reports: [], pagination: { hasMore: false } });
    render(<ModeratorPage />);
    expect(await screen.findByRole("heading", { name: "No open reports" })).toBeInTheDocument();

    cleanup();
    api.getModerationReports.mockRejectedValueOnce(new Error("Queue unavailable"));
    render(<ModeratorPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Queue unavailable");
  });

  test("returns to the immediately previous report page", async () => {
    api.getModerationReports
      .mockResolvedValueOnce({
        reports: [report],
        pagination: { hasMore: true, nextCursor: "report-page-2" },
      })
      .mockResolvedValueOnce({
        reports: [{ ...report, id: "report-2", listing: { ...report.listing, title: "Ripe apples" } }],
        pagination: { hasMore: true, nextCursor: "report-page-3" },
      })
      .mockResolvedValueOnce({
        reports: [{ ...report, id: "report-3", listing: { ...report.listing, title: "Local greens" } }],
        pagination: { hasMore: false, nextCursor: null },
      })
      .mockResolvedValueOnce({
        reports: [{ ...report, id: "report-2", listing: { ...report.listing, title: "Ripe apples" } }],
        pagination: { hasMore: false, nextCursor: null },
      });
    const user = userEvent.setup();
    render(<ModeratorPage />);

    expect(await screen.findByRole("heading", { name: "Fresh bread" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "Ripe apples" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "Local greens" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("heading", { name: "Ripe apples" })).toBeInTheDocument();
    expect(api.getModerationReports).toHaveBeenLastCalledWith({
      status: "open",
      limit: 24,
      cursor: "report-page-2",
    });
  });
});
