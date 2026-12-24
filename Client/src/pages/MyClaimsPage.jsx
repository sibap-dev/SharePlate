import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import StatusBadge from "../components/StatusBadge.jsx";

const PAGE_SIZE = 24;

export default function MyClaimsPage() {
  const [claims, setClaims] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [cursorHistory, setCursorHistory] = useState([]);
  const [pagination, setPagination] = useState({ hasMore: false, nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.getMyClaims({
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    })
      .then((result) => {
        if (active) {
          setClaims(result.claims);
          setPagination(result.pagination);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cursor]);

  return (
    <section className="page-container">
      <span className="eyebrow">Your requests</span>
      <h1 className="page-title">My claims</h1>
      <p className="page-description">Follow your requests and find pickup details for accepted claims.</p>
      {loading && <div className="info-message" role="status">Loading your claims…</div>}
      {error && <div className="error-message" role="alert">{error}</div>}
      {!loading && !error && claims.length === 0 && (
        <div className="empty-state">
          <h2>No claim requests yet</h2>
          <p>Browse local listings to request food from a neighbor.</p>
          <Link className="button" to="/">Browse food</Link>
        </div>
      )}
      {!loading && !error && claims.length > 0 && (
        <>
          <div className="claim-list">
            {claims.map((claim) => (
              <article className="claim-card" key={claim.id}>
                <div className="claim-heading">
                  <div>
                    {claim.listing ? (
                      <Link className="claim-title" to={`/listings/${claim.listing.id}`}>
                        {claim.listing.title}
                      </Link>
                    ) : <h2 className="claim-title">Listing no longer available</h2>}
                    {claim.listing && <p className="claim-meta">{claim.listing.category} · {claim.listing.pickupArea}</p>}
                  </div>
                  <span className={`claim-status claim-status-${claim.status}`}>{claim.status}</span>
                </div>
                {claim.message && <p className="claim-message">Your note: {claim.message}</p>}
                {["accepted", "completed"].includes(claim.status) && claim.listing?.pickupInstructions && (
                  <div className="private-pickup" role="status">
                    <strong>Private pickup instructions</strong>
                    <p>{claim.listing.pickupInstructions}</p>
                  </div>
                )}
                {claim.listing && <StatusBadge status={claim.listing.status} />}
              </article>
            ))}
          </div>
          {(pagination.hasMore || cursorHistory.length > 0) && (
            <nav aria-label="Claim pages" className="pagination">
              <button
                className="button button-secondary"
                disabled={!cursorHistory.length || loading}
                onClick={() => {
                  const previous = cursorHistory.slice(0, -1);
                  setCursorHistory(previous);
                  setCursor(cursorHistory.at(-1) ?? null);
                }}
                type="button"
              >
                Previous
              </button>
              <span aria-live="polite">Page {cursorHistory.length + 1}</span>
              <button
                className="button button-secondary"
                disabled={!pagination.hasMore || loading}
                onClick={() => {
                  setCursorHistory((history) => [...history, cursor]);
                  setCursor(pagination.nextCursor);
                }}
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
