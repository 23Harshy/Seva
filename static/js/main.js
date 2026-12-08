
const CATEGORY_NAMES = {
    medical: 'Medical Emergency',
    fire: 'Fire Emergency',
    police: 'Police Assistance',
    accident: 'Road Accident',
    mechanic: 'Rescue Assistance',
    other: 'Other Emergency'
};

const state = {
    user: null,
    category: 'medical',
    lat: 12.9716,
    lng: 77.5946,
    locationReady: false,
    map: null,
    marker: null,
    reportMarkers: new Map(),
    liveSocket: null,
    reconnectTimer: null,
    services: [],
    serviceFilter: 'all',
    reports: [],
    reportFilter: 'all'
};

const $ = (id) => document.getElementById(id);

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function toast(msg, isError = false) {
    const el = document.createElement('div');

    el.className = `toast ${isError ? 'error' : ''}`;
    el.textContent = msg;

    $('toastContainer')?.appendChild(el);

    setTimeout(() => el.remove(), 3500);
}

function trackAction(action) {
    fetch('/api/track-action', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            user_id: state.user?.id || null,
            action
        })
    }).catch(() => {});
}


// Start App

document.addEventListener('DOMContentLoaded', async () => {
    await checkSavedSession();

    setupCategories();
    setupMap();
    setupLiveUpdates();
    setupForm();
    setupFilters();
    setupAuthModal();

    // Detect actual GPS instead of searching with default coordinates.
    detectGPS();

    loadReports();

    trackAction('page_visit');

    setTimeout(() => {
        if (!state.user) {
            openAuthModal();
            toast('Please sign in to continue');
            trackAction('login_popup_5s');
        }
    }, 5000);
});


// Categories

function setupCategories() {
    document.querySelectorAll('.category-card').forEach((btn) => {
        btn.addEventListener('click', () => {
            setCategory(btn.dataset.category);
        });
    });

    $('emergencyTypeSelect')?.addEventListener('change', (e) => {
        setCategory(e.target.value);
    });
}

function setCategory(cat) {
    state.category = cat;

    document.querySelectorAll('.category-card').forEach((button) => {
        button.classList.toggle(
            'selected',
            button.dataset.category === cat
        );
    });

    if ($('emergencyTypeSelect')) {
        $('emergencyTypeSelect').value = cat;
    }

    if ($('selectedCategoryText')) {
        $('selectedCategoryText').textContent =
            document.querySelector(
                `.category-card[data-category="${cat}"]`
            )?.dataset.label || cat;
    }

    trackAction(`category_selected:${cat}`);
}


// Map & Location

function setupMap() {
    $('useCurrentLocationBtn')?.addEventListener(
        'click',
        detectGPS
    );

    $('heroDetectGpsBtn')?.addEventListener(
        'click',
        detectGPS
    );

    if (!window.L || !$('emergencyMap')) {
        return;
    }

    const map = L.map('emergencyMap').setView(
        [state.lat, state.lng],
        13
    );

    L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap'
        }
    ).addTo(map);

    state.map = map;

    state.marker = L.marker([
        state.lat,
        state.lng
    ]).addTo(map);

    map.on('click', (e) => {
        setCoords(
            e.latlng.lat,
            e.latlng.lng,
            'Map pin selected'
        );

        reverseLookup(
            e.latlng.lat,
            e.latlng.lng
        );
    });

    $('recenterMapBtn')?.addEventListener('click', () => {
        map.setView(
            [state.lat, state.lng],
            14
        );
    });

    $('searchAddressBtn')?.addEventListener(
        'click',
        searchAddress
    );
}

function setCoords(lat, lng, statusMsg) {
    state.lat = Number(Number(lat).toFixed(6));
    state.lng = Number(Number(lng).toFixed(6));

    // Mark the location as valid only after GPS or map selection.
    state.locationReady = true;

    if ($('latitudeInput')) {
        $('latitudeInput').value = state.lat;
    }

    if ($('longitudeInput')) {
        $('longitudeInput').value = state.lng;
    }

    if ($('coordDisplay')) {
        $('coordDisplay').textContent =
            `${state.lat.toFixed(4)}, ${state.lng.toFixed(4)}`;
    }

    if ($('mapStatusMessage')) {
        $('mapStatusMessage').textContent = statusMsg;
    }

    if ($('heroLocStatusText')) {
        $('heroLocStatusText').textContent = statusMsg;
    }

    if (state.map) {
        if (!state.marker) {
            state.marker = L.marker([
                state.lat,
                state.lng
            ]).addTo(state.map);
        } else {
            state.marker.setLatLng([
                state.lat,
                state.lng
            ]);
        }

        state.map.setView(
            [state.lat, state.lng],
            15
        );
    }

    trackAction(
        `location_updated:${state.lat},${state.lng}`
    );

    loadServices();
}

