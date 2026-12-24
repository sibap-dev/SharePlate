import { useEffect, useState } from "react";
import { api } from "../api.js";

const initialForm = {
  title: "",
  description: "",
  category: "",
  quantity: "1",
  pickupArea: "",
  pickupInstructions: "",
  availableUntil: "",
};

function toLocalDateTime(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default function ListingForm({ initialListing, onCancel, onSaved }) {
  const [pickupAreas, setPickupAreas] = useState([]);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [form, setForm] = useState(() => initialListing
    ? {
      title: initialListing.title,
      description: initialListing.description,
      category: initialListing.category,
      quantity: String(initialListing.quantity),
      pickupArea: initialListing.pickupArea,
      pickupInstructions: initialListing.pickupInstructions || "",
      availableUntil: toLocalDateTime(new Date(initialListing.availableUntil)),
    }
    : { ...initialForm, availableUntil: toLocalDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)) });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getPickupAreas()
      .then(setPickupAreas)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoadingAreas(false));
  }, []);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const payload = {
      ...form,
      quantity: Number(form.quantity),
      availableUntil: new Date(form.availableUntil).toISOString(),
    };

    try {
      if (initialListing) {
        await api.updateListing(initialListing._id, { ...payload, status: initialListing.status });
      } else {
        await api.createListing(payload);
      }
      await onSaved();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onCancel();
    }}>
      <section aria-labelledby="listing-form-title" aria-modal="true" className="modal" role="dialog">
        <div className="modal-heading">
          <div>
            <h2 id="listing-form-title">{initialListing ? "Edit your listing" : "Share some food"}</h2>
            <p>Let neighbors know what is available and when to pick it up.</p>
          </div>
          <button aria-label="Close form" className="icon-button" disabled={saving} onClick={onCancel} type="button">×</button>
        </div>

        {error && <div className="error-message" role="alert">{error}</div>}
        <form className="form-grid" onSubmit={submit}>
          <div className="field-control form-span">
            <label htmlFor="listing-title">Food title</label>
            <input autoFocus className="input" id="listing-title" maxLength="120" name="title" onChange={updateField} required value={form.title} />
          </div>
          <div className="field-control">
            <label htmlFor="listing-category">Category</label>
            <input className="input" id="listing-category" maxLength="60" name="category" onChange={updateField} placeholder="Bakery, produce…" required value={form.category} />
          </div>
          <div className="field-control">
            <label htmlFor="listing-quantity">Quantity</label>
            <input className="input" id="listing-quantity" min="1" name="quantity" onChange={updateField} required type="number" value={form.quantity} />
          </div>
          <div className="field-control form-span">
            <label htmlFor="listing-description">Description</label>
            <textarea className="textarea" id="listing-description" maxLength="2000" name="description" onChange={updateField} required value={form.description} />
          </div>
          <div className="field-control form-span">
            <label htmlFor="listing-area">Pickup area (shown publicly)</label>
            <select className="select" disabled={loadingAreas} id="listing-area" name="pickupArea" onChange={updateField} required value={form.pickupArea}>
              <option value="">{loadingAreas ? "Loading areas…" : "Choose a neighborhood"}</option>
              {pickupAreas.map((area) => <option key={area} value={area}>{area}</option>)}
            </select>
          </div>
          <div className="field-control form-span">
            <label htmlFor="listing-instructions">Exact pickup instructions (private)</label>
            <textarea className="textarea" id="listing-instructions" maxLength="200" name="pickupInstructions" onChange={updateField} placeholder="Exact address or meeting instructions, shared only with you and an accepted claimant" required value={form.pickupInstructions} />
          </div>
          <div className="field-control form-span">
            <label htmlFor="listing-until">Available until</label>
            <input className="input" id="listing-until" min={toLocalDateTime(new Date(Date.now() + 60000))} name="availableUntil" onChange={updateField} required type="datetime-local" value={form.availableUntil} />
          </div>
          <div className="form-actions form-span">
            <button className="button button-secondary" disabled={saving} onClick={onCancel} type="button">Cancel</button>
            <button className="button" disabled={saving || loadingAreas || pickupAreas.length === 0} type="submit">{saving ? "Saving…" : initialListing ? "Save changes" : "Post listing"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
