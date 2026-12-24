import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import ListingForm from "../components/ListingForm.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

const REPORT_REASONS = [
  ["unsafe_food", "Food safety concern"],
  ["inappropriate", "Inappropriate content"],
  ["spam", "Spam or misleading"],
  ["other", "Other"],
];
const CLAIM_PAGE_SIZE = 24;

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not specified";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function ListingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [listing, setListing] = useState(null);
  const [ownerClaims, setOwnerClaims] = useState([]);
  const [ownerClaimsCursor, setOwnerClaimsCursor] = useState(null);
  const [ownerClaimsHistory, setOwnerClaimsHistory] = useState([]);
  const [ownerClaimsPagination, setOwnerClaimsPagination] = useState({ hasMore: false, nextCursor: null });
  const [myClaim, setMyClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [claimMessage, setClaimMessage] = useState("");
  const [reportReason, setReportReason] = useState("unsafe_food");
  const [reportDetails, setReportDetails] = useState("");
  const [reportSubmitted, setReportSubmitted] = useState(false);

  const loadListing = useCallback(async () => {
    setError("");
    try {
      const nextListing = await api.getListing(id);
      setListing(nextListing);
      if (nextListing.isOwner) {
        const result = await api.getListingClaims(id, {
          limit: CLAIM_PAGE_SIZE,
          ...(ownerClaimsCursor ? { cursor: ownerClaimsCursor } : {}),
        });
        setOwnerClaims(result.claims);
        setOwnerClaimsPagination(result.pagination);
        setMyClaim(null);
      } else if (user) {
        const result = await api.getMyClaims({ listingId: id, limit: 1 });
        setMyClaim(result.claims.find((claim) => claim.listing?.id === id) || null);
        setOwnerClaims([]);
      } else {
        setOwnerClaims([]);
        setMyClaim(null);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [id, ownerClaimsCursor, user?.id]);

  useEffect(() => {
    setOwnerClaimsCursor(null);
    setOwnerClaimsHistory([]);
  }, [id]);

  useEffect(() => {
    setLoading(true);
    setReportSubmitted(false);
    setFeedback("");
    loadListing();
  }, [loadListing]);

  async function submitClaim(event) {
    event.preventDefault();
    setUpdating(true);
    setError("");
    setFeedback("");
    try {
      const result = await api.createClaim(id, claimMessage);
      setClaimMessage("");
      setFeedback(result.noticeSent
        ? "Your request was sent to the listing owner."
        : "Your request was saved, but the owner could not be notified by email.");
      await loadListing();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdating(false);
    }
  }

  async function reviewClaim(claimId, status) {
    setUpdating(true);
    setError("");
    setFeedback("");
    try {
      const result = await api.reviewClaim(claimId, status);
      setFeedback(result.noticeSent
        ? `Claim ${status}.`
        : `Claim ${status}, but the claimant could not be notified by email.`);
      await loadListing();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdating(false);
    }
  }

  async function completePickup(claimId) {
    setUpdating(true);
    setError("");
    setFeedback("");
    try {
      const result = await api.completeClaim(claimId);
      setFeedback(result.noticeSent
        ? "Pickup marked complete."
        : "Pickup marked complete, but the claimant could not be notified by email.");
      await loadListing();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdating(false);
    }
  }

  async function submitReport(event) {
    event.preventDefault();
    setUpdating(true);
    setError("");
    setFeedback("");
    try {
      await api.createReport(id, { reason: reportReason, details: reportDetails });
      setReportSubmitted(true);
      setFeedback("Thank you. Your report has been sent to the moderation team.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdating(false);
    }
  }

  async function deleteListing() {
    if (!window.confirm(`Delete "${listing.title}"? This cannot be undone.`)) return;
    setUpdating(true);
    setError("");
    try {
      await api.deleteListing(id);
      navigate("/");
    } catch (requestError) {
      setError(requestError.message);
      setUpdating(false);
    }
  }

  if (loading) {
    return <section className="page-container"><div className="info-message" role="status">Loading listing…</div></section>;
  }

  if (error && !listing) {
    return (
      <section className="page-container">
        <Link className="detail-back" to="/">← Back to food listings</Link>
        <div className="error-message" role="alert">{error}</div>
      </section>
    );
  }

  if (!listing) {
    return (
      <section className="page-container">
        <Link className="detail-back" to="/">← Back to food listings</Link>
        <div className="empty-state"><h1>Listing not found</h1></div>
      </section>
    );
  }

  const pendingClaims = ownerClaims.filter((claim) => claim.status === "pending");
  const acceptedClaim = ownerClaims.find((claim) => claim.status === "accepted");
  const canRequest = !listing.isOwner && user && listing.status === "Available" &&
    (!myClaim || myClaim.status === "declined");

  return (
    <section className="page-container">
      <Link className="detail-back" to="/">← Back to food listings</Link>
      <div className="detail-layout">
        <div aria-hidden="true" className="detail-art">🥗</div>
        <article className="detail-panel">
          <div className="card-topline">
            <span className="category-tag">{listing.category}</span>
            <StatusBadge status={listing.status} />
          </div>
          <h1>{listing.title}</h1>
          <p className="detail-description">{listing.description}</p>
          <div className="detail-meta">
            <div className="meta-row"><span aria-hidden="true">◉</span> {listing.quantity} available</div>
            <div className="meta-row"><span aria-hidden="true">⌖</span> Pickup area: {listing.pickupArea}</div>
            {listing.pickupInstructions && (
              <div className="meta-row private-pickup">
                <span aria-hidden="true">🔒</span> Exact pickup instructions: {listing.pickupInstructions}
              </div>
            )}
            <div className="meta-row"><span aria-hidden="true">◷</span> Available until {formatDate(listing.availableUntil)}</div>
          </div>
          {error && <div className="error-message" role="alert">{error}</div>}
          {feedback && <div className="info-message action-feedback" role="status">{feedback}</div>}

          {listing.isOwner && (
            <div className="detail-actions">
              <button className="button button-secondary" disabled={updating} onClick={() => setShowForm(true)} type="button">
                Edit listing
              </button>
              <button className="button button-danger" disabled={updating} onClick={deleteListing} type="button">
                Delete
              </button>
              {acceptedClaim && listing.status === "Claimed" && (
                <button
                  className="button"
                  disabled={updating}
                  onClick={() => completePickup(acceptedClaim.id)}
                  type="button"
                >
                  {updating ? "Updating…" : "Mark pickup complete"}
                </button>
              )}
            </div>
          )}

          {!listing.isOwner && listing.status === "Available" && !user && (
            <p className="info-message">
              <Link state={{ from: { pathname: `/listings/${id}` } }} to="/login">Sign in</Link> to request this food.
            </p>
          )}
          {canRequest && (
            <form className="action-form" onSubmit={submitClaim}>
              <h2>Request this food</h2>
              <div className="field-control">
                <label htmlFor="claim-message">Note for the donor (optional)</label>
                <textarea
                  className="textarea"
                  id="claim-message"
                  maxLength="500"
                  onChange={(event) => setClaimMessage(event.target.value)}
                  value={claimMessage}
                />
              </div>
              <button className="button" disabled={updating} type="submit">
                {updating ? "Sending…" : "Send claim request"}
              </button>
            </form>
          )}
          {myClaim && !canRequest && (
            <div className="claim-status-panel" role="status">
              Your request is <strong>{myClaim.status}</strong>.
              {myClaim.status === "accepted" && " The exact pickup instructions above are private to you and the donor."}
            </div>
          )}

          {listing.isOwner && ownerClaims.length > 0 && (
            <section aria-labelledby="claim-requests-title" className="owner-claims">
              <h2 id="claim-requests-title">Claim requests</h2>
              {ownerClaims.map((claim) => (
                <article className="owner-claim" key={claim.id}>
                  <div className="claim-heading">
                    <strong>{claim.claimant?.displayName || "Community member"}</strong>
                    <span className={`claim-status claim-status-${claim.status}`}>{claim.status}</span>
                  </div>
                  {claim.message && <p className="claim-message">{claim.message}</p>}
                  {claim.status === "pending" && (
                    <div className="detail-actions">
                      <button
                        className="button"
                        disabled={updating}
                        onClick={() => reviewClaim(claim.id, "accepted")}
                        type="button"
                      >
                        Accept
                      </button>
                      <button
                        className="button button-secondary"
                        disabled={updating}
                        onClick={() => reviewClaim(claim.id, "declined")}
                        type="button"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </article>
              ))}
              {pendingClaims.length === 0 && !acceptedClaim && (
                <p className="claim-meta">No requests are waiting for review.</p>
              )}
              {(ownerClaimsPagination.hasMore || ownerClaimsHistory.length > 0) && (
                <nav aria-label="Claim request pages" className="pagination">
                  <button
                    className="button button-secondary"
                    disabled={!ownerClaimsHistory.length || updating}
                    onClick={() => {
                      const previous = ownerClaimsHistory.slice(0, -1);
                      setOwnerClaimsHistory(previous);
                      setOwnerClaimsCursor(ownerClaimsHistory.at(-1) ?? null);
                    }}
                    type="button"
                  >
                    Previous requests
                  </button>
                  <span aria-live="polite">Page {ownerClaimsHistory.length + 1}</span>
                  <button
                    className="button button-secondary"
                    disabled={!ownerClaimsPagination.hasMore || updating}
                    onClick={() => {
                      setOwnerClaimsHistory((history) => [...history, ownerClaimsCursor]);
                      setOwnerClaimsCursor(ownerClaimsPagination.nextCursor);
                    }}
                    type="button"
                  >
                    More requests
                  </button>
                </nav>
              )}
            </section>
          )}

          {!listing.isOwner && user && !reportSubmitted && (
            <form className="action-form report-form" onSubmit={submitReport}>
              <h2>Report this listing</h2>
              <div className="field-control">
                <label htmlFor="report-reason">Reason</label>
                <select
                  className="select"
                  id="report-reason"
                  onChange={(event) => setReportReason(event.target.value)}
                  value={reportReason}
                >
                  {REPORT_REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="field-control">
                <label htmlFor="report-details">Details (optional)</label>
                <textarea
                  className="textarea"
                  id="report-details"
                  maxLength="1000"
                  onChange={(event) => setReportDetails(event.target.value)}
                  value={reportDetails}
                />
              </div>
              <button className="button button-secondary" disabled={updating} type="submit">Send report</button>
            </form>
          )}
          {!listing.isOwner && !user && (
            <p className="claim-meta">
              <Link state={{ from: { pathname: `/listings/${id}` } }} to="/login">Sign in</Link> to report a listing.
            </p>
          )}
        </article>
      </div>
      {showForm && (
        <ListingForm
          initialListing={listing}
          onCancel={() => setShowForm(false)}
          onSaved={async () => {
            setShowForm(false);
            await loadListing();
          }}
        />
      )}
    </section>
  );
}
