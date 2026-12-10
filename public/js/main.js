const TRIP_REGION_CLASSES = {
    central: 'central',
    northern: 'northern',
    kansai: 'kansai',
    hokkaido: 'hokkaido'
};

const TRIP_SEASON_CLASSES = {
    spring: 'season-spring',
    summer: 'season-summer',
    autumn: 'season-autumn',
    winter: 'season-winter'
};

const hookTripsCatalog = async () => {
    const listEl = document.getElementById('trips-list');
    const templateEl = document.getElementById('trip-card-template');
    const regionSelect = document.getElementById('region-filter');
    const seasonSelect = document.getElementById('season-filter');
    const searchInput = document.getElementById('trip-search');
    const sortBySelect = document.getElementById('trip-sort-by');
    const sortOrderSelect = document.getElementById('trip-sort-order');
    const previousButton = document.getElementById('trips-previous');
    const nextButton = document.getElementById('trips-next');
    const pageIndicator = document.getElementById('trips-page-indicator');
    const resultCount = document.getElementById('trips-result-count');
    const activeFilters = document.getElementById('trips-active-filters');
    const loadingEl = document.getElementById('trips-loading');
    const errorEl = document.getElementById('trips-error');
    const emptyEl = document.getElementById('trips-empty');

    if (
        !listEl ||
        !templateEl ||
        !regionSelect ||
        !seasonSelect ||
        !searchInput ||
        !sortBySelect ||
        !sortOrderSelect ||
        !previousButton ||
        !nextButton ||
        !pageIndicator ||
        !resultCount ||
        !activeFilters
    ) {
        return;
    }

    const pageSize = 10;
    const sortFields = ['name', 'region', 'bestSeason', 'distance', 'id'];
    const validPage = (value) => /^\d+$/.test(value) &&
        value.trim() === value &&
        Number.isSafeInteger(Number(value)) &&
        Number(value) > 0;
    let page = 1;
    let sortBy = 'name';
    let sortOrder = 'asc';
    let region = '';
    let season = '';
    let searchTerm = '';
    let totalItems = 0;
    let tripsOnPage = [];
    let latestRequest = 0;
    let searchDebounce;

    const showMessage = (element, text) => {
        loadingEl.hidden = true;
        errorEl.hidden = true;
        emptyEl.hidden = true;

        if (element) {
            element.textContent = text;
            element.hidden = false;
        }
    };

    const isTrip = (trip) =>
        trip &&
        typeof trip.id === 'string' &&
        typeof trip.name === 'string' &&
        typeof trip.description === 'string' &&
        typeof trip.region === 'string' &&
        typeof trip.startStation === 'string' &&
        typeof trip.endStation === 'string' &&
        typeof trip.duration === 'string' &&
        Number.isFinite(trip.distance) &&
        Array.isArray(trip.highlights) &&
        trip.highlights.every((highlight) => typeof highlight === 'string') &&
        typeof trip.bestSeason === 'string' &&
        Array.isArray(trip.operatingMonths) &&
        typeof trip.imageUrl === 'string';

    const addFilterOptions = (select, values, allLabel) => {
        const fragment = document.createDocumentFragment();
        const allOption = document.createElement('option');
        allOption.value = 'all';
        allOption.textContent = allLabel;
        fragment.appendChild(allOption);

        values.forEach((value) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value.charAt(0).toUpperCase() + value.slice(1);
            fragment.appendChild(option);
        });

        select.replaceChildren(fragment);
    };

    const updateUrl = (method) => {
        const url = new URL(window.location.href);

        const state = { page, sortBy, sortOrder, region, season, q: searchTerm };
        Object.entries(state).forEach(([key, value]) => {
            if (value) {
                url.searchParams.set(key, String(value));
            } else {
                url.searchParams.delete(key);
            }
        });

        window.history[method](null, '', url.toString());
    };

    const renderTrips = () => {
        const fragment = document.createDocumentFragment();

        tripsOnPage.forEach((trip) => {
            const card = templateEl.content.cloneNode(true);
            const cardEl = card.querySelector('.route-card');
            const regionClass = TRIP_REGION_CLASSES[trip.region];
            const seasonClass = TRIP_SEASON_CLASSES[trip.bestSeason];

            if (Object.hasOwn(TRIP_REGION_CLASSES, trip.region) && regionClass) {
                cardEl.classList.add(regionClass);
            }

            card.querySelector('[data-field="name"]').textContent = trip.name;
            card.querySelector('[data-field="region"]').textContent = trip.region;
            card.querySelector('[data-field="startStation"]').textContent = trip.startStation;
            card.querySelector('[data-field="endStation"]').textContent = trip.endStation;
            card.querySelector('[data-field="duration"]').textContent = trip.duration;
            card.querySelector('[data-field="distance"]').textContent = trip.distance;
            card.querySelector('[data-field="description"]').textContent = trip.description;

            const seasonEl = card.querySelector('[data-field="season"]');
            seasonEl.textContent = `Best in ${trip.bestSeason}`;
            if (Object.hasOwn(TRIP_SEASON_CLASSES, trip.bestSeason) && seasonClass) {
                seasonEl.classList.add(seasonClass);
            }

            const highlightsEl = card.querySelector('[data-field="highlights"]');
            trip.highlights.forEach((highlight) => {
                const tag = document.createElement('span');
                tag.className = 'highlight-tag';
                tag.textContent = highlight;
                highlightsEl.appendChild(tag);
            });

            card.querySelector('[data-field="details"]').href =
                `/trips/${encodeURIComponent(trip.id)}`;
            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
        if (tripsOnPage.length === 0) {
            showMessage(
                emptyEl,
                totalItems > 0
                    ? 'No trips are available on this page.'
                    : region || season || searchTerm
                        ? 'No trips match the selected filters or search.'
                        : 'No trips are available right now.'
            );
        } else {
            showMessage(null);
        }
    };

    const readUrlState = () => {
        const url = new URL(window.location.href);
        const requestedPage = url.searchParams.get('page');
        const requestedSortBy = url.searchParams.get('sortBy');
        const requestedSortOrder = url.searchParams.get('sortOrder');

        page = requestedPage && validPage(requestedPage) ? Number(requestedPage) : 1;
        sortBy = sortFields.includes(requestedSortBy) ? requestedSortBy : 'name';
        sortOrder = requestedSortOrder === 'desc' ? 'desc' : 'asc';
        region = url.searchParams.get('region')?.trim() || '';
        season = url.searchParams.get('season')?.trim() || '';
        searchTerm = url.searchParams.get('q')?.trim() || '';
        sortBySelect.value = sortBy;
        sortOrderSelect.value = sortOrder;
        searchInput.value = searchTerm;
    };

    const updateActiveFilters = (filters) => {
        const active = [];
        if (filters.region) {
            active.push(`Region: ${filters.region}`);
        }
        if (filters.season) {
            active.push(`Season: ${filters.season}`);
        }
        if (filters.q) {
            active.push(`Search: ${filters.q}`);
        }
        activeFilters.textContent = active.length > 0
            ? `Active filters: ${active.join(' · ')}`
            : '';
    };

    const isOptionalString = (value) => value === undefined || typeof value === 'string';
    const isPayload = (payload) =>
        payload &&
        Array.isArray(payload.data) &&
        payload.data.every(isTrip) &&
        payload.pagination &&
        Number.isInteger(payload.pagination.page) &&
        Number.isInteger(payload.pagination.limit) &&
        Number.isInteger(payload.pagination.totalItems) &&
        Number.isInteger(payload.pagination.totalPages) &&
        typeof payload.pagination.hasNextPage === 'boolean' &&
        typeof payload.pagination.hasPreviousPage === 'boolean' &&
        payload.metadata &&
        payload.metadata.sort &&
        sortFields.includes(payload.metadata.sort.by) &&
        ['asc', 'desc'].includes(payload.metadata.sort.order) &&
        payload.metadata.filters &&
        typeof payload.metadata.filters === 'object' &&
        !Array.isArray(payload.metadata.filters) &&
        isOptionalString(payload.metadata.filters.region) &&
        isOptionalString(payload.metadata.filters.season) &&
        isOptionalString(payload.metadata.filters.q) &&
        payload.metadata.availableFilters &&
        Array.isArray(payload.metadata.availableFilters.regions) &&
        payload.metadata.availableFilters.regions.every((value) => typeof value === 'string') &&
        Array.isArray(payload.metadata.availableFilters.seasons) &&
        payload.metadata.availableFilters.seasons.every((value) => typeof value === 'string');

    const recoverFromValidationError = (errors) => {
        if (!Array.isArray(errors) || errors.length === 0) {
            return false;
        }

        let changed = false;
        errors.forEach(({ field }) => {
            if (field === 'page') {
                page = 1;
                changed = true;
            } else if (field === 'limit') {
                changed = true;
            } else if (field === 'region') {
                region = '';
                changed = true;
            } else if (field === 'season') {
                season = '';
                changed = true;
            } else if (field === 'q') {
                searchTerm = '';
                changed = true;
            } else if (field === 'sortBy') {
                sortBy = 'name';
                changed = true;
            } else if (field === 'sortOrder') {
                sortOrder = 'asc';
                changed = true;
            }
        });

        return changed;
    };

    const loadTrips = async (historyMethod) => {
        const requestNumber = ++latestRequest;
        if (historyMethod) {
            updateUrl(historyMethod);
        }

        listEl.replaceChildren();
        resultCount.textContent = '';
        activeFilters.textContent = '';
        previousButton.disabled = true;
        nextButton.disabled = true;
        showMessage(loadingEl, 'Loading trips...');

        const params = new URLSearchParams({
            page: String(page),
            limit: String(pageSize),
            sortBy,
            sortOrder,
        });
        if (region) {
            params.set('region', region);
        }
        if (season) {
            params.set('season', season);
        }
        if (searchTerm) {
            params.set('q', searchTerm);
        }

        try {
            const response = await fetch(`/api/trips?${params.toString()}`);
            if (response.status === 400) {
                const errorPayload = await response.json();
                if (requestNumber !== latestRequest) {
                    return;
                }
                if (recoverFromValidationError(errorPayload.errors)) {
                    searchInput.value = searchTerm;
                    sortBySelect.value = sortBy;
                    sortOrderSelect.value = sortOrder;
                    regionSelect.value = region || 'all';
                    seasonSelect.value = season || 'all';
                    updateUrl('replaceState');
                    loadTrips();
                    return;
                }
                throw new Error('Trip API rejected the query');
            }
            if (!response.ok) {
                throw new Error(`Failed to load trips (${response.status})`);
            }

            const payload = await response.json();
            if (requestNumber !== latestRequest) {
                return;
            }
            if (!isPayload(payload)) {
                throw new Error('Trip API returned an invalid response');
            }

            tripsOnPage = payload.data;
            totalItems = payload.pagination.totalItems;
            region = payload.metadata.filters.region || '';
            season = payload.metadata.filters.season || '';
            searchTerm = payload.metadata.filters.q || '';
            addFilterOptions(
                regionSelect,
                payload.metadata.availableFilters.regions,
                'All Regions'
            );
            addFilterOptions(
                seasonSelect,
                payload.metadata.availableFilters.seasons,
                'Any Season'
            );
            regionSelect.value = region || 'all';
            seasonSelect.value = season || 'all';
            searchInput.value = searchTerm;
            pageIndicator.textContent = payload.pagination.totalPages === 0
                ? `Page ${payload.pagination.page}`
                : `Page ${payload.pagination.page} of ${payload.pagination.totalPages}`;
            previousButton.disabled = !payload.pagination.hasPreviousPage;
            nextButton.disabled = !payload.pagination.hasNextPage;
            resultCount.textContent =
                `Showing ${payload.data.length} of ${payload.pagination.totalItems} trips`;
            updateActiveFilters(payload.metadata.filters);
            updateUrl('replaceState');
            renderTrips();
        } catch (error) {
            if (requestNumber !== latestRequest) {
                return;
            }
            listEl.replaceChildren();
            showMessage(
                errorEl,
                'Unable to load trips right now. Please try again in a moment.'
            );
        }
    };

    readUrlState();
    updateUrl('replaceState');
    regionSelect.addEventListener('change', () => {
        region = regionSelect.value === 'all' ? '' : regionSelect.value;
        page = 1;
        clearTimeout(searchDebounce);
        loadTrips('pushState');
    });
    seasonSelect.addEventListener('change', () => {
        season = seasonSelect.value === 'all' ? '' : seasonSelect.value;
        page = 1;
        clearTimeout(searchDebounce);
        loadTrips('pushState');
    });
    searchInput.addEventListener('input', () => {
        searchTerm = searchInput.value.trim();
        page = 1;
        latestRequest += 1;
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => loadTrips('pushState'), 300);
    });
    sortBySelect.addEventListener('change', () => {
        sortBy = sortBySelect.value;
        page = 1;
        clearTimeout(searchDebounce);
        loadTrips('pushState');
    });
    sortOrderSelect.addEventListener('change', () => {
        sortOrder = sortOrderSelect.value;
        page = 1;
        clearTimeout(searchDebounce);
        loadTrips('pushState');
    });
    previousButton.addEventListener('click', () => {
        if (page > 1) {
            page -= 1;
            clearTimeout(searchDebounce);
            loadTrips('pushState');
        }
    });
    nextButton.addEventListener('click', () => {
        page += 1;
        clearTimeout(searchDebounce);
        loadTrips('pushState');
    });
    window.addEventListener('popstate', () => {
        clearTimeout(searchDebounce);
        readUrlState();
        loadTrips();
    });
    loadTrips();
};

