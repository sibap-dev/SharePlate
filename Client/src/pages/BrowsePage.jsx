import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import ListingForm from "../components/ListingForm.jsx";
import ListingCard from "../components/ListingCard.jsx";

export default function BrowsePage() {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [cursor, setCursor] = useState(null);
  const [cursorHistory, setCursorHistory] = useState([]);
  const [pagination, setPagination] = useState({ limit: 24, hasMore: false, nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    api.listListings({ search, category, status, ...(cursor ? { cursor } : {}), limit: 24 })
      .then((result) => {
        if (active) {
          setListings(result.listings);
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
  }, [search, category, status, cursor]);

  const categories = useMemo(
    () => [...new Set(listings.map((listing) => listing.category).filter(Boolean))].sort(),
    [listings]
  );

  async function handleCreated() {
    setShowForm(false);
    setSearch("");
    setCategory("");
    setStatus("");
    setCursor(null);
    setCursorHistory([]);
    try {
      setLoading(true);
      setError("");
      const result = await api.listListings({ limit: 24 });
      setListings(result.listings);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page-container">
      <div className="browse-heading">
        <div>
          <span className="eyebrow">From your neighbors</span>
          <h1 className="page-title">Good food, shared locally.</h1>
          <p className="page-description">
            Find fresh surplus food nearby, or pass along something delicious to your community.
          </p>
        </div>
        {user ? (
          <button className="button" onClick={() => setShowForm(true)} type="button">
            <span aria-hidden="true">＋</span> Share food
          </button>
        ) : <Link className="button" to="/login">Sign in to share food</Link>}
      </div>

      <div className="filter-panel">
        <div className="field-control search-field">
          <label htmlFor="listing-search">Search food</label>
          <input
            className="input"
            id="listing-search"
            onChange={(event) => { setSearch(event.target.value); setCursor(null); setCursorHistory([]); }}
            placeholder="Try bread, fruit, or a description..."
            type="search"
            value={search}
          />
        </div>
        <div className="field-control">
          <label htmlFor="category-filter">Category</label>
          <select
            className="select"
            id="category-filter"
            onChange={(event) => { setCategory(event.target.value); setCursor(null); setCursorHistory([]); }}
            value={category}
          >
            <option value="">All categories</option>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <div className="field-control">
          <label htmlFor="status-filter">Availability</label>
          <select
            className="select"
            id="status-filter"
            onChange={(event) => { setStatus(event.target.value); setCursor(null); setCursorHistory([]); }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="Available">Available</option>
            <option value="Claimed">Claimed</option>
            <option value="PickedUp">Picked up</option>
          </select>
        </div>
      </div>

      <div className="results-line" aria-live="polite">
        <span>{loading ? "Finding food..." : `${listings.length} ${listings.length === 1 ? "listing" : "listings"} on this page`}</span>
        {(search || category || status) && (
          <button
            className="card-link"
            onClick={() => {
              setSearch("");
              setCategory("");
              setStatus("");
              setCursor(null);
              setCursorHistory([]);
            }}
            type="button"
          >
            Clear filters
          </button>
        )}
      </div>

      {error && <div className="error-message" role="alert">{error}</div>}
      {loading && <div className="info-message" role="status">Loading community listings…</div>}
      {!loading && !error && listings.length === 0 && (
        <div className="empty-state">
          <div aria-hidden="true" className="empty-icon">🥬</div>
          <h2>{search || category || status ? "No matching food found" : "Be the first to share"}</h2>
          <p>{search || category || status
            ? "Try changing your search or filters."
            : "There are no food listings yet. Share a little goodness with your neighbors."}</p>
          {!search && !category && !status && user && (
            <button className="button" onClick={() => setShowForm(true)} type="button">Create a listing</button>
          )}
        </div>
      )}
      {!loading && !error && listings.length > 0 && (
        <>
          <div className="listing-grid">
            {listings.map((listing) => (
              <Link aria-label={`View ${listing.title}`} key={listing._id} to={`/listings/${listing._id}`}>
                <ListingCard listing={listing} />
              </Link>
            ))}
          </div>
          {(pagination.hasMore || cursorHistory.length > 0) && (
            <nav aria-label="Listing pages" className="pagination">
              <button
                className="button button-secondary"
                disabled={cursorHistory.length === 0 || loading}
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

      {showForm && (
        <ListingForm
          onCancel={() => setShowForm(false)}
          onSaved={handleCreated}
        />
      )}
    </section>
  );
}
