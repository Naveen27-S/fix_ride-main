/* ═══════════════════════════════════════════════════════════
   Fix_Ride - customer.js  (v4.0 - Modern GPS Map + Stable Zoom)
   ═══════════════════════════════════════════════════════════ */

let map = null, marker = null, providerMarker = null;
let statusMap = null, statusMarker = null, statusProviderMarker = null;
let activeBookingId = null, pollInterval = null;
let trackInterval = null, selectedRating = 0;
let bookingServiceType = 'mechanic'; // 'mechanic' | 'tow'
let selectedChatBookingId = null;

// ── Map State Management (prevents forced view resets) ─────
let mapUserInteracting = false;
let mapLastInteraction = 0;
let statusMapUserInteracting = false;
let statusMapLastInteraction = 0;
let statusMapInitiallyPositioned = false;

// Nearby mechanic markers on booking map
let nearbyMarkers = [];
let selectedMechanicId = null;

// Map tile layers for dark/light mode (Carto Voyager for Light, Dark Matter for Dark)
const TILE_LIGHT = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const TILE_DARK = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const TILE_ATTR_LIGHT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';
const TILE_ATTR_DARK = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';

let statusRoutePolylineGlow = null;
let statusRoutePolylineMain = null;

let mapTileLayer = null;
let statusMapTileLayer = null;

// ── Init ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth(['customer'])) return;
  loadProfile();
  initMap();
  loadBookings();
  await loadActiveBooking();
  startPolling();
  loadChatList();
  listenForThemeChanges();
});

// ── Service type selector ──────────────────────────────────
function selectServiceType(type) {
  bookingServiceType = type;
  document.getElementById('btnMechanic').classList.toggle('active', type === 'mechanic');
  document.getElementById('btnTow').classList.toggle('active', type === 'tow');

  const bookBtnEl = document.getElementById('bookBtn');
  const nearbyLabel = document.getElementById('nearbyLabel');
  const sidebarNearby = document.getElementById('nav-nearby');

  if (type === 'mechanic') {
    bookBtnEl.textContent = '🔧 Find Nearest Mechanic';
    if (nearbyLabel) nearbyLabel.textContent = '📍 Nearby Mechanics';
    if (sidebarNearby) sidebarNearby.innerHTML = '<span class="icon">📍</span> Nearby Mechanics';
  } else {
    bookBtnEl.textContent = '🚛 Find Nearest Tow';
    if (nearbyLabel) nearbyLabel.textContent = '📍 Nearby Tow Drivers';
    if (sidebarNearby) sidebarNearby.innerHTML = '<span class="icon">📍</span> Nearby Tow Drivers';
  }
  loadNearby();
}

