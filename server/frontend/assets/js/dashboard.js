// dashboard.js - state manager for the Buyer and Developer dashboards.
import { api } from './api.js';
import { requireAuth, signOut } from './auth.js';

const BUCKET_NAME = 'property_image';
const MAX_MEDIA_BYTES = 30 * 1024 * 1024; // 30 MB bucket limit

const $ = (id) => document.getElementById(id);

function el(tag, { className, text, attrs } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  children.forEach((c) => node.appendChild(c));
  return node;
}

const ICONS = {
  check: '<path d="M5 12l5 5L20 7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'dash-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}

const formatKES = (n) => 'KES ' + Number(n || 0).toLocaleString('en-KE');
const prettify = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const isMediaUrl = (u) => /^(https?:\/\/|\/)/i.test(String(u || '').trim());
const isVideoMediaUrl = (u) => /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(String(u || '').trim());
const clampPercent = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function sanitizeFileName(name) {
  return String(name || 'media')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-');
}

// Uploads an image or video file to Supabase Storage bucket `property_image` and returns its public URL
async function uploadPropertyMedia(file, userId) {
  if (!file) return null;

  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  if (!isImage && !isVideo) {
    throw new Error('Please choose a valid image or video file.');
  }
  if (file.size > MAX_MEDIA_BYTES) {
    throw new Error('File must be 30 MB or smaller.');
  }

  const client = window.supabaseClient || globalThis.supabaseClient;
  if (!client?.storage) {
    throw new Error('Storage client is not initialized.');
  }

  const filePath = `${userId || 'user'}/${Date.now()}-${sanitizeFileName(file.name)}`;
  const { error: uploadError } = await client.storage
    .from(BUCKET_NAME)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });

  if (uploadError) {
    throw new Error(`Upload failed: ${uploadError.message}`);
  }

  const { data } = client.storage.from(BUCKET_NAME).getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Could not resolve public URL from storage bucket.');
  }
  return data.publicUrl;
}

function setState(box, kind, message) {
  box.replaceChildren(el('div', { className: `dash-state${kind === 'error' ? ' is-error' : ''}`, text: message }));
}

function progressBar(percent) {
  const bar = el('span');
  bar.style.width = `${percent}%`;
  return el('div', { className: 'dash-bar', attrs: { role: 'progressbar', 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100 } }, [bar]);
}

async function startPage(role) {
  const user = await requireAuth(role);
  if (!user) return null;
  const name = user.user_metadata?.full_name || user.email;
  $('who-name').textContent = name;
  $('who-email').textContent = user.email;
  $('avatar').textContent = initials(name);
  $('today').textContent = new Date().toLocaleDateString('en-KE', { month: 'long', year: 'numeric' }).toUpperCase();
  $('logout').addEventListener('click', signOut);
  return user;
}

// ---------- Buyer dashboard ----------
function purchaseSteps(p) {
  const paid = p.payment_status === 'completed';
  const percent = clampPercent(p.completion_percentage);
  const choices = (p.customizations || []).length;

  const base = [
    { title: 'Booking fee', done: paid,
      note: paid ? (formatDate(p.booked_at) || 'Paid') : p.payment_status === 'failed' ? 'Payment failed' : 'Waiting for M-Pesa' },
    { title: 'Customizations', done: choices > 0,
      note: choices ? `${choices} choice${choices === 1 ? '' : 's'} saved` : 'Not chosen yet' },
    { title: 'Final construction', done: percent >= 100,
      note: percent >= 100 ? 'Complete' : `In progress (${percent}%)` },
    { title: 'Handover', done: false, key: true,
      note: percent >= 100 ? 'Ready soon' : 'Pending' },
  ];
  let allBefore = true;
  base.forEach((s) => { s.done = allBefore && s.done; allBefore = s.done; });
  const activeIndex = base.findIndex((s) => !s.done);
  base.forEach((s, i) => { s.state = s.done ? 'is-done' : i === activeIndex ? 'is-active' : ''; });
  return base;
}