function detectGPS() {
    if (!navigator.geolocation) {
        toast('Geolocation not supported by this browser', true);
        return;
    }

    if ($('mapStatusMessage')) {
        $('mapStatusMessage').textContent = 'Detecting GPS...';
    }

    if ($('heroLocStatusText')) {
        $('heroLocStatusText').textContent = 'Detecting GPS...';
    }

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            setCoords(
                pos.coords.latitude,
                pos.coords.longitude,
                'Live GPS Locked'
            );

            reverseLookup(
                pos.coords.latitude,
                pos.coords.longitude
            );
        },

        (error) => {
            const message = error.code === 1
                ? 'Location permission denied. Allow location or select a point on the map.'
                : error.code === 2
                    ? 'Your location is unavailable. Try again or select a point on the map.'
                    : 'Location request timed out. Try again or select a point on the map.';

            if ($('mapStatusMessage')) {
                $('mapStatusMessage').textContent = message;
            }

            if ($('heroLocStatusText')) {
                $('heroLocStatusText').textContent =
                    'Location not detected';
            }

            toast(message, true);
            renderServices();
        },

        {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 0
        }
    );
}

async function reverseLookup(lat, lng) {
    try {
        const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
        );

        if (!res.ok) {
            throw new Error('Address lookup failed');
        }

        const data = await res.json();

        if (data?.display_name && $('addressInput')) {
            $('addressInput').value = data.display_name;
        }

    } catch (error) {
        console.error('Reverse geocoding failed:', error);
    }
}

async function searchAddress() {
    const q = $('mapAddressSearchInput')?.value.trim();

    if (!q) {
        return;
    }

    try {
        const res = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`
        );

        if (!res.ok) {
            throw new Error('Address search failed');
        }

        const hits = await res.json();

        if (hits.length > 0) {
            $('addressInput').value = hits[0].display_name;

            setCoords(
                hits[0].lat,
                hits[0].lon,
                'Location found'
            );

        } else {
            $('addressInput').value = q;
            toast('Address not found');
        }

    } catch (error) {
        console.error('Address search failed:', error);
        toast('Could not search this address', true);
    }
}


// Emergency Form

function setupForm() {
    $('emergencyForm')?.addEventListener(
        'submit',
        async (e) => {
            e.preventDefault();

            const address = $('addressInput').value.trim();
            const desc = $('descriptionInput').value.trim();
            const name = $('reporterNameInput').value.trim();
            const phone = $('contactPhoneInput').value.trim();

            if (!address || !desc || !name || !phone) {
                return toast(
                    'Please fill in all required fields',
                    true
                );
            }

            if (!state.locationReady) {
                return toast(
                    'Please detect your current location or select a point on the map before submitting.',
                    true
                );
            }

            $('submitEmergencyBtn').disabled = true;

            try {
                let userId = state.user?.id;

                if (!userId) {
                    const loginResponse = await fetch(
                        '/api/send-otp',
                        {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({
                                username: name,
                                phone
                            })
                        }
                    );

                    const loginData = await loginResponse.json();

                    if (!loginResponse.ok) {
                        throw new Error(
                            loginData.error || 'Could not create user'
                        );
                    }

                    userId = loginData.user_id;

                    state.user = {
                        id: userId,
                        username: name,
                        phone
                    };

                    localStorage.setItem(
                        'seva_user',
                        JSON.stringify(state.user)
                    );

                    renderUserUI();
                }

                const res = await fetch('/api/emergency', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        user_id: userId,
                        emergency_type: $('emergencyTypeSelect').value,
                        severity: $('severitySelect').value,
                        location_lat: state.lat,
                        location_lng: state.lng,
                        address,
                        description: desc,
                        contact_phone: phone
                    })
                });

                const result = await res.json();

                if (!res.ok) {
                    throw new Error(
                        result.error || 'Failed to save report'
                    );
                }

                toast(
                    `Report #${result.id} saved to MySQL`
                );

                $('descriptionInput').value = '';

                state.services = Array.isArray(result.services)
                    ? result.services
                    : state.services;

                $('statNearbyCount').textContent =
                    state.services.length;

                renderServices();

                loadReports();

            } catch (err) {
                toast(err.message, true);

            } finally {
                $('submitEmergencyBtn').disabled = false;
            }
        }
    );
}


