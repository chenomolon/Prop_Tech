// Property catalog: show cards, search and filter
// Used by index.html (hero search + trending row) and catalog.html (full list)

const defaultImages = {
  villa: "assets/Images/villa.jpg",
  apartment: "assets/Images/aptblck.jpg",
  townhouse: "assets/Images/twnhse.jpg",
  loft: "assets/Images/loft.jpg",
  maisonette: "assets/Images/msnt.jpg",
  bungalow: "assets/Images/bnglw.jpg"
};

// ---------- 1. FALLBACK DATA ----------
let properties = [
  { id: 1, name: "Karen Hills Villa", location: "Karen, Nairobi", type: "villa", price: 65000000, completion: 85, image: "assets/Images/villa.jpg", media: ["assets/Images/villa.jpg"] },
  { id: 2, name: "Westlands Skyline", location: "Westlands, Nairobi", type: "apartment", price: 18500000, completion: 85, image: "assets/Images/aptblck.jpg", media: ["assets/Images/aptblck.jpg"] },
  { id: 3, name: "Runda Oasis Villa", location: "Runda, Nairobi", type: "villa", price: 85000000, completion: 92, image: "assets/Images/villa2.jpg", media: ["assets/Images/villa2.jpg"] },
  { id: 4, name: "Kilimani Azure Residences", location: "Kilimani, Nairobi", type: "apartment", price: 14500000, completion: 78, image: "assets/Images/aptblck2.jpg", media: ["assets/Images/aptblck2.jpg"] },
  { id: 5, name: "Lavington Garden Loft", location: "Lavington, Nairobi", type: "loft", price: 22000000, completion: 81, image: "assets/Images/loft.jpg", media: ["assets/Images/loft.jpg"] },
  { id: 6, name: "Syokimau Maple Townhouse", location: "Syokimau, Machakos", type: "townhouse", price: 9500000, completion: 74, image: "assets/Images/twnhse.jpg", media: ["assets/Images/twnhse.jpg"] },
  { id: 7, name: "Kileleshwa Terrace", location: "Kileleshwa, Nairobi", type: "townhouse", price: 28000000, completion: 90, image: "assets/Images/twnhse2.jpg", media: ["assets/Images/twnhse2.jpg"] },
  { id: 8, name: "Parklands Court Apartments", location: "Parklands, Nairobi", type: "apartment", price: 11500000, completion: 88, image: "assets/Images/aptblck3.jpg", media: ["assets/Images/aptblck3.jpg"] },
  { id: 9, name: "Muthaiga Heights Villa", location: "Muthaiga, Nairobi", type: "villa", price: 120000000, completion: 83, image: "assets/Images/villa3.jpg", media: ["assets/Images/villa3.jpg"] },
  { id: 10, name: "Langata Ridge Maisonette", location: "Langata, Nairobi", type: "maisonette", price: 24000000, completion: 76, image: "assets/Images/msnt.jpg", media: ["assets/Images/msnt.jpg"] },
  { id: 11, name: "Ruaka Greens Apartments", location: "Ruaka, Kiambu", type: "apartment", price: 7800000, completion: 91, image: "assets/Images/aptblck.jpg", media: ["assets/Images/aptblck.jpg"] },
  { id: 12, name: "Kitengela Acacia Bungalow", location: "Kitengela, Kajiado", type: "bungalow", price: 6500000, completion: 79, image: "assets/Images/bnglw.jpg", media: ["assets/Images/bnglw.jpg"] },
  { id: 13, name: "Athi River Sunrise Maisonette", location: "Athi River, Machakos", type: "maisonette", price: 8200000, completion: 87, image: "assets/Images/msnt.jpg", media: ["assets/Images/msnt.jpg"] },
  { id: 14, name: "Rongai Hillview Townhouse", location: "Rongai, Kajiado", type: "townhouse", price: 6900000, completion: 72, image: "assets/Images/twnhse3.jpg", media: ["assets/Images/twnhse3.jpg"] },
  { id: 15, name: "Thika Road Summit Apartments", location: "Roysambu, Nairobi", type: "apartment", price: 8900000, completion: 94, image: "assets/Images/aptblck2.jpg", media: ["assets/Images/aptblck2.jpg"] },
  { id: 16, name: "Loresho Ridge Villa", location: "Loresho, Nairobi", type: "villa", price: 55000000, completion: 80, image: "assets/Images/villa.jpg", media: ["assets/Images/villa.jpg"] }
];

