const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api")
  .replace(/\/+$/, "");
let csrfToken = null;

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Unable to reach SharePlate. Check that the API is running.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

function queryString(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const encoded = query.toString();
  return encoded ? `?${encoded}` : "";
}

export const api = {
  async getPickupAreas() {
    const data = await request("/listings/areas");
    return data.areas;
  },
  async getCurrentUser() {
    const data = await request("/auth/me");
    csrfToken = data.csrfToken;
    return data.user;
  },
  async registerAccount(account) {
    return request("/auth/register", {
      method: "POST",
      body: JSON.stringify(account),
    });
  },
  async login(credentials) {
    const data = await request("/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials),
    });
    csrfToken = data.csrfToken;
    return data;
  },
  async logout() {
    const result = await request("/auth/logout", { method: "POST" });
    csrfToken = null;
    return result;
  },
  requestPasswordReset(email) {
    return request("/auth/request-password-reset", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
  async resetPassword(token, password) {
    const result = await request("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
    csrfToken = null;
    return result;
  },
  async deleteAccount() {
    const result = await request("/auth/account", { method: "DELETE" });
    csrfToken = null;
    return result;
  },
  async listListings(filters) {
    return request(`/listings${queryString(filters)}`);
  },
  async getListing(id) {
    const data = await request(`/listings/${encodeURIComponent(id)}`);
    return data.listing;
  },
  async createListing(listing) {
    const data = await request("/listings", {
      method: "POST",
      body: JSON.stringify(listing),
    });
    return data.listing;
  },
  async updateListing(id, listing) {
    const data = await request(`/listings/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(listing),
    });
    return data.listing;
  },
  deleteListing(id) {
    return request(`/listings/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  createClaim(listingId, message = "") {
    return request(`/claims/listings/${encodeURIComponent(listingId)}`, {
      method: "POST",
      body: JSON.stringify({ message }),
    });
  },
  getMyClaims(filters) {
    return request(`/claims/mine${queryString(filters)}`);
  },
  getListingClaims(listingId, filters) {
    return request(`/claims/listings/${encodeURIComponent(listingId)}${queryString(filters)}`);
  },
  reviewClaim(id, status) {
    return request(`/claims/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  },
  completeClaim(id) {
    return request(`/claims/${encodeURIComponent(id)}/complete`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },
  createReport(listingId, report) {
    return request(`/reports/listings/${encodeURIComponent(listingId)}`, {
      method: "POST",
      body: JSON.stringify(report),
    });
  },
  getModerationReports(filters) {
    return request(`/moderation/reports${queryString(filters)}`);
  },
  updateReportStatus(id, status) {
    return request(`/moderation/reports/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  },
  setListingVisibility(id, isPublic) {
    return request(`/moderation/listings/${encodeURIComponent(id)}/visibility`, {
      method: "PATCH",
      body: JSON.stringify({ isPublic }),
    });
  },
};