// Nearby Services & Reports

function setupFilters() {
    $('serviceFilters')?.querySelectorAll('.chip').forEach((btn) => {
        btn.addEventListener('click', () => {
            $('serviceFilters')
                .querySelectorAll('.chip')
                .forEach((b) => b.classList.remove('active'));

            btn.classList.add('active');

            state.serviceFilter = btn.dataset.serviceFilter;

            renderServices();
        });
    });

    $('reportFilters')?.querySelectorAll('.chip').forEach((btn) => {
        btn.addEventListener('click', () => {
            $('reportFilters')
                .querySelectorAll('.chip')
                .forEach((b) => b.classList.remove('active'));

            btn.classList.add('active');

            state.reportFilter = btn.dataset.reportFilter;

            renderReports();
        });
    });

    $('refreshNearbyBtn')?.addEventListener(
        'click',
        loadServices
    );

    $('refreshReportsBtn')?.addEventListener(
        'click',
        loadReports
    );
}

async function loadServices() {
    if (!state.locationReady) {
        state.services = [];

        if ($('statNearbyCount')) {
            $('statNearbyCount').textContent = '0';
        }

        renderServices();
        return;
    }

    try {
        const params = new URLSearchParams({
            lat: String(state.lat),
            lng: String(state.lng)
        });

        const res = await fetch(
            `/api/nearby-services?${params.toString()}`
        );

        const data = await res.json();

        if (!res.ok) {
            throw new Error(
                data.message || 'Nearby services could not be loaded'
            );
        }

        state.services = Array.isArray(data.services)
            ? data.services
            : [];

        if ($('statNearbyCount')) {
            $('statNearbyCount').textContent =
                state.services.length;
        }

        renderServices();

    } catch (error) {
        state.services = [];

        if ($('statNearbyCount')) {
            $('statNearbyCount').textContent = '0';
        }

        renderServices();

        console.error(
            'Nearby services error:',
            error
        );

        toast(
            'Nearby services could not be loaded. Check your connection and try again.',
            true
        );
    }
}

function renderServices() {
    const container = $('nearbyServicesContainer');

    if (!container) {
        return;
    }

    const items = state.services.filter((s) => {
        return (
            state.serviceFilter === 'all'
            || (s.type || '')
                .toLowerCase()
                .includes(state.serviceFilter.toLowerCase())
        );
    });

    if (items.length) {
        container.innerHTML = items.map((s) => `
            <div class="list-item">
                <div class="item-top">
                    <span class="item-title">${esc(s.name)}</span>
                    <a href="tel:${esc(s.phone)}" class="btn btn-outline btn-sm">
                        ${esc(s.phone)}
                    </a>
                </div>

                <div class="item-sub">
                    ${esc(s.address)}
                </div>

                <div class="item-bottom">
                    <span>${esc(s.type)}</span>
                    <span>${s.distance} km away</span>
                </div>
            </div>
        `).join('');

        return;
    }

    container.innerHTML = state.locationReady
        ? `<div class="empty-box">
            No matching named services were found within 5 km.
            Try refreshing or selecting another location.
           </div>`
        : `<div class="empty-box">
            Detect your current location or select a point on the map
            to find nearby services.
           </div>`;
}

async function loadReports() {
    try {
        const res = await fetch('/api/emergency-requests');

        if (!res.ok) {
            throw new Error(
                `Failed to load emergency reports (${res.status})`
            );
        }

        state.reports = await res.json();

        $('statActiveReports').textContent =
            state.reports.filter(
                (r) => r.status !== 'resolved'
            ).length;

        $('statResolvedReports').textContent =
            state.reports.filter(
                (r) => r.status === 'resolved'
            ).length;

        renderReports();
        syncReportMarkers();

    } catch (err) {
        console.error(
            'Failed to load emergency reports:',
            err
        );
    }
}

