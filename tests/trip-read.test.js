import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";

describe("Trips API read endpoints", () => {
    test("GET /api/trips returns the 6 seeded trips with pagination and public fields", async () => {
        const response = await request(app).get("/api/trips");

        expect(response.status).toBe(200);
        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.body.data).toHaveLength(6);
        expect(response.body.data).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    id: "alpine-panorama",
                    name: "Alpine Panorama Express",
                    description: "Journey through the Japanese Alps with stunning mountain views and traditional villages.",
                    region: "central",
                    distance: 180,
                    bestSeason: "autumn",
                    imageUrl: "/images/routes/alpine-panorama.png",
                }),
            ])
        );

        for (const trip of response.body.data) {
            expect(trip).toEqual(
                expect.objectContaining({
                    id: expect.any(String),
                    name: expect.any(String),
                    description: expect.any(String),
                    region: expect.any(String),
                    distance: expect.any(Number),
                    bestSeason: expect.any(String),
                    imageUrl: expect.any(String),
                })
            );
            expect(trip).not.toHaveProperty("_id");
            expect(trip).not.toHaveProperty("__v");
        }

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 6,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
        });
        expect(response.body.metadata.sort).toEqual({
            by: "name",
            order: "asc",
        });
        expect(response.body.metadata.availableFilters).toEqual({
            regions: ["central", "hokkaido", "kansai", "northern"],
            seasons: ["autumn", "spring", "summer", "winter"],
        });
        expect(response.body.metadata.filters).toEqual({});
    });

    test("GET /api/trips/alpine-panorama returns the known seeded trip", async () => {
        const response = await request(app).get("/api/trips/alpine-panorama");

        expect(response.status).toBe(200);
        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.body).toMatchObject({
            id: "alpine-panorama",
            name: "Alpine Panorama Express",
            description: "Journey through the Japanese Alps with stunning mountain views and traditional villages.",
            region: "central",
            startStation: "nagoya",
            endStation: "toyama",
            distance: 180,
            duration: "4.5 hours",
            bestSeason: "autumn",
            imageUrl: "/images/routes/alpine-panorama.png",
        });
        expect(response.body).not.toHaveProperty("_id");
        expect(response.body).not.toHaveProperty("__v");
    });

    test("GET /api/trips/missing-trip returns a not-found JSON response", async () => {
        const response = await request(app).get("/api/trips/missing-trip");

        expect(response.status).toBe(404);
        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.body).toEqual({ error: "Trip not found" });
    });
});