function renderPurchase(p, index) {
  const steps = el('ol', { className: 'dash-steps' }, purchaseSteps(p).map((s) => {
    const dot = el('span', { className: 'dash-dot' });
    if (s.done) dot.appendChild(icon('check'));
    else if (s.state === 'is-active') dot.appendChild(el('i'));
    else dot.appendChild(icon(s.key ? 'key' : 'check'));
    return el('li', { className: `dash-step ${s.state}` }, [dot, el('b', { text: s.title }), el('small', { text: s.note })]);
  }));

  const card = el('article', { className: 'dash-panel' }, [
    el('div', { className: 'dash-purchase-top' }, [
      el('div', {}, [
        el('div', { className: 'dash-eyebrow', text: index === 0 ? 'Active purchase' : 'Purchase' }),
        el('h2', { text: p.property_title }),
        el('p', { className: 'dash-muted', text: p.location || '' }),
      ]),
      el('a', { className: 'btn btn-soft btn-sm', text: 'View Property Details',
        attrs: { href: `property-detail.html?id=${encodeURIComponent(p.property_id)}` } }),
    ]),
    steps,
  ]);

  const custom = p.customizations || [];
  if (custom.length) {
    card.appendChild(el('div', { className: 'dash-chips' }, custom.map((c) => {
      const extra = Number(c.price_adjustment) ? ` (+${formatKES(c.price_adjustment)})` : '';
      return el('span', { className: 'dash-chip', text: `${c.category}: ${c.name}${extra}` });
    })));
  }
  return card;
}

function docTile(iconName, title, label) {
  return el('div', { className: 'dash-doc' }, [
    el('div', { className: 'dash-doc-icon' }, [icon(iconName)]),
    el('div', {}, [el('strong', { text: title }), el('span', { text: label })]),
  ]);
}

function renderDocuments(purchases) {
  const box = $('documents');
  const tiles = [];
  purchases.forEach((p) => {
    if (p.receipt_number) tiles.push(docTile('receipt', `Booking receipt · ${p.property_title}`, `M-Pesa ${p.receipt_number} · Paid`));
    if ((p.customizations || []).length) tiles.push(docTile('sparkle', `Customization choices · ${p.property_title}`, `${p.customizations.length} saved`));
  });
  if (!tiles.length) {
    return setState(box, 'empty', 'Receipts and documents will appear here once you book a home.');
  }
  tiles.push(el('div', { className: 'dash-doc is-empty' }, [el('span', { text: 'Document uploads coming soon' })]));
  box.replaceChildren(el('div', { className: 'dash-docs' }, tiles));
}

async function initBuyerDashboard() {
  if (!(await startPage('buyer'))) return;
  const box = $('purchases');
  setState(box, 'loading', 'Loading your purchases…');
  try {
    const purchases = await api.getMyPurchases();
    if (!purchases.length) {
      box.replaceChildren(el('div', { className: 'dash-panel dash-state' }, [
        el('p', { text: 'You have no bookings yet.' }),
        el('a', { className: 'btn btn-dark', text: 'Browse homes', attrs: { href: 'catalog.html', style: 'margin-top:12px' } }),
      ]));
    } else {
      box.replaceChildren(...purchases.map(renderPurchase));
    }
    renderDocuments(purchases);
  } catch (err) {
    setState(box, 'error', err.message);
    setState($('documents'), 'empty', 'Documents will appear here once your bookings load.');
  }
}

// ---------- Developer dashboard ----------
const PROPERTY_TYPES = ['villa', 'apartment', 'townhouse', 'loft', 'maisonette', 'bungalow'];
const LISTING_STATUS = {
  available: { label: 'Available', cls: 'is-good' },
  pending: { label: 'Payment pending', cls: 'is-wait' },
  sold: { label: 'Sold', cls: '' },
};

let currentUser = null;
let listings = [];
let requests = [];
let filterText = '';
let editingId = null;

function notify(text) {
  const box = $('notice');
  box.textContent = text;
  box.classList.toggle('is-hidden', !text);
  if (text) setTimeout(() => notify(''), 5000);
}

function renderStats() {
  const total = listings.length;
  const available = listings.filter((l) => l.status === 'available').length;
  const booked = total - available;
  const avg = total ? Math.round(listings.reduce((sum, l) => sum + clampPercent(l.completion_percentage), 0) / total) : 0;
  const stat = (label, value, note) => el('div', { className: 'dash-stat' }, [
    el('div', { className: 'dash-eyebrow', text: label }),
    el('div', { className: 'dash-stat-row' }, [el('span', { className: 'dash-stat-value', text: value }), el('span', { className: 'dash-stat-note', text: note })]),
  ]);
  $('stats').replaceChildren(
    stat('Total listings', String(total), `${available} available`),
    stat('Booked or sold', String(booked), 'Payment pending or sold'),
    stat('Avg. completion rate', `${avg}%`, `Across ${total} project${total === 1 ? '' : 's'}`),
  );
}