function renderReports() {
    const items = state.reports.filter((r) => {
        return (
            state.reportFilter === 'all'
            || r.status === state.reportFilter
        );
    });

    $('reportsListContainer').innerHTML = items.length
        ? items.map((r) => `
            <div class="list-item">
                <div class="item-top">
                    <span class="item-title">
                        #${esc(r.id)} &mdash;
                        ${esc(CATEGORY_NAMES[r.emergency_type] || r.emergency_type)}
                    </span>

                    <span class="badge badge-${esc(r.status || 'pending')}">
                        ${esc((r.status || 'pending').replace('_', ' ').toUpperCase())}
                    </span>
                </div>

                <div class="item-sub">
                    ${esc(r.description)}
                </div>

                <div class="item-bottom">
                    <span>${esc(r.address)}</span>
                    <span>${esc(r.username || 'Citizen')}</span>
                </div>
            </div>
        `).join('')
        : '<div class="empty-box">No emergency reports yet.</div>';
}

function syncReportMarkers() {
    if (!state.map) {
        return;
    }

    const currentIds = new Set();

    state.reports.forEach((report) => {
        if (
            report.location_lat == null
            || report.location_lng == null
        ) {
            return;
        }

        const lat = Number(report.location_lat);
        const lng = Number(report.location_lng);

        if (
            !Number.isFinite(lat)
            || !Number.isFinite(lng)
            || Math.abs(lat) > 90
            || Math.abs(lng) > 180
        ) {
            return;
        }

        const id = String(report.id);

        currentIds.add(id);

        const category =
            CATEGORY_NAMES[report.emergency_type]
            || report.emergency_type;

        const status =
            (report.status || 'pending').replace('_', ' ');

        const popup = `
            <strong>#${esc(id)} — ${esc(category)}</strong>
            <br>
            ${esc(status.toUpperCase())}
        `;

        let marker = state.reportMarkers.get(id);

        if (!marker) {
            marker = L.marker([lat, lng]).addTo(state.map);
            state.reportMarkers.set(id, marker);

        } else {
            marker.setLatLng([lat, lng]);
        }

        marker.bindPopup(popup);
    });

    state.reportMarkers.forEach((marker, id) => {
        if (!currentIds.has(id)) {
            state.map.removeLayer(marker);
            state.reportMarkers.delete(id);
        }
    });
}


// WebSocket Live Updates

function setupLiveUpdates() {
    const status = $('liveUpdatesStatus');

    if (!window.WebSocket) {
        if (status) {
            status.textContent = 'Live updates unavailable';
        }

        return;
    }

    const protocol =
        window.location.protocol === 'https:'
            ? 'wss:'
            : 'ws:';

    const url =
        `${protocol}//${window.location.host}/ws`;

    const connect = () => {
        const socket = new WebSocket(url);

        state.liveSocket = socket;

        if (status) {
            status.textContent = 'Live updates: connecting';
        }

        socket.addEventListener('open', () => {
            if (status) {
                status.textContent = 'Live updates: connected';
            }
        });

        socket.addEventListener('message', (message) => {
            let update;

            try {
                update = JSON.parse(message.data);

            } catch (err) {
                console.error(
                    'Invalid live update received:',
                    err
                );

                return;
            }

            if (
                update.type === 'emergency_created'
                || update.type === 'emergency_status_updated'
            ) {
                loadReports();
            }
        });

        socket.addEventListener('close', () => {
            if (state.liveSocket !== socket) {
                return;
            }

            if (status) {
                status.textContent = 'Live updates: reconnecting';
            }

            state.reconnectTimer = setTimeout(
                connect,
                2000
            );
        });

        socket.addEventListener('error', () => {
            socket.close();
        });
    };

    connect();

    window.addEventListener('beforeunload', () => {
        clearTimeout(state.reconnectTimer);

        const socket = state.liveSocket;

        state.liveSocket = null;

        socket?.close();
    });
}


