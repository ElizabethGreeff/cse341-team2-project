import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import Trip from "../src/models/schemas/trips.js";

const validateDocument = async (document) => {
    let validationError;

    try {
        await document.validate();
    } catch (error) {
        validationError = error;
    }

    return { validationError };
};

describe("Trips API", () => {
    test("GET /api/trips returns a paginated and sorted response", async () => {
        const response = await request(app).get("/api/trips");

        expect(response.status).toBe(200);
        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.body.data).toHaveLength(6);
        expect(response.body.data).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    id: "alpine-panorama",
                    name: "Alpine Panorama Express",
                    distance: 180,
                }),
            ])
        );
        expect(response.body.data[0]).not.toHaveProperty("_id");
        expect(response.body.data[0]).not.toHaveProperty("__v");
        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 6,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
        });
        expect(response.body.metadata.availableFilters).toEqual({
            regions: ["central", "hokkaido", "kansai", "northern"],
            seasons: ["autumn", "spring", "summer", "winter"],
        });
        expect(response.body.metadata.filters).toEqual({});
        expect(response.body.metadata.sort).toEqual({ by: "name", order: "asc" });
    });

    test("GET /api/trips returns empty page metadata when the collection is empty", async () => {
        await getDb().collection("trips").deleteMany({});

        const response = await request(app).get("/api/trips");

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            data: [],
            pagination: {
                page: 1,
                limit: 10,
                totalItems: 0,
                totalPages: 0,
                hasNextPage: false,
                hasPreviousPage: false,
            },
        });
    });

    test("GET /api/trips limits each result page and returns correct page metadata", async () => {
        await getDb().collection("trips").deleteMany({});
        const testTrips = Array.from({ length: 23 }, (_, index) => ({
            id: `test-trip-${String(index).padStart(2, "0")}`,
            name: index < 2
                ? (index === 0 ? "Repeated Name" : "repeated name")
                : `Test Trip ${String(index).padStart(2, "0")}`,
            description: "Test trip description",
            region: "central",
            startStation: "nagoya",
            endStation: "toyama",
            duration: "1 hour",
            distance: index,
            highlights: ["Test highlight"],
            bestSeason: "autumn",
            operatingMonths: [4],
            imageUrl: "/images/routes/test-trip.png",
        }));
        await Trip.insertMany(testTrips);

        const firstPage = await request(app).get("/api/trips?limit=10");
        const secondPage = await request(app).get("/api/trips?page=2&limit=10");
        const singleItemPage = await request(app).get("/api/trips?limit=1");
        const maximumPage = await request(app).get("/api/trips?limit=20");
        const filteredSecondPage = await request(app).get(
            "/api/trips?region=central&season=AUTUMN&q=TEST&page=2&limit=10&sortBy=distance&sortOrder=desc"
        );

        expect(firstPage.status).toBe(200);
        expect(firstPage.body.data).toHaveLength(10);
        expect(secondPage.status).toBe(200);
        expect(secondPage.body.data).toHaveLength(10);
        expect(firstPage.body.data.map(({ id }) => id)).not.toEqual(
            secondPage.body.data.map(({ id }) => id)
        );
        expect(
            firstPage.body.data.map(({ id }) => id)
                .filter((id) => secondPage.body.data.some((trip) => trip.id === id))
        ).toEqual([]);
        expect(firstPage.body.data.slice(0, 2).map(({ id }) => id)).toEqual([
            "test-trip-00",
            "test-trip-01",
        ]);
        expect(firstPage.body.pagination).toMatchObject({
            page: 1,
            limit: 10,
            totalItems: 23,
            totalPages: 3,
            hasNextPage: true,
            hasPreviousPage: false,
        });
        expect(secondPage.body.pagination).toMatchObject({
            page: 2,
            hasNextPage: true,
            hasPreviousPage: true,
        });
        expect(singleItemPage.body.data).toHaveLength(1);
        expect(singleItemPage.body.pagination.limit).toBe(1);
        expect(maximumPage.body.data).toHaveLength(20);
        expect(maximumPage.body.pagination.limit).toBe(20);
        expect(filteredSecondPage.status).toBe(200);
        expect(filteredSecondPage.body.data).toHaveLength(10);
        expect(filteredSecondPage.body.pagination).toMatchObject({
            page: 2,
            limit: 10,
            totalItems: 23,
            totalPages: 3,
            hasNextPage: true,
            hasPreviousPage: true,
        });
        expect(filteredSecondPage.body.metadata.filters).toEqual({
            region: "central",
            season: "autumn",
            q: "TEST",
        });
        expect(filteredSecondPage.body.metadata.sort).toEqual({
            by: "distance",
            order: "desc",
        });
    });

    test("GET /api/trips validates pagination and sorting query parameters", async () => {
        const invalidQueries = [
            ["?page=0", "page", "page must be a positive integer."],
            ["?page=1.5", "page", "page must be a positive integer."],
            ["?page=-1", "page", "page must be a positive integer."],
            ["?page=", "page", "page must be a positive integer."],
            ["?page=1%0A", "page", "page must be a positive integer."],
            ["?limit=%20", "limit", "limit must be a number between 1 and 20."],
            ["?page=1&page=2", "page", "page must be provided only once."],
            ["?limit=0", "limit", "limit must be a number between 1 and 20."],
            ["?limit=21", "limit", "limit must be a number between 1 and 20."],
            ["?limit=2.5", "limit", "limit must be a number between 1 and 20."],
            ["?sortBy=unknown", "sortBy", "sortBy must be one of name, region, bestSeason, distance, or id."],
            ["?sortOrder=up", "sortOrder", "sortOrder must be asc or desc."],
        ];

        for (const [query, field, message] of invalidQueries) {
            const response = await request(app).get(`/api/trips${query}`);
            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                errors: [{ field, message }],
            });
            expect(response.body).not.toHaveProperty("pagination");
        }

        const multipleErrors = await request(app).get(
            "/api/trips?sortOrder=up&limit=21&page=0&sortBy=unknown"
        );
        expect(multipleErrors.status).toBe(400);
        expect(multipleErrors.body.errors.map(({ field }) => field)).toEqual([
            "page",
            "limit",
            "sortBy",
            "sortOrder",
        ]);
    });

    test("GET /api/trips sorts numerically and returns an empty valid out-of-range page", async () => {
        const ascendingNames = await request(app).get("/api/trips?sortBy=name");
        const descendingNames = await request(app)
            .get("/api/trips?sortBy=name&sortOrder=desc");
        const descending = await request(app)
            .get("/api/trips?sortBy=distance&sortOrder=desc");
        const outOfRange = await request(app).get("/api/trips?page=2&limit=20");

        expect(ascendingNames.status).toBe(200);
        expect(descendingNames.status).toBe(200);
        expect(ascendingNames.body.data.map(({ id }) => id)).not.toEqual(
            descendingNames.body.data.map(({ id }) => id)
        );
        for (const sortBy of ["region", "bestSeason", "distance", "id"]) {
            const response = await request(app).get(`/api/trips?sortBy=${sortBy}`);
            expect(response.status).toBe(200);
            expect(response.body.metadata.sort).toEqual({ by: sortBy, order: "asc" });
        }
        expect(descending.status).toBe(200);
        expect(descending.body.data.map(({ distance }) => distance)).toEqual(
            [...descending.body.data.map(({ distance }) => distance)].sort((a, b) => b - a)
        );
        expect(descending.body.metadata.sort).toEqual({
            by: "distance",
            order: "desc",
        });
        expect(outOfRange.status).toBe(200);
        expect(outOfRange.body.data).toEqual([]);
        expect(outOfRange.body.pagination).toMatchObject({
            page: 2,
            limit: 20,
            totalItems: 6,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: true,
        });
    });

    test("GET /api/trips filters by canonical region and season and searches both text fields", async () => {
        const byRegion = await request(app).get("/api/trips?region=%20CENTRAL%20");
        const bySeason = await request(app).get("/api/trips?season=AUTUMN");
        const combined = await request(app).get(
            "/api/trips?region=central&season=AUTUMN&q=alpine&page=1&sortBy=distance"
        );
        const descriptionMatch = await request(app).get(
            "/api/trips?q=NORTHERN%20ALPS"
        );

        expect(byRegion.status).toBe(200);
        expect(byRegion.body.data).toHaveLength(2);
        expect(byRegion.body.metadata.filters).toEqual({ region: "central" });
        expect(bySeason.status).toBe(200);
        expect(bySeason.body.data).toHaveLength(3);
        expect(bySeason.body.metadata.filters).toEqual({ season: "autumn" });
        expect(combined.status).toBe(200);
        expect(combined.body.data.map(({ id }) => id)).toEqual(["alpine-panorama"]);
        expect(combined.body.pagination).toMatchObject({
            totalItems: 1,
            totalPages: 1,
        });
        expect(combined.body.metadata.filters).toEqual({
            region: "central",
            season: "autumn",
            q: "alpine",
        });
        expect(combined.body.metadata.sort).toEqual({
            by: "distance",
            order: "asc",
        });
        expect(combined.body.metadata.availableFilters.regions).toHaveLength(4);
        expect(descriptionMatch.status).toBe(200);
        expect(descriptionMatch.body.data.map(({ id }) => id)).toEqual([
            "gorge-explorer",
        ]);
    });

    test("GET /api/trips returns empty results for valid unmatched filters and literal searches", async () => {
        const incompatibleFilters = await request(app)
            .get("/api/trips?region=central&season=spring");
        const unmatchedSearch = await request(app).get("/api/trips?q=not-a-trip");
        const literalRegexCharacters = await request(app).get("/api/trips?q=%2E%2A");
        const whitespaceFilters = await request(app)
            .get("/api/trips?region=%20%20&season=%20&q=%20");

        for (const response of [
            incompatibleFilters,
            unmatchedSearch,
            literalRegexCharacters,
            whitespaceFilters,
        ]) {
            expect(response.status).toBe(200);
            expect(response.body.data).toEqual([]);
            expect(response.body.pagination).toMatchObject({
                totalItems: 0,
                totalPages: 0,
                hasNextPage: false,
                hasPreviousPage: false,
            });
        }
        expect(incompatibleFilters.body.metadata.filters).toEqual({
            region: "central",
            season: "spring",
        });
        expect(whitespaceFilters.status).toBe(200);
        expect(whitespaceFilters.body.data).toHaveLength(6);
        expect(whitespaceFilters.body.metadata.filters).toEqual({});
    });

    test("GET /api/trips rejects unknown, repeated, and overlong filter/search values", async () => {
        const invalidCases = [
            [
                "/api/trips?region=unknown",
                "region",
                "region must match an available trip region.",
            ],
            [
                "/api/trips?season=unknown",
                "season",
                "season must match an available trip season.",
            ],
            [
                `/api/trips?q=${"x".repeat(101)}`,
                "q",
                "q must be at most 100 characters.",
            ],
            [
                `/api/trips?region=${"x".repeat(51)}`,
                "region",
                "region must match an available trip region.",
            ],
            [
                `/api/trips?season=${"x".repeat(31)}`,
                "season",
                "season must match an available trip season.",
            ],
            [
                "/api/trips?region=central&region=northern",
                "region",
                "region must be provided only once.",
            ],
        ];

        for (const [url, field, message] of invalidCases) {
            const response = await request(app).get(url);
            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                errors: [{ field, message }],
            });
            expect(response.body).not.toHaveProperty("data");
            expect(response.body).not.toHaveProperty("pagination");
            expect(response.body).not.toHaveProperty("metadata");
        }

        const multipleErrors = await request(app).get(
            `/api/trips?q=${"x".repeat(101)}&sortBy=unknown&season=unknown&region=unknown`
        );
        expect(multipleErrors.status).toBe(400);
        expect(multipleErrors.body.errors.map(({ field }) => field)).toEqual([
            "region",
            "season",
            "q",
            "sortBy",
        ]);

        const unicodeBoundary = await request(app)
            .get("/api/trips")
            .query({ q: "😀".repeat(100) });
        expect(unicodeBoundary.status).toBe(200);
        expect(unicodeBoundary.body.metadata.filters.q).toBe("😀".repeat(100));

        const overlongUnicode = await request(app)
            .get("/api/trips")
            .query({ q: "😀".repeat(101) });
        expect(overlongUnicode.status).toBe(400);
        expect(overlongUnicode.body.errors).toEqual([
            {
                field: "q",
                message: "q must be at most 100 characters.",
            },
        ]);
    });

    test("GET /api/trips/:id returns one trip or a not-found error", async () => {
        const response = await request(app).get("/api/trips/alpine-panorama");
        const missingResponse = await request(app).get("/api/trips/not-a-trip");

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            id: "alpine-panorama",
            name: "Alpine Panorama Express",
        });
        expect(response.body).not.toHaveProperty("_id");
        expect(response.body).not.toHaveProperty("__v");
        expect(missingResponse.status).toBe(404);
        expect(missingResponse.body).toEqual({ error: "Trip not found" });
    });

    test("trip schema enforces month and image path constraints", async () => {
        const validTrip = {
            id: "test-trip",
            name: "Test Trip",
            description: "A test trip description",
            region: "central",
            startStation: "nagoya",
            endStation: "toyama",
            duration: "4.5 hours",
            distance: 180,
            highlights: ["Mountain views"],
            bestSeason: "autumn",
            operatingMonths: [4, 5, 6],
            imageUrl: "/images/routes/test-trip.png",
        };

        await expect(new Trip(validTrip).validate()).resolves.toBeUndefined();

        const { validationError: duplicateMonthsError } = await validateDocument(new Trip({
            ...validTrip,
            operatingMonths: [4, 4],
        }));
        expect(duplicateMonthsError.errors.operatingMonths).toBeDefined();

        const { validationError: fractionalMonthError } = await validateDocument(new Trip({
            ...validTrip,
            operatingMonths: [4.5],
        }));
        expect(fractionalMonthError.errors.operatingMonths).toBeDefined();

        const { validationError: invalidImageError } = await validateDocument(new Trip({
            ...validTrip,
            imageUrl: "javascript:alert(1)",
        }));
        expect(invalidImageError.errors.imageUrl).toBeDefined();
    });
});