function renderChart() {
  const box = $('chart');
  if (!listings.length) return setState(box, 'empty', 'Post a listing to see its progress here.');
  box.replaceChildren(el('div', { className: 'dash-chart' }, listings.slice(0, 8).map((l) => {
    const percent = clampPercent(l.completion_percentage);
    return el('div', { className: 'dash-chart-row' }, [el('span', { text: l.title }), progressBar(percent), el('b', { text: `${percent}%` })]);
  })));
}

function renderListings() {
  const box = $('listings');
  if (!listings.length) {
    return setState(box, 'empty', 'You have no listings yet. Click "Add New Property" to post your first home.');
  }
  const q = filterText.trim().toLowerCase();
  const shown = listings.filter((l) => !q || `${l.title} ${l.location}`.toLowerCase().includes(q));
  if (!shown.length) return setState(box, 'empty', 'No properties match your search.');

  const head = el('thead', {}, [el('tr', {}, ['Property', 'Status', 'Completion', 'Price', 'Actions'].map((h) => el('th', { text: h })))]);
  const rows = shown.map((l) => {
    const status = LISTING_STATUS[l.status] || { label: prettify(l.status), cls: '' };
    const editable = l.status === 'available';
    const percent = clampPercent(l.completion_percentage);

    const mediaBox = el('div', { className: 'dash-prop-img' });
    if (isMediaUrl(l.image_url)) {
      if (isVideoMediaUrl(l.image_url)) {
        mediaBox.appendChild(el('video', { attrs: { src: l.image_url, muted: '', playsinline: '', preload: 'metadata' } }));
      } else {
        mediaBox.appendChild(el('img', { attrs: { src: l.image_url, alt: l.title || '', loading: 'lazy' } }));
      }
    }

    const pencil = el('button', { attrs: { type: 'button', 'aria-label': 'Edit completion' } }, [icon('pencil')]);
    const completeCell = el('td', {}, [el('div', { className: 'dash-complete' }, [
      el('div', { className: 'dash-complete-top' }, [el('span', { text: `${percent}%` }), pencil]),
      progressBar(percent),
    ])]);
    pencil.disabled = !editable;
    pencil.addEventListener('click', () => editCompletion(completeCell, l));

    const editBtn = el('button', { className: 'btn btn-soft btn-sm', text: 'Edit', attrs: { type: 'button' } });
    const delBtn = el('button', { className: 'dash-icon-btn', attrs: { type: 'button', 'aria-label': `Delete ${l.title}` } }, [icon('trash')]);
    if (!editable) {
      editBtn.disabled = delBtn.disabled = true;
      editBtn.title = delBtn.title = 'Only available listings can be changed';
    }
    editBtn.addEventListener('click', () => openListingForm(l));
    delBtn.addEventListener('click', () => removeListing(l, delBtn));

    return el('tr', {}, [
      el('td', {}, [el('div', { className: 'dash-prop' }, [mediaBox, el('div', {}, [el('strong', { text: l.title }), el('span', { className: 'dash-muted', text: l.location || '' })])])]),
      el('td', {}, [el('span', { className: `dash-pill ${status.cls}`, text: status.label })]),
      completeCell,
      el('td', { text: formatKES(l.price) }),
      el('td', {}, [el('div', { className: 'dash-actions' }, [editBtn, delBtn])]),
    ]);
  });

  box.replaceChildren(el('div', { className: 'dash-table-card' }, [
    el('div', { className: 'dash-table-wrap' }, [el('table', { className: 'dash-table' }, [head, el('tbody', {}, rows)])]),
  ]));
}

