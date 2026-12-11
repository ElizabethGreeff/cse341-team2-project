import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";

const tripIds = (response) => response.body.data.map((trip) => trip.id);

describe("Trips API pagination and search", () => {
    test("GET /api/trips page 1 and page 2 return distinct pages of 4 and 2 trips", async () => {
        const firstPage = await request(app).get("/api/trips?page=1&limit=4");
        const secondPage = await request(app).get("/api/trips?page=2&limit=4");

        expect(firstPage.status).toBe(200);
        expect(firstPage.body.data).toHaveLength(4);
        expect(firstPage.body.pagination).toEqual({
            page: 1,
            limit: 4,
            totalItems: 6,
            totalPages: 2,
            hasNextPage: true,
            hasPreviousPage: false,
        });

        expect(secondPage.status).toBe(200);
        expect(secondPage.body.data).toHaveLength(2);
        expect(secondPage.body.pagination).toEqual({
            page: 2,
            limit: 4,
            totalItems: 6,
            totalPages: 2,
            hasNextPage: false,
            hasPreviousPage: true,
        });

        const firstIds = tripIds(firstPage);
        const secondIds = tripIds(secondPage);
        expect(firstIds).not.toEqual(secondIds);
        expect(firstIds.some((id) => secondIds.includes(id))).toBe(false);
        expect(secondIds).toEqual(
            expect.arrayContaining(["sakura-valley", "winter-wetlands"])
        );
    });

    test("GET /api/trips filters central region records and reports filtered metadata", async () => {
        const response = await request(app).get("/api/trips?region=central&limit=10");

        expect(response.status).toBe(200);
        expect(tripIds(response)).toEqual(
            expect.arrayContaining(["alpine-panorama", "gorge-explorer"])
        );
        expect(response.body.data).toHaveLength(2);
        expect(response.body.pagination).toMatchObject({
            page: 1,
            limit: 10,
            totalItems: 2,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
        });
        expect(response.body.metadata.filters).toEqual({ region: "central" });
        expect(response.body.metadata.availableFilters).toEqual({
            regions: ["central", "hokkaido", "kansai", "northern"],
            seasons: ["autumn", "spring", "summer", "winter"],
        });
    });

    test("GET /api/trips applies case-insensitive season filtering with a canonical result", async () => {
        const response = await request(app).get("/api/trips?season=AUTUMN&limit=10");

        expect(response.status).toBe(200);
        expect(tripIds(response)).toEqual(
            expect.arrayContaining([
                "alpine-panorama",
                "gorge-explorer",
                "romantic-gorge",
            ])
        );
        expect(response.body.data).toHaveLength(3);
        expect(response.body.pagination).toMatchObject({
            totalItems: 3,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
        });
        expect(response.body.metadata.filters).toEqual({ season: "autumn" });
    });

    test("GET /api/trips keyword search matches trip names or descriptions", async () => {
        const nameSearch = await request(app).get("/api/trips?q=Gorge&limit=10");
        const descriptionSearch = await request(app)
            .get("/api/trips?q=NORTHERN%20ALPS&limit=10");

        expect(nameSearch.status).toBe(200);
        expect(tripIds(nameSearch)).toEqual(
            expect.arrayContaining(["gorge-explorer", "romantic-gorge"])
        );
        expect(nameSearch.body.data).toHaveLength(2);
        expect(nameSearch.body.pagination).toMatchObject({
            totalItems: 2,
            totalPages: 1,
        });
        expect(nameSearch.body.metadata.filters).toEqual({ q: "Gorge" });

        expect(descriptionSearch.status).toBe(200);
        expect(tripIds(descriptionSearch)).toEqual(["gorge-explorer"]);
        expect(descriptionSearch.body.pagination.totalItems).toBe(1);
    });

    test("GET /api/trips combines filters and search and counts only matching trips", async () => {
        const response = await request(app).get(
            "/api/trips?region=central&season=AUTUMN&q=alpine&page=1&limit=10&sortBy=distance&sortOrder=asc"
        );

        expect(response.status).toBe(200);
        expect(tripIds(response)).toEqual(["alpine-panorama"]);
        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
        });
        expect(response.body.metadata.filters).toEqual({
            region: "central",
            season: "autumn",
            q: "alpine",
        });
        expect(response.body.metadata.sort).toEqual({
            by: "distance",
            order: "asc",
        });
    });

    test("GET /api/trips no-match search returns 200 with empty pagination metadata", async () => {
        const response = await request(app)
            .get("/api/trips?q=no-such-trip-987&limit=10");

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false,
        });
        expect(response.body.metadata.filters).toEqual({
            q: "no-such-trip-987",
        });
        expect(response.body.metadata.availableFilters).toEqual({
            regions: ["central", "hokkaido", "kansai", "northern"],
            seasons: ["autumn", "spring", "summer", "winter"],
        });
    });

    test("GET /api/trips invalid or repeated filter and pagination values return 400", async () => {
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
                "/api/trips?page=0",
                "page",
                "page must be a positive integer.",
            ],
            [
                "/api/trips?limit=21",
                "limit",
                "limit must be a number between 1 and 20.",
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
    });
});