// ── Theme-aware tiles ──────────────────────────────────────
function getCurrentTileUrl() {
  const theme = document.documentElement.getAttribute('data-theme');
  return theme === 'dark' ? TILE_DARK : TILE_LIGHT;
}
function getCurrentTileAttr() {
  const theme = document.documentElement.getAttribute('data-theme');
  return theme === 'dark' ? TILE_ATTR_DARK : TILE_ATTR_LIGHT;
}
function listenForThemeChanges() {
  // Watch for theme toggle clicks
  const observer = new MutationObserver(() => {
    updateMapTiles();
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
function updateMapTiles() {
  const tileUrl = getCurrentTileUrl();
  const tileAttr = getCurrentTileAttr();
  if (mapTileLayer) {
    mapTileLayer.setUrl(tileUrl);
    mapTileLayer.options.attribution = tileAttr;
  }
  if (statusMapTileLayer) {
    statusMapTileLayer.setUrl(tileUrl);
    statusMapTileLayer.options.attribution = tileAttr;
  }
}

// ── Map Initialization ─────────────────────────────────────
function initMap() {
  const tileUrl = getCurrentTileUrl();
  const tileAttr = getCurrentTileAttr();

  // Booking Map — disable default zoom control, enable interactions
  map = L.map('map', {
    zoomControl: false,
    scrollWheelZoom: true,
    touchZoom: true,
    doubleClickZoom: true,
    dragging: true,
    zoomAnimation: true,
    fadeAnimation: true,
    markerZoomAnimation: true
  }).setView([20.5937, 78.9629], 5);

  mapTileLayer = L.tileLayer(tileUrl, { attribution: tileAttr }).addTo(map);

  // Track user interactions on booking map
  map.on('mousedown touchstart', () => { mapUserInteracting = true; });
  map.on('mouseup touchend', () => {
    mapUserInteracting = false;
    mapLastInteraction = Date.now();
  });
  map.on('zoomstart', () => {
    // Only mark as user interaction if it didn't come from programmatic zoom
    if (!map._programmaticZoom) {
      mapUserInteracting = true;
    }
  });
  map.on('zoomend moveend', () => {
    mapUserInteracting = false;
    if (!map._programmaticZoom) {
      mapLastInteraction = Date.now();
    }
    map._programmaticZoom = false;
  });

  // Status/Tracking Map
  statusMap = L.map('statusMap', {
    zoomControl: false,
    scrollWheelZoom: true,
    touchZoom: true,
    doubleClickZoom: true,
    dragging: true,
    zoomAnimation: true,
    fadeAnimation: true,
    markerZoomAnimation: true
  }).setView([20.5937, 78.9629], 5);

  statusMapTileLayer = L.tileLayer(tileUrl, { attribution: tileAttr }).addTo(statusMap);

  // Track user interactions on status map
  statusMap.on('mousedown touchstart', () => { statusMapUserInteracting = true; });
  statusMap.on('mouseup touchend', () => {
    statusMapUserInteracting = false;
    statusMapLastInteraction = Date.now();
  });
  statusMap.on('zoomstart', () => {
    if (!statusMap._programmaticZoom) {
      statusMapUserInteracting = true;
    }
  });
  statusMap.on('zoomend moveend', () => {
    statusMapUserInteracting = false;
    if (!statusMap._programmaticZoom) {
      statusMapLastInteraction = Date.now();
    }
    statusMap._programmaticZoom = false;
  });
}

// ── Custom Zoom Controls ───────────────────────────────────
function mapZoomIn() {
  if (!map) return;
  map._programmaticZoom = true;
  map.zoomIn(1, { animate: true });
}
function mapZoomOut() {
  if (!map) return;
  map._programmaticZoom = true;
  map.zoomOut(1, { animate: true });
}
function statusMapZoomIn() {
  if (!statusMap) return;
  statusMap._programmaticZoom = true;
  statusMap.zoomIn(1, { animate: true });
}
function statusMapZoomOut() {
  if (!statusMap) return;
  statusMap._programmaticZoom = true;
  statusMap.zoomOut(1, { animate: true });
}

// ── Recenter Functions ─────────────────────────────────────
function recenterBookingMap() {
  if (!map) return;
  const lat = parseFloat(document.getElementById('customerLat').value);
  const lng = parseFloat(document.getElementById('customerLng').value);
  if (lat && lng) {
    map._programmaticZoom = true;
    map.setView([lat, lng], 15, { animate: true });
    updateMapStatus('active', `📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  } else {
    // Trigger GPS detection if no location set
    detectLocation();
  }
}

function recenterStatusMap() {
  if (!statusMap) return;
  statusMapInitiallyPositioned = false; // Force recenter on next poll
  statusMapLastInteraction = 0;
  // Trigger immediate recenter
  const id = activeBookingId || localStorage.getItem('active_booking_id');
  if (id) pollBookingStatus();
}

function recenterMapCompass(targetMap) {
  const m = (targetMap === 'status') ? statusMap : map;
  if (!m) return;
  m._programmaticZoom = true;
  m.panBy([0, 0], { animate: true });
  showToast('Orientation reset', 'info');
}

// ── Search & Autocomplete Overlay ─────────────────────────
let searchDebounceTimer = null;

function handleMapSearchInput(query) {
  const clearBtn = document.getElementById('mapSearchClear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !query);

  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

  if (!query || query.trim().length < 3) {
    hideMapSearchResults();
    return;
  }

  searchDebounceTimer = setTimeout(async () => {
    try {
      const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`);
      if (!resp.ok) return;
      const data = await resp.json();
      renderMapSearchResults(data);
    } catch (err) {
      console.warn('Geocode search error:', err);
    }
  }, 350);
}

function renderMapSearchResults(results) {
  const container = document.getElementById('mapSearchResults');
  if (!container) return;
  if (!results.length) {
    container.innerHTML = '<div class="map-search-item"><span class="item-icon">❓</span><span class="item-text">No locations found</span></div>';
    container.classList.remove('hidden');
    return;
  }
  container.innerHTML = results.map(item => `
    <div class="map-search-item" onclick="selectMapSearchResult(${item.lat}, ${item.lon}, '${item.display_name.replace(/'/g, "\\'")}')">
      <span class="item-icon">📍</span>
      <span class="item-text" title="${item.display_name}">${item.display_name}</span>
    </div>
  `).join('');
  container.classList.remove('hidden');
}

function selectMapSearchResult(lat, lng, name) {
  const latNum = parseFloat(lat);
  const lngNum = parseFloat(lng);

  document.getElementById('mapSearchInput').value = name;
  document.getElementById('customerAddress').value = name;
  document.getElementById('customerLat').value = latNum;
  document.getElementById('customerLng').value = lngNum;
  document.getElementById('locationStatus').textContent = `✅ Location set: ${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`;

  hideMapSearchResults();

  if (map) {
    map._programmaticZoom = true;
    map.setView([latNum, lngNum], 15, { animate: true });
    if (marker) {
      marker.setLatLng([latNum, lngNum]);
    } else {
      marker = L.marker([latNum, lngNum], { icon: createUserMarkerIcon() }).addTo(map).bindPopup('<strong>📍 Selected Location</strong>');
    }
    updateMapStatus('active', `📍 ${name.split(',')[0]}`);
  }
  loadNearby();
}

function showMapSearchResults() {
  const input = document.getElementById('mapSearchInput');
  if (input && input.value.trim().length >= 3) {
    handleMapSearchInput(input.value);
  }
}

function hideMapSearchResults() {
  const container = document.getElementById('mapSearchResults');
  if (container) container.classList.add('hidden');
}

function clearMapSearch() {
  const input = document.getElementById('mapSearchInput');
  if (input) input.value = '';
  const clearBtn = document.getElementById('mapSearchClear');
  if (clearBtn) clearBtn.classList.add('hidden');
  hideMapSearchResults();
}

// ── User Location Marker (custom pulsing blue dot) ────────
function createUserMarkerIcon() {
  return L.divIcon({
    html: `<div class="user-marker">
             <div class="user-marker-ring"></div>
             <div class="user-marker-dot"></div>
           </div>`,
    className: '',
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

// ── Mechanic Marker Icon (SVG Pin with Status Dot) ────────
function createMechanicMarkerIcon(emoji, isTow, isSelected, isAvailable) {
  const isOnline = isAvailable !== false;
  const statusClass = isOnline ? 'available' : 'busy';
  const pinColor = isTow ? '#6366f1' : '#f97316';
  const selectedClass = isSelected ? 'selected' : '';

  const svgHtml = `
    <div class="mechanic-pin-marker ${selectedClass}">
      <svg class="mechanic-pin-svg" viewBox="0 0 40 48">
        <path d="M20 0C8.954 0 0 8.954 0 20c0 14.545 18.2 26.963 19.124 27.587a1.5 1.5 0 0 0 1.752 0C21.8 46.963 40 34.545 40 20 40 8.954 31.046 0 20 0z" fill="${pinColor}" />
        <circle cx="20" cy="19" r="14" fill="#ffffff" />
        <text x="20" y="24" font-size="14" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
      </svg>
      <div class="mechanic-pin-status-dot ${statusClass}" title="${isOnline ? 'Available' : 'Busy'}"></div>
    </div>
  `;

  return L.divIcon({
    html: svgHtml,
    className: '',
    iconSize: [40, 48],
    iconAnchor: [20, 48],
    popupAnchor: [0, -48]
  });
}

// ── Floating Mechanic Info Card / Mobile Bottom Sheet ─────
function showMechanicInfoOverlay(m, emoji, label) {
  const overlay = document.getElementById('mechanicInfoOverlay');
  const container = document.getElementById('mechanicInfoCardContent');
  if (!overlay || !container) return;

  const name = m.user?.first_name ? `${m.user.first_name} ${m.user.last_name}` : m.user?.username || label;
  const rating = m.average_rating ? `⭐ ${parseFloat(m.average_rating).toFixed(1)}` : '⭐ New';
  const dist = m.distance_km ? `${m.distance_km} km` : 'Near you';
  const eta = m.distance_km ? `~${Math.max(3, Math.round(m.distance_km * 3))} min` : '~5 min';
  const isOnline = m.is_available !== false;
  const badgeClass = isOnline ? 'badge-online' : 'badge-offline';
  const badgeText = isOnline ? '🟢 Available' : '⚪ Busy';

  container.innerHTML = `
    <div class="mechanic-info-card">
      <div class="mechanic-info-header">
        <div class="mechanic-info-avatar">${emoji}</div>
        <div>
          <div class="mechanic-info-title">${name}</div>
          <div class="mechanic-info-subtitle">${m.skills || 'General Repairs'}</div>
          <span class="mechanic-info-badge ${badgeClass}">${badgeText}</span>
        </div>
      </div>
      <div class="mechanic-info-stats">
        <div class="mechanic-info-stat-item">
          <div class="mechanic-info-stat-val">${dist}</div>
          <div class="mechanic-info-stat-lbl">Distance</div>
        </div>
        <div class="mechanic-info-stat-item">
          <div class="mechanic-info-stat-val">${eta}</div>
          <div class="mechanic-info-stat-lbl">Est. Arrival</div>
        </div>
        <div class="mechanic-info-stat-item">
          <div class="mechanic-info-stat-val">${rating}</div>
          <div class="mechanic-info-stat-lbl">Rating</div>
        </div>
      </div>
      <button type="button" class="mechanic-info-btn" onclick="event.stopPropagation();viewProfileAndBook(${m.user?.id})">
        ⚡ Request ${label}
      </button>
    </div>
  `;
  overlay.classList.remove('hidden');
}

function closeMechanicCard() {
  const overlay = document.getElementById('mechanicInfoOverlay');
  if (overlay) overlay.classList.add('hidden');
  selectedMechanicId = null;
}

// ── Map Status Bar Updates ─────────────────────────────────
function updateMapStatus(dotState, text) {
  const dot = document.getElementById('mapStatusDot');
  const txt = document.getElementById('mapStatusText');
  if (dot) {
    dot.className = 'status-dot';
    if (dotState) dot.classList.add(dotState);
  }
  if (txt) txt.textContent = text;
}

function updateStatusMapStatus(dotState, text) {
  const dot = document.getElementById('statusMapDot');
  const txt = document.getElementById('statusMapStatusText');
  if (dot) {
    dot.className = 'status-dot';
    if (dotState) dot.classList.add(dotState);
  }
  if (txt) txt.textContent = text;
}

// ── Check if user recently interacted (10s cooldown) ──────
function isUserExploring(lastInteractionTime) {
  return (Date.now() - lastInteractionTime) < 10000;
}

// ── Detect Location ────────────────────────────────────────
function detectLocation() {
  const btn = document.getElementById('gpsBtn');
  const locBtn = document.getElementById('mapMyLocation');
  btn.textContent = '⏳ Locating...';
  btn.disabled = true;
  if (locBtn) locBtn.classList.add('locating');
  updateMapStatus('searching', 'Detecting your location...');

  if (!navigator.geolocation) {
    showToast('Geolocation not supported', 'error');
    btn.textContent = '📍 GPS'; btn.disabled = false;
    if (locBtn) locBtn.classList.remove('locating');
    updateMapStatus('', 'Geolocation not supported');
    return;
  }

  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude: lat, longitude: lng } = pos.coords;
    document.getElementById('customerLat').value = lat;
    document.getElementById('customerLng').value = lng;
    document.getElementById('locationStatus').textContent = `✅ Location detected: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;

    // Set view programmatically (won't trigger the cooldown)
    map._programmaticZoom = true;
    map.setView([lat, lng], 15, { animate: true });

    // Create or reuse user marker
    if (marker) {
      marker.setLatLng([lat, lng]);
    } else {
      marker = L.marker([lat, lng], { icon: createUserMarkerIcon() })
        .addTo(map)
        .bindPopup('<strong>📍 Your Location</strong>')
        .openPopup();
    }

    btn.textContent = '📍 GPS'; btn.disabled = false;
    if (locBtn) locBtn.classList.remove('locating');
    updateMapStatus('active', `📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    showToast('Location detected!', 'success');

    // Update status map background if it exists (programmatic, not forced)
    if (statusMap && !isUserExploring(statusMapLastInteraction)) {
      statusMap._programmaticZoom = true;
      statusMap.setView([lat, lng], 13, { animate: true });
    }

    loadNearby();
  }, () => {
    showToast('Could not get location. Please enter your address.', 'error');
    btn.textContent = '📍 GPS'; btn.disabled = false;
    if (locBtn) locBtn.classList.remove('locating');
    updateMapStatus('', 'Location unavailable – enter address');
  });
}

// ── Mechanic Popup HTML Builder ────────────────────────────
function buildMechanicPopupHTML(m, icon, label) {
  const name = m.user?.first_name ? `${m.user.first_name} ${m.user.last_name}` : m.user?.username || label;
  const rating = m.average_rating ? `⭐ ${parseFloat(m.average_rating).toFixed(1)}` : '⭐ New';
  const dist = m.distance_km ? `${m.distance_km} km` : '—';
  const eta = m.distance_km ? `~${Math.max(3, Math.round(m.distance_km * 3))} min` : '—';

  return `<div class="mechanic-map-popup">
    <div class="popup-header">
      <div class="popup-avatar">${icon}</div>
      <div>
        <div class="popup-name">${name}</div>
        <div class="popup-role">${label} · ${m.skills || 'General'}</div>
      </div>
    </div>
    <div class="popup-stats">
      <div class="popup-stat">
        <div class="popup-stat-value">${dist}</div>
        <div class="popup-stat-label">Distance</div>
      </div>
      <div class="popup-stat">
        <div class="popup-stat-value">${eta}</div>
        <div class="popup-stat-label">Est. Arrival</div>
      </div>
      <div class="popup-stat">
        <div class="popup-stat-value">${rating}</div>
        <div class="popup-stat-label">Rating</div>
      </div>
      <div class="popup-stat">
        <div class="popup-stat-value">${m.experience_years || 0}yr</div>
        <div class="popup-stat-label">Experience</div>
      </div>
    </div>
    <button class="popup-action" onclick="event.stopPropagation();showProviderProfile(${JSON.stringify(m).replace(/"/g, '&quot;')})">View Profile</button>
  </div>`;
}

// ── Booking ────────────────────────────────────────────────
async function submitBooking(e) {
  e.preventDefault();
  const lat = document.getElementById('customerLat').value;
  const lng = document.getElementById('customerLng').value;
  if (!lat || !lng) { showToast('Please detect your location first (GPS button)', 'error'); return; }

  const btn = document.getElementById('bookBtn');
  btn.disabled = true;
  btn.textContent = bookingServiceType === 'tow' ? '🔍 Finding nearest tow driver...' : '🔍 Finding nearest mechanic...';

  const payload = {
    vehicle_type: document.getElementById('vehicleType').value,
    issue_description: document.getElementById('issueDesc').value,
    customer_lat: parseFloat(lat),
    customer_lng: parseFloat(lng),
    customer_address: document.getElementById('customerAddress').value,
    service_type: bookingServiceType
  };

  const r = await apiRequest('/api/bookings/', 'POST', payload);
  if (r && r.ok) {
    const data = await r.json();
    showToast(data.message || 'Booking created!', 'success');
    activeBookingId = data.booking.id;
    localStorage.setItem('active_booking_id', activeBookingId);
    localStorage.setItem('active_booking_type', bookingServiceType);
    statusMapInitiallyPositioned = false; // Reset for fresh tracking
    updateBookingDisplay(data.booking);
    updateProviderLiveLocation(data.booking);
    loadBookings();
    showSection('status');
    document.getElementById('bookingForm').reset();
    document.getElementById('locationStatus').textContent = '';
    if (marker) { marker.remove(); marker = null; }
    clearNearbyMarkers();
    updateMapStatus('', 'Tap 📍 GPS to detect location');
  } else if (r) {
    const err = await r.json();
    showToast(JSON.stringify(err), 'error');
  }
  btn.disabled = false;
  btn.textContent = bookingServiceType === 'tow' ? '🚛 Find Nearest Tow' : '🔧 Find Nearest Mechanic';
}

// ── Polling ────────────────────────────────────────────────
function startPolling() {
  if (pollInterval) clearInterval(pollInterval);
  pollInterval = setInterval(pollBookingStatus, 1500);
}

async function pollBookingStatus() {
  const id = activeBookingId || localStorage.getItem('active_booking_id');
  if (!id) return;
  const r = await apiRequest(`/api/bookings/${id}/`);
  if (r && r.ok) {
    const booking = await r.json();
    updateBookingDisplay(booking);
    updateProviderLiveLocation(booking);
    if (['completed', 'cancelled', 'rejected'].includes(booking.status)) {
      clearInterval(pollInterval);
      clearInterval(trackInterval);
      if (providerMarker) { providerMarker.remove(); providerMarker = null; }
      if (statusRoutePolylineMain) { statusRoutePolylineMain.remove(); statusRoutePolylineMain = null; }
      if (statusRoutePolylineGlow) { statusRoutePolylineGlow.remove(); statusRoutePolylineGlow = null; }
      if (booking.status === 'completed') {
        document.getElementById('rateBtn')?.classList.remove('hidden');
        if (!localStorage.getItem('paid_' + id)) {
          openPaymentModal(booking);
        }
      } else {
        const msg = (booking.status === 'rejected') ? 'Booking was rejected by the provider' : 'Booking was cancelled';
        showToast(msg, 'info');

        document.getElementById('activeBookingBadge')?.classList.add('hidden');
        document.getElementById('activeBookingInfo').style.display = 'block';
        document.getElementById('statusTimeline').style.display = 'none';
        document.getElementById('cancelBookingArea').classList.add('hidden');
        document.getElementById('assignedMechanicCard').classList.add('hidden');
        document.getElementById('bookingStatusBadge').className = 'badge badge-pending';
        document.getElementById('bookingStatusBadge').textContent = 'No Booking';

        // Hide status map container
        const statusMapContainer = document.getElementById('statusMapContainer');
        if (statusMapContainer) statusMapContainer.style.display = 'none';
      }
    }
  }
}

async function loadActiveBooking() {
  const id = localStorage.getItem('active_booking_id');
  if (!id) return;
  activeBookingId = id;
  const r = await apiRequest(`/api/bookings/${id}/`);
  if (r && r.ok) {
    const booking = await r.json();
    updateBookingDisplay(booking);
    updateProviderLiveLocation(booking);
  }
}

// ── Live location tracking of provider (FIXED — no forced resets) ──
function updateProviderLiveLocation(booking) {
  if (!statusMap) return;
  const providerLat = booking.mechanic_lat;
  const providerLng = booking.mechanic_lng;

  // Show map container if we have any relevant info
  const containerEl = document.getElementById('statusMapContainer');
  if (containerEl) {
    containerEl.style.display = 'block';
    statusMap.invalidateSize();
  }

  // Customer marker on status map — REUSE instead of recreate
  const custLat = parseFloat(document.getElementById('customerLat')?.value || booking.customer_lat);
  const custLng = parseFloat(document.getElementById('customerLng')?.value || booking.customer_lng);

  if (custLat && custLng) {
    if (statusMarker) {
      statusMarker.setLatLng([custLat, custLng]);
    } else {
      statusMarker = L.marker([custLat, custLng], { icon: createUserMarkerIcon() })
        .addTo(statusMap)
        .bindPopup('<strong>📍 Your Location</strong>');
    }
  }

  if (!providerLat || !providerLng) {
    // If no provider yet, only set view on first positioning
    if (custLat && custLng && !statusMapInitiallyPositioned) {
      statusMap._programmaticZoom = true;
      statusMap.setView([custLat, custLng], 14, { animate: true });
      statusMapInitiallyPositioned = true;
    }
    updateStatusMapStatus('searching', 'Waiting for provider location...');
    return;
  }

  // Provider marker — REUSE instead of recreate
  const providerEmoji = (booking.service_type === 'tow') ? '🚛' : '🔧';
  const icon = L.divIcon({
    html: `<div style="font-size:1.8rem;filter:drop-shadow(0 2px 6px rgba(0,0,0,0.4));text-align:center;">${providerEmoji}</div>`,
    className: '',
    iconSize: [36, 36],
    iconAnchor: [18, 18]
  });

  if (statusProviderMarker) {
    // Just update position — no recreation!
    statusProviderMarker.setLatLng([providerLat, providerLng]);
  } else {
    statusProviderMarker = L.marker([providerLat, providerLng], { icon }).addTo(statusMap);
  }

  const name = booking.mechanic?.user?.username || (booking.service_type === 'tow' ? 'Tow Driver' : 'Mechanic');
  statusProviderMarker.bindPopup(`<strong>📍 ${name}</strong><br>Live tracking`);

  // Update status bar
  updateStatusMapStatus('active', `🔧 ${name} is ${booking.status.replace('_', ' ')}`);

  // Update Live Route Polyline between customer and provider
  if (custLat && custLng && providerLat && providerLng) {
    const routePoints = [[custLat, custLng], [providerLat, providerLng]];
    if (statusRoutePolylineMain) {
      statusRoutePolylineMain.setLatLngs(routePoints);
      if (statusRoutePolylineGlow) statusRoutePolylineGlow.setLatLngs(routePoints);
    } else {
      statusRoutePolylineGlow = L.polyline(routePoints, {
        color: '#2563eb',
        weight: 8,
        opacity: 0.3,
        lineCap: 'round'
      }).addTo(statusMap);

      statusRoutePolylineMain = L.polyline(routePoints, {
        color: '#3b82f6',
        weight: 4,
        opacity: 0.95,
        dashArray: '8, 8',
        lineCap: 'round'
      }).addTo(statusMap);
    }
  }

  // Fit bounds ONLY on first position or when user explicitly recenters
  // Never override when user is exploring the map
  if (!statusMapInitiallyPositioned) {
    if (custLat && custLng) {
      const bounds = L.latLngBounds([[providerLat, providerLng], [custLat, custLng]]);
      statusMap._programmaticZoom = true;
      statusMap.fitBounds(bounds, { padding: [50, 50], animate: true });
    } else {
      statusMap._programmaticZoom = true;
      statusMap.setView([providerLat, providerLng], 14, { animate: true });
    }
    statusMapInitiallyPositioned = true;
  }
}

let lastBookingStatus = null;

function updateBookingDisplay(booking) {
  // Focus-safe check
  const currentState = JSON.stringify({ id: booking.id, status: booking.status });
  if (currentState === lastBookingStatus) return;
  lastBookingStatus = currentState;

  const statusBadgeEl = document.getElementById('bookingStatusBadge');
  const infoEl = document.getElementById('activeBookingInfo');
  const timeline = document.getElementById('statusTimeline');
  const mechCard = document.getElementById('assignedMechanicCard');
  const activeBadge = document.getElementById('activeBookingBadge');
  const navStatus = document.getElementById('nav-status');
  const cancelArea = document.getElementById('cancelBookingArea');
  
  if (statusBadgeEl) {
    statusBadgeEl.className = `badge badge-${booking.status}`;
    statusBadgeEl.textContent = booking.status.replace('_', ' ').toUpperCase();
  }
  
  const activeStatuses = ['pending', 'accepted', 'en_route', 'arrived', 'in_progress'];
  
  if (!activeStatuses.includes(booking.status) && booking.status !== 'completed') {
    if (infoEl) infoEl.style.display = 'block';
    if (timeline) timeline.style.display = 'none';
    if (activeBadge) activeBadge.classList.add('hidden');
    if (mechCard) mechCard.classList.add('hidden');
    if (cancelArea) cancelArea.classList.add('hidden');
    
    localStorage.removeItem('active_booking_id');
    localStorage.removeItem('active_booking_type');
    activeBookingId = null;
    
    if (statusBadgeEl) {
      statusBadgeEl.className = 'badge badge-pending'; 
      statusBadgeEl.textContent = 'No Booking';
    }

    // Hide status map container
    const statusMapContainer = document.getElementById('statusMapContainer');
    if (statusMapContainer) statusMapContainer.style.display = 'none';
    return;
  }

  if (infoEl) infoEl.style.display = 'none';
  if (timeline) timeline.style.display = 'flex';
  if (activeBadge) activeBadge.classList.remove('hidden');
  if (cancelArea) cancelArea.classList.toggle('hidden', ['completed','cancelled','rejected'].includes(booking.status));

  const order = ['pending', 'accepted', 'en_route', 'arrived', 'in_progress', 'completed'];
  const currentIdx = order.indexOf(booking.status);
  order.forEach((s, i) => {
    const step = document.getElementById('step-' + s);
    if (!step) return;
    step.classList.remove('done', 'active');
    if (i < currentIdx) step.classList.add('done');
    else if (i === currentIdx) step.classList.add('active');
  });

  if (mechCard && booking.mechanic) {
    mechCard.classList.remove('hidden');
    const m = booking.mechanic;
    const name = m.user?.first_name ? `${m.user.first_name} ${m.user.last_name}` : m.user?.username || 'Provider';
    document.getElementById('mechName').textContent = name;
    document.getElementById('mechSkills').textContent = '🔧 ' + (m.skills || 'General Repair');
    const distText = (booking.distance_km !== null && booking.distance_km !== undefined) ? `📍 ${booking.distance_km} km away` : '';
    document.getElementById('mechDist').textContent = distText;
  } else if (mechCard && !booking.mechanic) {
    document.getElementById('mechName').textContent = 'Searching...';
    document.getElementById('mechSkills').textContent = 'Finding nearest provider';
    document.getElementById('mechDist').textContent = '';
  }
}

// ── Clear nearby markers ───────────────────────────────────
function clearNearbyMarkers() {
  nearbyMarkers.forEach(m => m.remove());
  nearbyMarkers = [];
  selectedMechanicId = null;
}

// ── Nearby Providers ───────────────────────────────────────
async function loadNearby() {
  const lat = document.getElementById('customerLat')?.value;
  const lng = document.getElementById('customerLng')?.value;
  if (!lat || !lng) { showToast('Detect your location first (GPS button on Book page)', 'info'); return; }

  const endpoint = bookingServiceType === 'tow'
    ? `/api/mechanics/nearby/?lat=${lat}&lng=${lng}&radius=25&role=tow`
    : `/api/mechanics/nearby/?lat=${lat}&lng=${lng}&radius=25`;

  const r = await apiRequest(endpoint, 'GET', null, false);
  if (!r || !r.ok) return;
  const data = await r.json();
  const list = document.getElementById('nearbyList');
  if (!list) return;

  const providers = data.mechanics || data.tow_operators || [];
  const emoji = bookingServiceType === 'tow' ? '🚛' : '🔧';
  const label = bookingServiceType === 'tow' ? 'Tow Driver' : 'Mechanic';
  const isTow = bookingServiceType === 'tow';

  // Clear old map markers
  clearNearbyMarkers();

  if (!providers.length) {
    list.innerHTML = `<p style="color:var(--text-muted);grid-column:1/-1;text-align:center;padding:2rem;">No ${label}s available nearby right now.</p>`;
    updateMapStatus('', `No ${label}s found nearby`);
    return;
  }

  // Update map status
  updateMapStatus('active', `${providers.length} ${label}${providers.length > 1 ? 's' : ''} nearby`);

  // Add mechanic markers to booking map
  providers.forEach(m => {
    if (m.latitude && m.longitude) {
      const isSelected = selectedMechanicId === m.user?.id;
      const markerIcon = createMechanicMarkerIcon(emoji, isTow, isSelected, m.is_available);
      const mk = L.marker([m.latitude, m.longitude], { icon: markerIcon })
        .addTo(map)
        .bindPopup(buildMechanicPopupHTML(m, emoji, label), { maxWidth: 300 });

      // On click, highlight this mechanic and reveal the floating info card overlay
      mk.on('click', () => {
        selectedMechanicId = m.user?.id;
        refreshNearbyMarkerStyles(providers, emoji, isTow, label);
        showMechanicInfoOverlay(m, emoji, label);
      });

      nearbyMarkers.push(mk);
    }
  });

  // Build the list panel
  list.innerHTML = providers.map(m => {
    const name = m.user?.first_name ? `${m.user.first_name} ${m.user.last_name}` : m.user?.username || label;
    const rating = m.average_rating ? `⭐ ${parseFloat(m.average_rating).toFixed(1)}` : '⭐ New';
    const skills = m.skills || 'General Service';
    const exp = m.experience_years ? `${m.experience_years}yr exp` : '';
    return `<div class="mechanic-card" style="cursor:pointer;" onclick="showProviderProfile(${JSON.stringify(m).replace(/"/g, '&quot;')})">
      <div class="mechanic-avatar">${emoji}</div>
      <div class="mechanic-info">
        <div class="mechanic-name">${name}</div>
        <div class="mechanic-skills">${skills} ${exp ? '·' : ''} ${exp}</div>
        <div class="mechanic-distance">📍 ${m.distance_km} km away · ${rating}</div>
        <div style="margin-top:0.5rem;">
          <button class="btn btn-primary btn-sm" onclick="event.stopPropagation();viewProfileAndBook(${m.user?.id})">View Profile & Book</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

// ── Refresh marker styles (highlight selected) ─────────────
function refreshNearbyMarkerStyles(providers, emoji, isTow, label) {
  nearbyMarkers.forEach((mk, i) => {
    if (providers[i]) {
      const isSelected = selectedMechanicId === providers[i].user?.id;
      mk.setIcon(createMechanicMarkerIcon(emoji, isTow, isSelected, providers[i].is_available));
    }
  });
}

// ── Provider profile modal ─────────────────────────────────
function showProviderProfile(m) {
  const icon = bookingServiceType === 'tow' ? '🚛' : '🔧';
  const name = m.user?.first_name ? `${m.user.first_name} ${m.user.last_name}` : m.user?.username || 'Provider';
  const rating = m.average_rating ? `${parseFloat(m.average_rating).toFixed(1)} / 5.0` : 'No ratings yet';

  const modal = document.getElementById('providerProfileModal');
  document.getElementById('providerModalContent').innerHTML = `
    <div style="text-align:center;margin-bottom:1.5rem;">
      <div style="font-size:3.5rem;margin-bottom:0.5rem;">${icon}</div>
      <div style="font-size:1.2rem;font-weight:800;">${name}</div>
      <div style="color:var(--text-muted);font-size:0.875rem;">${m.user?.email || ''}</div>
    </div>
    <div class="grid-2" style="gap:1rem;margin-bottom:1rem;">
      <div style="background:var(--input-bg);border-radius:12px;padding:1rem;">
        <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:0.25rem;">Rating</div>
        <div style="font-weight:700;color:var(--primary);">⭐ ${rating}</div>
      </div>
      <div style="background:var(--input-bg);border-radius:12px;padding:1rem;">
        <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:0.25rem;">Experience</div>
        <div style="font-weight:700;">${m.experience_years || 0} years</div>
      </div>
      <div style="background:var(--input-bg);border-radius:12px;padding:1rem;">
        <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:0.25rem;">Total Jobs</div>
        <div style="font-weight:700;">${m.total_jobs || 0}</div>
      </div>
      <div style="background:var(--input-bg);border-radius:12px;padding:1rem;">
        <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:0.25rem;">Distance</div>
        <div style="font-weight:700;">📍 ${m.distance_km} km</div>
      </div>
    </div>
    <div style="background:var(--input-bg);border-radius:12px;padding:1rem;margin-bottom:1rem;">
      <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:0.5rem;">Skills</div>
      <div style="font-weight:600;">${m.skills || 'General Service'}</div>
    </div>
    ${m.bio ? `<div style="background:var(--input-bg);border-radius:12px;padding:1rem;margin-bottom:1rem;font-size:0.875rem;color:var(--text-muted);">"${m.bio}"</div>` : ''}
    <div style="background:var(--input-bg);border-radius:12px;padding:1rem;margin-bottom:1.5rem;">
      <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:0.25rem;">Service Radius</div>
      <div style="font-weight:700;">${m.service_radius_km || 15} km</div>
    </div>
    <div style="display:flex;gap:1rem;justify-content:center;">
      <button class="btn btn-secondary btn-lg" onclick="closeProviderModal()">Close</button>
      <button class="btn btn-primary btn-lg" onclick="closeProviderModal();showSection('book');">📋 Book Now</button>
    </div>
  `;
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
}

function closeProviderModal() {
  document.getElementById('providerProfileModal').classList.add('hidden');
  document.getElementById('providerProfileModal').style.display = 'none';
}

async function viewProfileAndBook(userId) {
  showSection('book');
  showToast('Fill in the form to book this provider!', 'info');
}

// ── Universal Messenger ─────────────────────────────────────
let chatPollInterval = null;
let lastMessageCount = 0;

function stopChatPolling() {
  if (chatPollInterval) clearInterval(chatPollInterval);
  chatPollInterval = null;
}

function startChatPolling() {
  stopChatPolling();
  chatPollInterval = setInterval(loadMessages, 1500);
}

async function loadChatList() {
  const r = await apiRequest('/api/bookings/my/');
  if (!r || !r.ok) return;
  const bookings = await r.json();
  const listEl = document.getElementById('chatList');
  if (!listEl) return;
  
  const assigned = bookings.filter(b => b.mechanic);
  if (!assigned.length) {
    listEl.innerHTML = '<div style="text-align:center;padding:2rem;color:var(--text-muted);">No active conversations. Book a service first.</div>';
    return;
  }
  
  const uniqueProviders = {};
  assigned.forEach(b => {
    const pId = b.mechanic.user.id;
    if (!uniqueProviders[pId] || new Date(b.created_at) > new Date(uniqueProviders[pId].created_at)) {
      uniqueProviders[pId] = b;
    }
  });

  const chatItems = Object.values(uniqueProviders).sort((a,b) => new Date(b.created_at) - new Date(a.created_at));

  listEl.innerHTML = chatItems.map(b => {
    const isMechanic = b.service_type === 'mechanic';
    const roleLabel = isMechanic ? 'Mechanic' : 'Tow Driver';
    const icon = isMechanic ? '🔧' : '🚛';
    const pName = b.mechanic.user?.first_name || b.mechanic.user?.username || 'Provider';
    const isActive = selectedChatBookingId === b.id ? 'background:var(--input-bg);border-left:4px solid var(--primary);' : 'border-left:4px solid transparent;';
    
    return `<div style="padding:1rem; cursor:pointer; border-bottom:1px solid var(--border); transition:all 0.2s; ${isActive}" 
                 onclick="selectChat(${b.id}, '${pName.replace(/'/g, "\\'")}', '${roleLabel}', '${b.status}')">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;">
        <span style="font-weight:700;">${icon} ${pName}</span>
        ${statusBadge(b.status)}
      </div>
      <div style="font-size:0.8rem;color:var(--text-muted);">
         Booking #${b.id} · Recent: ${formatDate(b.created_at)}
      </div>
    </div>`;
  }).join('');
}

function selectChat(id, pname, role, status) {
  selectedChatBookingId = id;
  lastMessageCount = 0;
  document.getElementById('chatActiveHeader').textContent = `${pname} (${role})`;
  document.getElementById('chatActiveStatus').innerHTML = `Booking #${id} · Status: ${statusBadge(status)}`;
  
  const inp = document.getElementById('chatInput');
  const btn = document.getElementById('chatSendBtn');
  inp.disabled = false;
  btn.disabled = false;
  
  loadChatList();
  
  const container = document.getElementById('chatMessages');
  container.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:2rem;">Loading messages...</div>';
  loadMessages();
  startChatPolling();
}

async function loadMessages() {
  if (!selectedChatBookingId) return;
  
  const r = await apiRequest(`/api/bookings/${selectedChatBookingId}/messages/`);
  if (!r || !r.ok) return;
  const messages = await r.json();
  
  const container = document.getElementById('chatMessages');
  if (!container) return;

  if (messages.length === lastMessageCount && container.innerHTML.trim() !== '' && !container.innerHTML.includes('Loading messages')) return;
  lastMessageCount = messages.length;

  const myUsername = localStorage.getItem('user_name');
  const atBottom = (container.scrollHeight - container.clientHeight) <= (container.scrollTop + 20);

  if (!messages.length) {
    container.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:2rem;height:100%;display:flex;align-items:center;justify-content:center;">No messages here! Start the conversation. 👋</div>';
    return;
  }
  
  container.innerHTML = messages.map(m => {
    const isMine = m.sender_username === myUsername;
    return `<div class="chat-bubble ${isMine ? 'sent' : 'received'}">
      ${m.content}
      <div class="meta">${m.sender_username} · ${formatDate(m.timestamp)}</div>
    </div>`;
  }).join('');
  
  if (atBottom || lastMessageCount === messages.length) {
    container.scrollTop = container.scrollHeight;
  }
}

async function sendMessage() {
  if (!selectedChatBookingId) { showToast('Select a chat first.', 'info'); return; }
  const input = document.getElementById('chatInput');
  const content = input.value.trim();
  if (!content) return;
  
  input.disabled = true;
  document.getElementById('chatSendBtn').disabled = true;
  
  const r = await apiRequest(`/api/bookings/${selectedChatBookingId}/messages/`, 'POST', { content });
  if (r && r.ok) {
    input.value = '';
    await loadMessages();
  } else {
    showToast('Could not send. Try again.', 'error');
  }
  
  input.disabled = false;
  document.getElementById('chatSendBtn').disabled = false;
  input.focus();
}

// ── Cancel Booking ─────────────────────────────────────────
async function cancelBooking() {
  const id = activeBookingId || localStorage.getItem('active_booking_id');
  if (!id) return;
  if (!confirm('Cancel this booking?')) return;
  const r = await apiRequest(`/api/bookings/${id}/status/`, 'PUT', { status: 'cancelled' });
  if (r && r.ok) {
    showToast('Booking cancelled.', 'info');
    localStorage.removeItem('active_booking_id');
    localStorage.removeItem('active_booking_type');
    activeBookingId = null;
    statusMapInitiallyPositioned = false;
    if (providerMarker) { providerMarker.remove(); providerMarker = null; }
    if (statusMarker) { statusMarker.remove(); statusMarker = null; }
    if (statusProviderMarker) { statusProviderMarker.remove(); statusProviderMarker = null; }
    const statusMapContainer = document.getElementById('statusMapContainer');
    if (statusMapContainer) statusMapContainer.style.display = 'none';
    loadBookings();
    
    document.getElementById('activeBookingInfo').style.display = 'block';
    document.getElementById('statusTimeline').style.display = 'none';
    document.getElementById('cancelBookingArea')?.classList.add('hidden');
    document.getElementById('assignedMechanicCard').classList.add('hidden');
    document.getElementById('bookingStatusBadge').className = 'badge badge-pending';
    document.getElementById('bookingStatusBadge').textContent = 'No Booking';
  }
}

function trackBooking(id) {
  activeBookingId = id;
  localStorage.setItem('active_booking_id', id);
  statusMapInitiallyPositioned = false;
  showSection('status');
  pollBookingStatus();
}

// ── My Bookings ────────────────────────────────────────────
async function loadBookings() {
  const r = await apiRequest('/api/bookings/my/');
  if (!r || !r.ok) return;
  const bookings = await r.json();
  const tbody = document.getElementById('bookingsBody');
  if (!tbody) return;
  if (!bookings.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:2rem;">No bookings yet.</td></tr>';
    return;
  }
  tbody.innerHTML = bookings.map(b => {
    const mName = b.mechanic ? (b.mechanic.user?.username || '-') : '-';
    let actionBtn = '';
    if (b.status === 'completed' && !b.review) {
       actionBtn = localStorage.getItem('paid_' + b.id)
         ? `<button class="btn btn-primary btn-sm" onclick="openReviewModal(${b.id})">⭐ Review</button>`
         : `<button class="btn btn-success btn-sm" onclick="openPaymentModal({id:${b.id}, service_charge:'${b.service_charge||''}'})">💳 Pay Now</button>`;
    } else if (!['completed','cancelled','rejected'].includes(b.status)) {
       actionBtn = `<button class="btn btn-secondary btn-sm" onclick="trackBooking(${b.id})">Track</button>`;
    }

    return `<tr>
      <td>#${b.id}</td>
      <td>${b.vehicle_type}</td>
      <td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;">${b.issue_description}</td>
      <td>${statusBadge(b.status)}</td>
      <td>${mName}</td>
      <td>${formatDate(b.created_at)}</td>
      <td>${actionBtn}</td>
    </tr>`;
  }).join('');
}

// ── Profile ────────────────────────────────────────────────
async function loadProfile() {
  const r = await apiRequest('/api/auth/profile/');
  if (!r || !r.ok) return;
  const user = await r.json();
  document.getElementById('welcomeTitle').textContent = `👋 Welcome back, ${user.first_name || user.username}!`;
  document.getElementById('profileFirst').value = user.first_name || '';
  document.getElementById('profileLast').value = user.last_name || '';
  document.getElementById('profileEmail').value = user.email || '';
  document.getElementById('profilePhone').value = user.phone || '';
}

async function saveProfile() {
  const r = await apiRequest('/api/auth/profile/', 'PUT', {
    first_name: document.getElementById('profileFirst').value,
    last_name: document.getElementById('profileLast').value,
    email: document.getElementById('profileEmail').value,
    phone: document.getElementById('profilePhone').value,
  });
  if (r && r.ok) showToast('Profile saved!', 'success');
}

function handleRatingClick() {
  if (activeBookingId) openReviewModal(activeBookingId);
}

// ── Review Modal ───────────────────────────────────────────
function openReviewModal(bookingId) {
  activeBookingId = bookingId;
  selectedRating = 0;
  document.querySelectorAll('.star-btn').forEach(b => b.style.color = '#d1d5db');
  document.getElementById('reviewModal').classList.remove('hidden');
  document.getElementById('reviewModal').style.display = 'flex';
}

function closeReviewModal() {
  document.getElementById('reviewModal').classList.add('hidden');
  document.getElementById('reviewModal').style.display = 'none';
}

function selectStar(n) {
  selectedRating = parseInt(n, 10);
  document.querySelectorAll('.star-btn').forEach((b, i) => {
    b.style.color = i < selectedRating ? '#f59e0b' : '#d1d5db';
  });
}

async function submitReview() {
  if (!selectedRating) { showToast('Select a star rating', 'error'); return; }
  const comment = document.getElementById('reviewComment').value;
  const r = await apiRequest(`/api/bookings/${activeBookingId}/review/`, 'POST', {
    rating: selectedRating, comment
  });
  if (r && r.ok) {
    showToast('Review submitted! Thank you!', 'success');
    closeReviewModal();
    
    localStorage.removeItem('active_booking_id');
    localStorage.removeItem('active_booking_type');
    activeBookingId = null;
    
    updateBookingDisplay(null); 
    loadBookings();
    showSection('book');
  } else if (r) {
    const err = await r.json();
    showToast(err.error || 'Failed to submit review', 'error');
  }
}

// ── Payment Gateway ──────────────────────────────────────────
function openPaymentModal(booking) {
  activeBookingId = booking.id;
  document.querySelectorAll('.star-btn').forEach(b => b.style.color = '#d1d5db');
  
  const amt = parseFloat(booking.service_charge);
  const displayAmt = !isNaN(amt) && amt > 0 ? amt : Math.floor(Math.random() * 500) + 300;
  
  document.getElementById('paymentAmount').textContent = '₹' + displayAmt.toFixed(2);
  document.getElementById('paymentModal').classList.remove('hidden');
  document.getElementById('paymentModal').style.display = 'flex';
}

function closePaymentModal() {
  document.getElementById('paymentModal').classList.add('hidden');
  document.getElementById('paymentModal').style.display = 'none';
}

function processPayment(method) {
  if (method === 'cash') {
    showToast('Processing Cash payment...', 'info');
    setTimeout(() => {
      localStorage.setItem('paid_' + activeBookingId, 'true');
      showToast('Payment confirmed! 🎉', 'success');
      closePaymentModal();
      loadBookings();
      openReviewModal(activeBookingId);
    }, 1500);
    return;
  }

  if (method === 'razorpay') {
    const amountText = document.getElementById('paymentAmount').textContent;
    const amountInPaise = Math.round(parseFloat(amountText.replace('₹','')) * 100);
    
    const options = {
      "key": "rzp_test_SVj69KGczT5g1s", 
      "amount": amountInPaise,
      "currency": "INR",
      "name": "Fix Ride",
      "description": "Service Booking Payment",
      "theme": { "color": "#2563eb" },
      "handler": function (response) {
        showToast('Payment Successful! ID: ' + response.razorpay_payment_id, 'success');
        localStorage.setItem('paid_' + activeBookingId, 'true');
        closePaymentModal();
        loadBookings();
        openReviewModal(activeBookingId);
      },
      "modal": {
        "ondismiss": function() {
          showToast('Payment Cancelled', 'error');
        }
      }
    };
    
    const rzp = new Razorpay(options);
    rzp.open();
  }
}
