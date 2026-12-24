import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";

const PAGE_SIZE = 24;

export default function ModeratorPage() {
  const [reports, setReports] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [cursorHistory, setCursorHistory] = useState([]);
  const [pagination, setPagination] = useState({ hasMore: false, nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [busyReport, setBusyReport] = useState("");
  const [error, setError] = useState("");

  const loadReports = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError("");
    try {
      const result = await api.getModerationReports({
        status: "open",
        limit: PAGE_SIZE,
        ...(nextCursor ? { cursor: nextCursor } : {}),
      });
      setReports(result.reports);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  async function reviewReport(reportId, status) {
    setBusyReport(reportId);
    setError("");
    try {
      await api.updateReportStatus(reportId, status);
      await loadReports(cursor);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyReport("");
    }
  }

  async function changeVisibility(report) {
    if (!report.listing) return;
    setBusyReport(report.id);
    setError("");
    try {
      await api.setListingVisibility(report.listing.id, !report.listing.isPublic);
      setReports((current) => current.map((item) => item.id === report.id
        ? { ...item, listing: { ...item.listing, isPublic: !item.listing.isPublic } }
        : item));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyReport("");
    }
  }

  function goToPage(nextCursor) {
    setCursorHistory((history) => [...history, cursor]);
    setCursor(nextCursor);
    loadReports(nextCursor);
  }

  function goToPreviousPage() {
    const previous = cursorHistory.slice(0, -1);
    const previousCursor = cursorHistory.at(-1) ?? null;
    setCursorHistory(previous);
    setCursor(previousCursor);
    loadReports(previousCursor);
  }

  return (
    <section className="page-container">
      <span className="eyebrow">Community safety</span>
      <h1 className="page-title">Moderation queue</h1>
      <p className="page-description">Review reports, hide unsafe listings, and resolve follow-up.</p>
      {error && <div className="error-message" role="alert">{error}</div>}
      {loading && <div className="info-message" role="status">Loading reports…</div>}
      {!loading && !error && reports.length === 0 && (
        <div className="empty-state"><h2>No open reports</h2><p>New community reports will appear here.</p></div>
      )}
      {!loading && !error && reports.length > 0 && (
        <>
          <div className="moderation-list">
            {reports.map((report) => (
              <article className="moderation-card" key={report.id}>
                <div className="claim-heading">
                  <div>
                    <h2 className="claim-title">{report.listing?.title || "Listing no longer available"}</h2>
                    {report.listing && (
                      <p className="claim-meta">
                        {report.listing.category} · {report.listing.pickupArea} · {report.listing.status}
                      </p>
                    )}
                  </div>
                  <span className="category-tag">{report.reason.replaceAll("_", " ")}</span>
                </div>
                <p className="claim-meta">Reported by {report.reporter?.displayName || "former member"}</p>
                {report.details && <p className="claim-message">{report.details}</p>}
                <div className="detail-actions">
                  {report.listing && (
                    <button
                      className="button button-secondary"
                      disabled={busyReport === report.id}
                      onClick={() => changeVisibility(report)}
                      type="button"
                    >
                      {report.listing.isPublic ? "Hide listing" : "Restore listing"}
                    </button>
                  )}
                  <button
                    className="button"
                    disabled={busyReport === report.id}
                    onClick={() => reviewReport(report.id, "resolved")}
                    type="button"
                  >
                    Resolve
                  </button>
                  <button
                    className="button button-secondary"
                    disabled={busyReport === report.id}
                    onClick={() => reviewReport(report.id, "dismissed")}
                    type="button"
                  >
                    Dismiss
                  </button>
                </div>
              </article>
            ))}
          </div>
          {(pagination.hasMore || cursorHistory.length > 0) && (
            <nav aria-label="Report pages" className="pagination">
              <button
                className="button button-secondary"
                disabled={!cursorHistory.length || loading}
                onClick={goToPreviousPage}
                type="button"
              >
                Previous
              </button>
              <span aria-live="polite">Page {cursorHistory.length + 1}</span>
              <button
                className="button button-secondary"
                disabled={!pagination.hasMore || loading}
                onClick={() => goToPage(pagination.nextCursor)}
                type="button"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
