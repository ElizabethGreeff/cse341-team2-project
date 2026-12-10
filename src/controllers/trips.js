import {
    createTrip as createTripRecord,
    deleteTrip as deleteTripRecord,
    getAllTrips as findAllTrips,
    getTripFilterOptions as findTripFilterOptions,
    getTripById as findTripById,
    updateTrip as updateTripRecord,
} from "../models/trips.js";

const sortFields = ["name", "region", "bestSeason", "distance", "id"];
const queryFields = ["page", "limit", "region", "season", "q", "sortBy", "sortOrder"];

function validateListQuery(query) {
    const values = {
        page: 1,
        limit: 10,
        sortBy: "name",
        sortOrder: "asc",
    };
    const errors = [];

    for (const field of queryFields) {
        const value = query[field];
        if (value === undefined) {
            continue;
        }

        if (Array.isArray(value) || typeof value !== "string") {
            errors.push({
                field,
                message: `${field} must be provided only once.`,
            });
            continue;
        }

        if (field === "page" || field === "limit") {
            if (!/^\d+$/.test(value) || value.trim() !== value) {
                errors.push({
                    field,
                    message: field === "page"
                        ? "page must be a positive integer."
                        : "limit must be a number between 1 and 20.",
                });
                continue;
            }

            const number = Number(value);
            const isValidPage = field === "page" &&
                Number.isSafeInteger(number) &&
                number > 0;
            const isValidLimit = field === "limit" &&
                Number.isInteger(number) &&
                number >= 1 &&
                number <= 20;

            if (!isValidPage && !isValidLimit) {
                errors.push({
                    field,
                    message: field === "page"
                        ? "page must be a positive integer."
                        : "limit must be a number between 1 and 20.",
                });
                continue;
            }

            values[field] = number;
            continue;
        }

        if (field === "region" || field === "season" || field === "q") {
            const normalized = value.trim();
            if (!normalized) {
                continue;
            }

            const length = Array.from(normalized).length;
            const maxLength = field === "region" ? 50 : field === "season" ? 30 : 100;
            if (length > maxLength) {
                const message = field === "q"
                    ? "q must be at most 100 characters."
                    : field === "region"
                        ? "region must match an available trip region."
                        : "season must match an available trip season.";
                errors.push({ field, message });
                continue;
            }

            values[field] = normalized;
            continue;
        }

        if (field === "sortBy" && !sortFields.includes(value)) {
            errors.push({
                field,
                message: "sortBy must be one of name, region, bestSeason, distance, or id.",
            });
            continue;
        }

        if (field === "sortOrder" && value !== "asc" && value !== "desc") {
            errors.push({
                field,
                message: "sortOrder must be asc or desc.",
            });
            continue;
        }

        values[field] = value;
    }

    if (!Number.isSafeInteger((values.page - 1) * values.limit) &&
        !errors.some((error) => error.field === "page")) {
        errors.push({
            field: "page",
            message: "page must be a positive integer.",
        });
    }

    errors.sort(
        (left, right) => queryFields.indexOf(left.field) - queryFields.indexOf(right.field)
    );

    return { values, errors };
}

export async function getTripById(req, res) {
    try {
        const trip = await findTripById(req.params.id);

        if (!trip) {
            return res.status(404).json({
                error: "Trip not found",
            });
        }

        return res.status(200).json(trip);
    } catch (error) {
        console.error("Error fetching trip:", error);

        return res.status(500).json({
            error: "Failed to fetch trip",
        });
    }
}

export async function createTrip(req, res) {
    try {
        const created = await createTripRecord(req.body);
        return res.status(201).json(created);
    } catch (error) {
        console.error("Error creating trip:", error);

        if (error?.code === 11000) {
            return res.status(409).json({ error: "Trip already exists" });
        }

        if (error?.name === "ValidationError") {
            return res.status(400).json({ error: "Invalid trip data" });
        }

        return res.status(500).json({ error: "Failed to create trip" });
    }
}

export async function updateTrip(req, res) {
    try {
        const tripData = { ...req.body };
        delete tripData.id;
        delete tripData._id;
        delete tripData.__v;

        const updated = await updateTripRecord(req.params.id, tripData);
        if (!updated) {
            return res.status(404).json({ error: "Trip not found" });
        }

        return res.status(200).json(updated);
    } catch (error) {
        console.error("Error updating trip:", error);

        if (error?.name === "ValidationError") {
            return res.status(400).json({ error: "Invalid trip data" });
        }

        return res.status(500).json({ error: "Failed to update trip" });
    }
}

export async function deleteTrip(req, res) {
    try {
        const deleted = await deleteTripRecord(req.params.id);
        if (!deleted) {
            return res.status(404).json({ error: "Trip not found" });
        }

        return res.status(200).json({ message: "Trip deleted successfully" });
    } catch (error) {
        console.error("Error deleting trip:", error);
        return res.status(500).json({ error: "Failed to delete trip" });
    }
}

export async function getAllTrips(req, res) {
    const { values, errors } = validateListQuery(req.query);

    try {
        const availableFilters = await findTripFilterOptions();
        const filters = {};

        for (const field of ["region", "season"]) {
            if (!values[field] || errors.some((error) => error.field === field)) {
                continue;
            }

            const options = field === "region"
                ? availableFilters.regions
                : availableFilters.seasons;
            const canonicalValue = options.find(
                (option) => option.toLowerCase() === values[field].toLowerCase()
            );

            if (!canonicalValue) {
                errors.push({
                    field,
                    message: field === "region"
                        ? "region must match an available trip region."
                        : "season must match an available trip season.",
                });
                continue;
            }

            values[field] = canonicalValue;
            filters[field] = canonicalValue;
        }

        if (values.q) {
            filters.q = values.q;
        }

        if (errors.length > 0) {
            errors.sort(
                (left, right) =>
                    queryFields.indexOf(left.field) - queryFields.indexOf(right.field)
            );
            return res.status(400).json({ errors });
        }

        const { data, totalItems } = await findAllTrips(values);
        const totalPages = Math.ceil(totalItems / values.limit);

        return res.status(200).json({
            data,
            pagination: {
                page: values.page,
                limit: values.limit,
                totalItems,
                totalPages,
                hasNextPage: values.page < totalPages,
                hasPreviousPage: values.page > 1,
            },
            metadata: {
                filters,
                availableFilters,
                sort: {
                    by: values.sortBy,
                    order: values.sortOrder,
                },
            },
        });
    } catch (error) {
        console.error("Error fetching trips:", error);

        return res.status(500).json({
            error: "Failed to fetch trips",
        });
    }
}

export async function tripDetailsPage(req, res) {
    const details = await findTripById(req.params.tripId);

    if (!details) {
        return res.status(404).render("errors/404", {
            title: "Page Not Found",
        });
    }

    return res.render("trips/details", {
        title: "Trip Details",
        details,
    });
}

export function listTripsPage(req, res) {
    return res.render("trips/list", {
        title: "Scenic Train Trips",
    });
}