const typeNames = {
  villa: "Villa",
  apartment: "Apartment",
  townhouse: "Townhouse",
  loft: "Loft",
  maisonette: "Maisonette",
  bungalow: "Bungalow"
};

const pinIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';

// ---------- 2. HELPERS ----------
function formatPrice(price) {
  return "KES " + Number(price || 0).toLocaleString("en-KE");
}

function isVideoMedia(url) {
  return typeof url === "string" && /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url.trim());
}

function escapeAttr(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function getCardMediaUrl(p) {
  if (p.image && String(p.image).trim()) return String(p.image).trim();
  if (Array.isArray(p.media) && p.media.length > 0) return String(p.media[0]).trim();
  return defaultImages[p.type] || "assets/Images/villa.jpg";
}

function renderCardMedia(url, altText) {
  const safeUrl = escapeAttr(url);
  const safeAlt = escapeAttr(altText);
  if (isVideoMedia(url)) {
    return `<video src="${safeUrl}" muted playsinline preload="metadata" aria-label="${safeAlt}"></video>`;
  }
  return `<img src="${safeUrl}" alt="${safeAlt}" loading="lazy">`;
}

function makeCard(p) {
  const mediaUrl = getCardMediaUrl(p);
  const completion = Number(p.completion) || 0;
  return `
    <article class="property-card">
      <a class="card-link" href="property-detail.html?id=${encodeURIComponent(String(p.id))}">
        <div class="card-img">${renderCardMedia(mediaUrl, p.name)}</div>
        <div class="card-body">
          <div class="card-top">
            <h3>${escapeHtml(p.name)}</h3>
            <span class="badge">${completion}% Complete</span>
          </div>
          <p class="card-loc">${pinIcon}${escapeHtml(p.location || "")}</p>
          <div class="card-foot">
            <strong>${formatPrice(p.price)}</strong>
            <span>View Details</span>
          </div>
        </div>
      </a>
    </article>
  `;
}

function fillSelect(select, firstLabel, options, selectedValue = "") {
  if (!select) return;
  const current = selectedValue || select.value;
  let html = `<option value="">${escapeHtml(firstLabel)}</option>`;
  options.forEach((o) => {
    const isSelected = current && String(current) === String(o.value) ? " selected" : "";
    html += `<option value="${escapeAttr(o.value)}"${isSelected}>${escapeHtml(o.label)}</option>`;
  });
  select.innerHTML = html;
}

function fillFilters(form, overrides = {}) {
  const locations = [];
  const types = [];

  properties.forEach((p) => {
    if (p.location && !locations.includes(p.location)) locations.push(p.location);
    if (p.type && !types.includes(p.type)) types.push(p.type);
  });

  locations.sort();
  types.sort();

  fillSelect(form.elements.location, "All locations", locations.map((l) => ({ value: l, label: l })), overrides.location);
  fillSelect(form.elements.type, "All types", types.map((t) => ({ value: t, label: typeNames[t] || t })), overrides.type);
  fillSelect(form.elements.status, "Any status", [
    { value: "70", label: "70% or more" },
    { value: "80", label: "80% or more" },
    { value: "90", label: "90% or more" }
  ], overrides.status);

  if (overrides.sort && form.elements.sort) {
    form.elements.sort.value = overrides.sort;
  }
}

// ---------- 3. HOME PAGE ----------
const heroForm = document.getElementById("hero-search");
const track = document.getElementById("trending-track");

function initHomePage() {
  if (heroForm) fillFilters(heroForm);

  if (track) {
    const topSix = [...properties].sort((a, b) => (Number(b.completion) || 0) - (Number(a.completion) || 0)).slice(0, 6);
    track.innerHTML = topSix.map(makeCard).join("");
  }
}

if (track) {
  document.getElementById("trend-prev")?.addEventListener("click", () => track.scrollBy({ left: -320, behavior: "smooth" }));
  document.getElementById("trend-next")?.addEventListener("click", () => track.scrollBy({ left: 320, behavior: "smooth" }));
}

// ---------- 4. CATALOG PAGE ----------
const filterForm = document.getElementById("filters");
const grid = document.getElementById("property-grid");
const resultCount = document.getElementById("results-count");
let urlParamsApplied = false;

function showHomes() {
  if (!filterForm || !grid) return;

  const chosenLocation = filterForm.elements.location.value;
  const chosenType = filterForm.elements.type.value;
  const chosenStatus = filterForm.elements.status.value;
  const chosenSort = filterForm.elements.sort.value;

  const list = properties.filter((p) =>
    (chosenLocation === "" || p.location === chosenLocation) &&
    (chosenType === "" || p.type === chosenType) &&
    (chosenStatus === "" || (Number(p.completion) || 0) >= Number(chosenStatus))
  );

  if (chosenSort === "price-asc") list.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
  else if (chosenSort === "price-desc") list.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
  else list.sort((a, b) => (Number(b.completion) || 0) - (Number(a.completion) || 0));

  if (resultCount) {
    resultCount.textContent = list.length === 1 ? "1 home found" : `${list.length} homes found`;
  }

  grid.innerHTML = list.length === 0
    ? `<div class="empty"><p>No homes match these filters. Try a lower completion level or a different place.</p><button type="button" class="btn btn-dark" id="clear-filters">Clear filters</button></div>`
    : list.map(makeCard).join("");
}

function initCatalogPage() {
  if (!filterForm || !grid) return;

  const overrides = {};
  if (!urlParamsApplied) {
    const params = new URLSearchParams(window.location.search);
    ["location", "type", "status", "sort"].forEach((name) => {
      const value = params.get(name);
      if (value) overrides[name] = value;
    });
    urlParamsApplied = true;
  }

  fillFilters(filterForm, overrides);
  showHomes();
}

if (filterForm && grid) {
  filterForm.addEventListener("change", showHomes);
  filterForm.addEventListener("submit", (e) => { e.preventDefault(); showHomes(); });
  grid.addEventListener("click", (e) => {
    if (e.target.id === "clear-filters") {
      filterForm.reset();
      showHomes();
    }
  });
}

// ---------- 5. LOAD FROM BACKEND API (WITH LOCAL FALLBACK) ----------
async function loadProperties() {
  initHomePage();
  initCatalogPage();

  try {
    const response = await fetch("/api/properties");
    if (!response.ok) return;

    const data = await response.json();
    if (Array.isArray(data.properties) && data.properties.length > 0) {
      properties = data.properties.map((p) => {
        const mediaList = Array.isArray(p.media_urls) && p.media_urls.length > 0
          ? p.media_urls
          : (p.image_url ? [p.image_url] : [defaultImages[p.property_type] || "assets/Images/villa.jpg"]);
        return {
          id: p.id,
          name: p.title,
          location: p.location,
          type: p.property_type || "apartment",
          price: Number(p.price) || 0,
          completion: Number(p.completion_percentage) || 0,
          image: p.image_url || mediaList[0] || defaultImages[p.property_type] || "assets/Images/villa.jpg",
          media: mediaList
        };
      });
      initHomePage();
      initCatalogPage();
    }
  } catch {
    // Offline or server not started: local fallback properties remain active
  }
}

loadProperties();