describe("Trip-related routes", () => {
    test("schedule endpoint behavior and status codes remain intact", async () => {
        const allSchedules = await request(app)
            .get("/api/trips/alpine-panorama/schedules");
        const filteredSchedules = await request(app)
            .get("/api/trips/alpine-panorama/schedules?month=4");
        const unsupportedMonth = await request(app)
            .get("/api/trips/winter-wetlands/schedules?month=4");
        const invalidMonth = await request(app)
            .get("/api/trips/alpine-panorama/schedules?month=13");
        const missingTrip = await request(app)
            .get("/api/trips/not-a-trip/schedules");

        expect(allSchedules.status).toBe(200);
        expect(allSchedules.body).toHaveLength(2);
        expect(filteredSchedules.status).toBe(200);
        expect(filteredSchedules.body).toHaveLength(2);
        expect(unsupportedMonth.status).toBe(200);
        expect(unsupportedMonth.body).toEqual([]);
        expect(invalidMonth.status).toBe(400);
        expect(invalidMonth.body).toEqual({
            error: "month must be a whole number from 1 to 12",
        });
        expect(missingTrip.status).toBe(404);
        expect(missingTrip.body).toEqual({ error: "Trip not found" });
    });

    test("trip list and details pages render using trip API data", async () => {
        const listResponse = await request(app).get("/trips");
        const detailsResponse = await request(app).get("/trips/alpine-panorama");
        const missingResponse = await request(app).get("/trips/not-a-trip");

        expect(listResponse.status).toBe(200);
        expect(listResponse.text).toContain('id="trip-card-template"');
        expect(listResponse.text).toContain('id="trips-loading"');
        expect(listResponse.text).toContain('id="trips-previous"');
        expect(listResponse.text).toContain('id="trips-next"');
        expect(listResponse.text).toContain('id="trip-sort-by"');
        expect(listResponse.text).toContain('id="trip-search"');
        expect(listResponse.text).toContain('id="trips-result-count"');
        expect(listResponse.text).toContain('id="trips-active-filters"');
        expect(listResponse.text).not.toContain("Alpine Panorama Express");
        expect(detailsResponse.status).toBe(200);
        expect(detailsResponse.text).toContain("Alpine Panorama Express");
        expect(missingResponse.status).toBe(404);
        expect(missingResponse.text).toContain("Page Not Found");
    });

    test("booking, submission, and confirmation routes remain functional", async () => {
        const bookingPage = await request(app).get("/trips/booking/1");
        const bookingResponse = await request(app)
            .post("/trips/book")
            .type("form")
            .send(
                "scheduleId=1&tripId=alpine-panorama&ticketClass=standard&selectedDay=monday" +
                    "&passengers%5B0%5D%5BfirstName%5D=Test&passengers%5B0%5D%5BlastName%5D=Passenger" +
                    "&passengers%5B0%5D%5Bemail%5D=test%40example.com" +
                    "&passengers%5B0%5D%5Bphone%5D=%2B1%20555-0100"
            );

        expect(bookingPage.status).toBe(200);
        expect(bookingPage.text).toContain('action="/trips/book"');
        expect(bookingResponse.status).toBe(302);
        expect(bookingResponse.headers.location).toMatch(/^\/trips\/confirmation\//);

        const confirmationResponse = await request(app).get(bookingResponse.headers.location);
        expect(confirmationResponse.status).toBe(200);
        expect(confirmationResponse.text).toContain("Test Passenger");
    });
});