function renderRequests() {
  const box = $('requests');
  $('req-count').textContent = requests.length ? String(requests.length) : '';
  $('req-count').classList.toggle('is-hidden', !requests.length);
  if (!requests.length) return setState(box, 'empty', 'No buyers have chosen finishes for your properties yet.');

  box.replaceChildren(el('div', { className: 'dash-requests' }, requests.map((r) => {
    const rawChoices = Array.isArray(r.choices)
      ? r.choices
      : (r.option_name || r.name
          ? [{
              category: r.category || 'Selection',
              name: r.option_name || r.name,
              price_adjustment: r.price_adjustment
            }]
          : []);

    const detailRows = rawChoices.map((c) => el('div', {}, [
      el('dt', { text: `${c.category || 'Option'}:` }),
      el('dd', { text: `${c.name}${Number(c.price_adjustment) ? ` (+${formatKES(c.price_adjustment)})` : ''}` }),
    ]));

    if (r.custom_notes) {
      detailRows.push(el('div', {}, [
        el('dt', { text: 'Custom notes:' }),
        el('dd', { text: r.custom_notes }),
      ]));
    }

    if (!detailRows.length) {
      detailRows.push(el('div', {}, [
        el('dt', { text: 'Details:' }),
        el('dd', { text: 'Customization submitted' }),
      ]));
    }

    return el('article', { className: 'dash-request' }, [
      el('div', { className: 'dash-request-top' }, [
        el('span', { className: 'dash-avatar', text: initials(r.buyer_name) }),
        el('div', {}, [
          el('strong', { text: r.buyer_name || 'Buyer' }),
          el('span', { className: 'dash-eyebrow', text: `${r.property_title || 'Property'} • ${r.location || r.property_location || ''}` }),
        ]),
      ]),
      el('dl', {}, detailRows),
    ]);
  })));
}

function renderAll() {
  renderStats();
  renderChart();
  renderListings();
}

function editCompletion(cell, listing) {
  const input = el('input', { attrs: { type: 'number', min: 0, max: 100, step: 1, 'aria-label': 'Completion percentage' } });
  input.value = clampPercent(listing.completion_percentage);
  cell.replaceChildren(input);
  input.focus();
  input.select();

  let finished = false;
  const finish = async (save) => {
    if (finished) return;
    finished = true;
    const value = Number(input.value);
    if (save && value !== clampPercent(listing.completion_percentage)) {
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        notify('Completion must be a whole number from 0 to 100.');
      } else {
        try {
          const updated = await api.updateListing(listing.id, { completion_percentage: value });
          listings = listings.map((l) => (l.id === listing.id ? { ...l, ...updated, id: l.id } : l));
        } catch (err) {
          notify(err.message);
        }
      }
    }
    renderAll();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
}

function showFormError(text) {
  const box = $('form-error');
  box.textContent = text;
  box.style.display = text ? 'block' : 'none';
}

function addOptionRow() {
  const row = el('div', { className: 'dash-options-row' });
  const category = el('input', { attrs: { type: 'text', placeholder: 'Category (Flooring)', 'aria-label': 'Option category', maxlength: 60 } });
  const name = el('input', { attrs: { type: 'text', placeholder: 'Name (Porcelain tiles)', 'aria-label': 'Option name', maxlength: 80 } });
  const price = el('input', { attrs: { type: 'number', placeholder: '+KES', 'aria-label': 'Price adjustment in KES', step: '1000' } });
  const remove = el('button', { className: 'btn btn-outline btn-sm', text: '×', attrs: { type: 'button', 'aria-label': 'Remove option' } });
  remove.addEventListener('click', () => row.remove());
  [category, name, price, remove].forEach((n) => row.appendChild(n));
  $('options-list').appendChild(row);
}

function openListingForm(listing = null) {
  editingId = listing ? listing.id : null;
  $('form-title').textContent = listing ? 'Edit listing' : 'Add listing';
  $('f-title').value = listing?.title || '';
  $('f-location').value = listing?.location || '';
  $('f-type').value = listing?.property_type || 'apartment';
  $('f-price').value = listing?.price ?? '';
  $('f-completion').value = listing?.completion_percentage ?? 0;
  $('f-image').value = listing?.image_url || '';
  if ($('f-image-file')) $('f-image-file').value = '';
  $('f-desc').value = listing?.description || '';

  const existingMedia = Array.isArray(listing?.media_urls) ? listing.media_urls : [];
  const extraOnly = existingMedia.filter((u) => u && u !== (listing?.image_url || ''));
  window.HomeStretchGalleryMedia?.reset(extraOnly);

  $('options-wrap').classList.toggle('is-hidden', Boolean(listing));
  $('options-list').replaceChildren();
  if (!listing) addOptionRow();
  showFormError('');
  $('listing-dialog').showModal();
}

