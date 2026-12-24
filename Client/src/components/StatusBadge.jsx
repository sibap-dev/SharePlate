const STATUS_CLASS = {
  Available: "status-available",
  Claimed: "status-claimed",
  PickedUp: "status-pickedup",
};

const STATUS_LABEL = {
  Available: "Available",
  Claimed: "Claimed",
  PickedUp: "Picked up",
};

export default function StatusBadge({ status }) {
  return (
    <span className={`status-badge ${STATUS_CLASS[status] || "status-pickedup"}`}>
      <span aria-hidden="true">●</span>
      {STATUS_LABEL[status] || status}
    </span>
  );
}
