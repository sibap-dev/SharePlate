import StatusBadge from "./StatusBadge.jsx";

export default function ListingCard({ listing }) {
  return (
    <article className="listing-card">
      <div aria-hidden="true" className="card-art">🥗</div>
      <div className="card-body">
        <div className="card-topline">
          <h2 className="card-title">{listing.title}</h2>
          <span className="category-tag">{listing.category}</span>
        </div>
        <p className="card-description">{listing.description}</p>
        <div className="card-meta">
          <div className="meta-row"><span aria-hidden="true">◉</span> {listing.quantity} available</div>
          <div className="meta-row"><span aria-hidden="true">⌖</span> {listing.pickupArea}</div>
          <StatusBadge status={listing.status} />
        </div>
        <span aria-hidden="true" className="card-link">View listing →</span>
      </div>
    </article>
  );
}