async function readForm() {
  const file = $('f-image-file')?.files?.[0] || null;
  let mediaUrl = $('f-image').value.trim();

  const payload = {
    title: $('f-title').value.trim(),
    location: $('f-location').value.trim(),
    property_type: $('f-type').value,
    price: Number($('f-price').value),
    completion_percentage: Number($('f-completion').value),
    image_url: mediaUrl,
    description: $('f-desc').value.trim(),
  };

  if (!payload.title) return { error: 'Please enter a title.' };
  if (!payload.location) return { error: 'Please enter a location.' };
  if (!Number.isFinite(payload.price) || payload.price <= 0) return { error: 'Enter a price greater than 0.' };
  if (!Number.isInteger(payload.completion_percentage) || payload.completion_percentage < 0 || payload.completion_percentage > 100) {
    return { error: 'Completion must be a whole number from 0 to 100.' };
  }

  const galleryUrls = window.HomeStretchGalleryMedia?.getUrls() || [];
  const allUrls = [...new Set([mediaUrl, ...galleryUrls].filter(Boolean))];

  for (const url of allUrls) {
    if (!isMediaUrl(url)) {
      return { error: `Invalid media URL "${url}". URLs must start with http://, https://, or /` };
    }
  }

  if (file) {
    const uploadedUrl = await uploadPropertyMedia(file, currentUser?.id);
    payload.image_url = uploadedUrl;
    payload.media_urls = [...new Set([uploadedUrl, ...allUrls])];
  } else if (allUrls.length > 0) {
    payload.image_url = mediaUrl || allUrls[0];
    payload.media_urls = allUrls;
  }

  if (editingId === null) {
    payload.options = [...$('options-list').children].map((row) => {
      const [category, name, price] = row.querySelectorAll('input');
      return { category: category.value.trim(), name: name.value.trim(), price_adjustment: Number(price.value) || 0 };
    }).filter((o) => o.category && o.name);
  }
  return { payload };
}

async function saveListing(e) {
  e.preventDefault();
  const saveBtn = $('f-save');
  saveBtn.disabled = true;
  showFormError('');

  try {
    const { payload, error } = await readForm();
    if (error) {
      showFormError(error);
      return;
    }
    if (editingId === null) {
      const created = await api.createListing(payload);
      listings.unshift(created);
    } else {
      const updated = await api.updateListing(editingId, payload);
      listings = listings.map((l) => (l.id === editingId ? { ...l, ...updated, id: l.id } : l));
    }
    $('listing-dialog').close();
    renderAll();
  } catch (err) {
    showFormError(err.message);
  } finally {
    saveBtn.disabled = false;
  }
}

async function removeListing(listing, button) {
  if (button.dataset.armed !== '1') {
    button.dataset.armed = '1';
    button.className = 'btn btn-danger btn-sm';
    button.textContent = 'Confirm';
    setTimeout(() => { if (button.isConnected && button.dataset.armed === '1') renderListings(); }, 4000);
    return;
  }
  button.disabled = true;
  try {
    await api.deleteListing(listing.id);
    listings = listings.filter((l) => l.id !== listing.id);
  } catch (err) {
    notify(err.message);
  }
  renderAll();
}

async function initDeveloperDashboard() {
  currentUser = await startPage('developer');
  if (!currentUser) return;

  $('f-type').replaceChildren(...PROPERTY_TYPES.map((t) => el('option', { text: prettify(t), attrs: { value: t } })));
  $('add-listing').addEventListener('click', () => openListingForm());
  $('add-option').addEventListener('click', addOptionRow);
  $('listing-form').addEventListener('submit', saveListing);
  $('f-cancel').addEventListener('click', () => $('listing-dialog').close());
  $('search').addEventListener('input', (e) => { filterText = e.target.value; renderListings(); });

  setState($('listings'), 'loading', 'Loading your listings…');
  setState($('requests'), 'loading', 'Loading client selections…');

  const [mine, received] = await Promise.allSettled([api.getMyListings(), api.getClientSelections()]);

  if (mine.status === 'fulfilled') {
    listings = mine.value;
    renderAll();
  } else {
    setState($('listings'), 'error', mine.reason.message);
    setState($('chart'), 'empty', 'Progress will appear once your listings load.');
  }

  if (received.status === 'fulfilled') {
    requests = received.value;
    renderRequests();
  } else {
    setState($('requests'), 'error', received.reason.message);
  }
}

const page = document.body.dataset.page;
if (page === 'buyer') initBuyerDashboard();
if (page === 'developer') initDeveloperDashboard();