import bcrypt from "bcrypt";
import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import Role from "../src/models/schemas/roles.js";
import User from "../src/models/schemas/users.js";

const customerCredentials = {
    email: "customer.write@example.test",
    password: "Customer123!",
};

const adminCredentials = {
    email: "admin.write@example.test",
    password: "Admin123!",
};

const createTestUsers = async () => {
    const customerRole = await Role.findOne({ name: "customer" });
    const adminRole = await Role.findOne({ name: "admin" });

    await User.create([
        {
            displayName: "Write Customer",
            username: "write-customer",
            email: customerCredentials.email,
            passwordHash: await bcrypt.hash(customerCredentials.password, 10),
            role: customerRole._id,
        },
        {
            displayName: "Write Admin",
            username: "write-admin",
            email: adminCredentials.email,
            passwordHash: await bcrypt.hash(adminCredentials.password, 10),
            role: adminRole._id,
        },
    ]);
};

const login = async (credentials) => {
    const agent = request.agent(app);
    const response = await agent
        .post("/login")
        .type("form")
        .send(credentials);

    expect(response.status).toBe(302);
    return agent;
};

const validTrip = {
    id: "test-write-trip",
    name: "Test Write Trip",
    description: "A temporary trip created by the write API test.",
    region: "central",
    startStation: "nagoya",
    endStation: "toyama",
    duration: "3 hours",
    distance: 125,
    highlights: ["Test mountain views"],
    bestSeason: "autumn",
    operatingMonths: [4, 5, 6],
    imageUrl: "/images/routes/test-write-trip.png",
};

describe("Trips API administrator write endpoints", () => {
    test("signed-out create, update, and delete requests return 401", async () => {
        const createResponse = await request(app)
            .post("/api/trips")
            .send(validTrip);
        const updateResponse = await request(app)
            .put("/api/trips/alpine-panorama")
            .send({ name: "Unauthorized Update" });
        const deleteResponse = await request(app)
            .delete("/api/trips/alpine-panorama");

        expect(createResponse.status).toBe(401);
        expect(createResponse.body).toEqual({
            message: "Authentication required",
        });
        expect(updateResponse.status).toBe(401);
        expect(updateResponse.body).toEqual({
            message: "Authentication required",
        });
        expect(deleteResponse.status).toBe(401);
        expect(deleteResponse.body).toEqual({
            message: "Authentication required",
        });

        const trip = await getDb().collection("trips").findOne({
            id: "alpine-panorama",
        });
        expect(trip.name).toBe("Alpine Panorama Express");
    });

    test("customer create, update, and delete requests return 403", async () => {
        await createTestUsers();
        const agent = await login(customerCredentials);

        const createResponse = await agent
            .post("/api/trips")
            .send(validTrip);
        const updateResponse = await agent
            .put("/api/trips/alpine-panorama")
            .send({ name: "Customer Update" });
        const deleteResponse = await agent
            .delete("/api/trips/alpine-panorama");

        expect(createResponse.status).toBe(403);
        expect(createResponse.body).toEqual({ message: "Forbidden" });
        expect(updateResponse.status).toBe(403);
        expect(updateResponse.body).toEqual({ message: "Forbidden" });
        expect(deleteResponse.status).toBe(403);
        expect(deleteResponse.body).toEqual({ message: "Forbidden" });

        const db = getDb();
        expect(await db.collection("trips").findOne({ id: validTrip.id })).toBeNull();
        expect((await db.collection("trips").findOne({
            id: "alpine-panorama",
        })).name).toBe("Alpine Panorama Express");
    });

    test("administrator can create a trip and it is saved to the temporary database", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);

        const response = await agent
            .post("/api/trips")
            .send(validTrip);

        expect(response.status).toBe(201);
        expect(response.body).toMatchObject({
            id: validTrip.id,
            name: validTrip.name,
            description: validTrip.description,
            region: validTrip.region,
            distance: validTrip.distance,
            bestSeason: validTrip.bestSeason,
            imageUrl: validTrip.imageUrl,
        });
        expect(response.body).not.toHaveProperty("_id");
        expect(response.body).not.toHaveProperty("__v");

        const saved = await getDb().collection("trips").findOne({
            id: validTrip.id,
        });
        expect(saved).toMatchObject({
            id: validTrip.id,
            name: validTrip.name,
            description: validTrip.description,
            region: validTrip.region,
            distance: validTrip.distance,
            bestSeason: validTrip.bestSeason,
            operatingMonths: validTrip.operatingMonths,
        });
    });

    test("administrator create rejects an invalid trip body", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);

        const response = await agent
            .post("/api/trips")
            .send({ id: "invalid-trip", name: "" });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: "Invalid trip data" });
        expect(await getDb().collection("trips").findOne({
            id: "invalid-trip",
        })).toBeNull();
    });

    test("administrator create rejects a duplicate stable trip id", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);

        const response = await agent
            .post("/api/trips")
            .send({
                ...validTrip,
                id: "alpine-panorama",
                name: "Duplicate Alpine Trip",
            });

        expect(response.status).toBe(409);
        expect(response.body).toEqual({ error: "Trip already exists" });
        expect((await getDb().collection("trips").findOne({
            id: "alpine-panorama",
        })).name).toBe("Alpine Panorama Express");
    });

    test("administrator can update a seeded trip and the database contains the changes", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);
        const changes = {
            name: "Alpine Panorama Updated",
            distance: 185,
            description: "Updated temporary alpine trip description.",
        };

        const response = await agent
            .put("/api/trips/alpine-panorama")
            .send(changes);

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            id: "alpine-panorama",
            name: changes.name,
            distance: changes.distance,
            description: changes.description,
            region: "central",
            bestSeason: "autumn",
        });
        expect(response.body).not.toHaveProperty("_id");
        expect(response.body).not.toHaveProperty("__v");

        const saved = await getDb().collection("trips").findOne({
            id: "alpine-panorama",
        });
        expect(saved).toMatchObject(changes);
    });

    test("administrator update of an unknown trip id returns 404", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);

        const response = await agent
            .put("/api/trips/missing-trip")
            .send({ name: "Missing Trip Update" });

        expect(response.status).toBe(404);
        expect(response.body).toEqual({ error: "Trip not found" });
    });

    test("administrator can delete a trip and it is removed from the temporary database", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);
        await getDb().collection("trips").insertOne(validTrip);

        const response = await agent
            .delete("/api/trips/test-write-trip");

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            message: "Trip deleted successfully",
        });
        expect(await getDb().collection("trips").findOne({
            id: "test-write-trip",
        })).toBeNull();
    });

    test("administrator delete of an unknown trip id returns 404", async () => {
        await createTestUsers();
        const agent = await login(adminCredentials);

        const response = await agent
            .delete("/api/trips/missing-trip");

        expect(response.status).toBe(404);
        expect(response.body).toEqual({ error: "Trip not found" });
    });
});