// Session & OTP Login

async function checkSavedSession() {
    try {
        const saved = JSON.parse(
            localStorage.getItem('seva_user') || 'null'
        );

        if (saved?.id) {
            const res = await fetch(
                `/api/session?user_id=${saved.id}`
            );

            const data = await res.json();

            if (data.authenticated) {
                state.user = data.user;

            } else {
                localStorage.removeItem('seva_user');
            }
        }

    } catch (error) {
        console.error(
            'Session check failed:',
            error
        );
    }

    renderUserUI();
}

function renderUserUI() {
    const loggedIn = Boolean(state.user);

    $('guestAuthArea')?.classList.toggle(
        'hidden',
        loggedIn
    );

    $('userProfileArea')?.classList.toggle(
        'hidden',
        !loggedIn
    );

    if (loggedIn) {
        $('navUsername').textContent =
            state.user.username;

        if (!$('reporterNameInput').value) {
            $('reporterNameInput').value =
                state.user.username;
        }

        if (!$('contactPhoneInput').value) {
            $('contactPhoneInput').value =
                state.user.phone || '';
        }
    }
}

function openAuthModal() {
    $('authModal')?.classList.remove('hidden');

    $('loginStepForm')?.classList.remove('hidden');
    $('otpStepForm')?.classList.add('hidden');

    $('authStep1Error')?.classList.add('hidden');
    $('authStep2Error')?.classList.add('hidden');
}

function setupAuthModal() {
    $('openAuthModalBtn')?.addEventListener(
        'click',
        openAuthModal
    );

    $('closeAuthModalBtn')?.addEventListener(
        'click',
        () => $('authModal')?.classList.add('hidden')
    );

    $('backToLoginStepBtn')?.addEventListener(
        'click',
        () => {
            $('otpStepForm')?.classList.add('hidden');
            $('loginStepForm')?.classList.remove('hidden');
        }
    );

    $('loginStepForm')?.addEventListener(
        'submit',
        async (e) => {
            e.preventDefault();

            const error = $('authStep1Error');

            const submitButton =
                $('loginStepForm').querySelector('[type="submit"]');

            error.classList.add('hidden');
            submitButton.disabled = true;

            try {
                const res = await fetch('/api/send-otp', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        username: $('authUsername').value.trim(),
                        phone: $('authPhone').value.trim(),
                        email: $('authEmail').value.trim()
                    })
                });

                const data = await res.json();

                if (!res.ok) {
                    throw new Error(
                        data.error || 'Could not send OTP'
                    );
                }

                $('loginStepForm').classList.add('hidden');
                $('otpStepForm').classList.remove('hidden');

                $('authOtpInput').focus();

                toast('OTP printed in the server terminal');

            } catch (err) {
                error.textContent =
                    err.message || 'Could not send OTP. Please try again.';

                error.classList.remove('hidden');

            } finally {
                submitButton.disabled = false;
            }
        }
    );

    $('otpStepForm')?.addEventListener(
        'submit',
        async (e) => {
            e.preventDefault();

            const error = $('authStep2Error');

            const submitButton =
                $('otpStepForm').querySelector('[type="submit"]');

            error.classList.add('hidden');
            submitButton.disabled = true;

            try {
                const res = await fetch('/api/verify-otp', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        otp: $('authOtpInput').value.trim()
                    })
                });

                const data = await res.json();

                if (!res.ok) {
                    throw new Error(
                        data.error || 'Invalid OTP'
                    );
                }

                state.user = data.user;

                localStorage.setItem(
                    'seva_user',
                    JSON.stringify(state.user)
                );

                renderUserUI();

                $('authModal').classList.add('hidden');

                toast(`Welcome, ${state.user.username}`);

            } catch (err) {
                error.textContent =
                    err.message || 'Could not verify OTP. Please try again.';

                error.classList.remove('hidden');

            } finally {
                submitButton.disabled = false;
            }
        }
    );

    $('logoutBtn')?.addEventListener(
        'click',
        async () => {
            if (state.user?.id) {
                await fetch('/api/logout', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        user_id: state.user.id
                    })
                });
            }

            state.user = null;

            localStorage.removeItem('seva_user');

            renderUserUI();

            toast('Logged out');
        }
    );
}