const hookTrainsCatalog = async () => {
    const listEl = document.getElementById('trains-list');
    const templateEl = document.getElementById('train-card-template');
    const loadingEl = document.getElementById('trains-loading');
    const errorEl = document.getElementById('trains-error');

    if (!listEl || !templateEl) {
        return;
    }

    try {
        const response = await fetch('/api/trains');
        if (!response.ok) {
            throw new Error(`Failed to load trains (${response.status})`);
        }

        const payload = await response.json();
        const trains = payload.trains || [];
        const fragment = document.createDocumentFragment();

        trains.forEach((train) => {
            const card = templateEl.content.cloneNode(true);
            const imageEl = card.querySelector('[data-field="image"]');

            imageEl.src = train.imageUrl;
            imageEl.alt = train.imageAlt || `${train.name} train`;

            card.querySelector('[data-field="name"]').textContent = train.name;
            card.querySelector('[data-field="operator"]').textContent = train.operator;
            card.querySelector('[data-field="type"]').textContent = train.type;
            card.querySelector('[data-field="speed"]').textContent = `${train.maxSpeedKmh} km/h`;
            card.querySelector('[data-field="seats"]').textContent = `${train.capacity} seats`;
            card.querySelector('[data-field="power"]').textContent = train.powerSource;
            card.querySelector('[data-field="description"]').textContent = train.description;
            card.querySelector('[data-field="best-for"]').textContent = train.bestFor;

            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
        if (loadingEl) {
            loadingEl.hidden = true;
        }
    } catch (error) {
        if (loadingEl) {
            loadingEl.hidden = true;
        }
        if (errorEl) {
            errorEl.hidden = false;
            errorEl.textContent = 'Unable to load trains right now. Please try again in a moment.';
        }
    }
};

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

const hookTripSchedules = () => {
    const container = document.getElementById('trip-schedules');
    const monthSelect = document.getElementById('schedule-month');
    const listEl = document.getElementById('schedules-list');
    const templateEl = document.getElementById('schedule-card-template');
    const loadingEl = document.getElementById('schedules-loading');
    const errorEl = document.getElementById('schedules-error');
    const emptyEl = document.getElementById('schedules-empty');

    if (!container || !monthSelect || !listEl || !templateEl) {
        return;
    }

    const tripId = container.dataset.tripId;

    // Used to ignore slow responses if the user changes the month again before they arrive.
    let latestRequest = 0;

    const showMessage = (el, text) => {
        loadingEl.hidden = true;
        errorEl.hidden = true;
        emptyEl.hidden = true;
        if (el) {
            el.hidden = false;
            el.textContent = text;
        }
    };

    const renderSchedules = (schedules) => {
        const fragment = document.createDocumentFragment();

        schedules.forEach((schedule) => {
            const card = templateEl.content.cloneNode(true);

            card.querySelector('[data-field="departure"]').textContent = schedule.departureTime;
            card.querySelector('[data-field="arrival"]').textContent = schedule.arrivalTime;
            card.querySelector('[data-field="book"]').href = `/trips/booking/${schedule.id}`;

            const daysEl = card.querySelector('[data-field="days"]');
            schedule.daysOfWeek.forEach((day) => {
                const badge = document.createElement('span');
                badge.className = 'day-badge';
                badge.textContent = day.substring(0, 3);
                daysEl.appendChild(badge);
            });

            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
    };

    const loadSchedules = async () => {
        const month = monthSelect.value;
        const requestNumber = ++latestRequest;

        let url = `/api/trips/${encodeURIComponent(tripId)}/schedules`;
        if (month) {
            url += `?month=${encodeURIComponent(month)}`;
        }

        listEl.replaceChildren();
        showMessage(loadingEl, 'Loading schedules...');

        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Failed to load schedules (${response.status})`);
            }

            const schedules = await response.json();
            if (requestNumber !== latestRequest) {
                return;
            }

            if (schedules.length === 0) {
                const where = month ? `in ${MONTH_NAMES[Number(month) - 1]}` : 'for this trip';
                showMessage(emptyEl, `No schedules are available ${where}.`);
                return;
            }

            showMessage(null);
            renderSchedules(schedules);
        } catch (error) {
            if (requestNumber !== latestRequest) {
                return;
            }
            showMessage(errorEl, 'Unable to load schedules right now. Please try again in a moment.');
        }
    };

    monthSelect.addEventListener('change', loadSchedules);
    loadSchedules();
};

document.addEventListener('DOMContentLoaded', () => {
    hookTripsCatalog();
    hookTrainsCatalog();
    hookTripSchedules();
});