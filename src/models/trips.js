import trip from "./schemas/trips.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sortFilterValues = (values) =>
    values.sort((left, right) =>
        left.toLowerCase().localeCompare(right.toLowerCase()) ||
        left.localeCompare(right)
    );

export async function getTripById(id) {
    return trip.findOne({ id }).select("-_id -__v").lean();
}

export async function createTrip(tripData) {
    const existing = await trip.findOne({ id: tripData.id }).lean();
    if (existing) {
        const duplicateError = new Error("Trip already exists");
        duplicateError.code = 11000;
        throw duplicateError;
    }

    const created = await trip.create(tripData);
    const publicTrip = created.toObject();
    delete publicTrip._id;
    delete publicTrip.__v;
    return publicTrip;
}

export async function updateTrip(id, tripData) {
    return trip.findOneAndUpdate(
        { id },
        { $set: tripData },
        {
            returnDocument: "after",
            runValidators: true,
            context: "query",
        }
    ).select("-_id -__v").lean();
}

export async function deleteTrip(id) {
    return trip.findOneAndDelete({ id }).lean();
}

export async function getTripFilterOptions() {
    const [regions, seasons] = await Promise.all([
        trip.distinct("region"),
        trip.distinct("bestSeason"),
    ]);

    return {
        regions: sortFilterValues(regions.filter((value) => typeof value === "string")),
        seasons: sortFilterValues(seasons.filter((value) => typeof value === "string")),
    };
}

export async function getAllTrips({
    page,
    limit,
    sortBy,
    sortOrder,
    region,
    season,
    q,
}) {
    const direction = sortOrder === "desc" ? -1 : 1;
    const offset = (page - 1) * limit;
    const match = {};

    if (region) {
        match.region = {
            $regex: `^${escapeRegex(region)}$`,
            $options: "i",
        };
    }

    if (season) {
        match.bestSeason = {
            $regex: `^${escapeRegex(season)}$`,
            $options: "i",
        };
    }

    if (q) {
        const searchPattern = escapeRegex(q);
        match.$or = [
            { name: { $regex: searchPattern, $options: "i" } },
            { description: { $regex: searchPattern, $options: "i" } },
        ];
    }

    const sort = sortBy === "distance"
        ? { distance: direction, id: 1 }
        : sortBy === "id"
            ? { __sortValue: direction, id: direction }
            : { __sortValue: direction, id: 1 };
    const pipeline = [
        { $match: match },
        {
            $addFields: {
                __sortValue: {
                    $toLower: { $toString: `$${sortBy}` },
                },
            },
        },
        { $sort: sort },
        { $skip: offset },
        { $limit: limit },
        { $project: { _id: 0, __v: 0, __sortValue: 0 } },
    ];

    const [data, totalItems] = await Promise.all([
        trip.aggregate(pipeline),
        trip.countDocuments(match),
    ]);

    return { data, totalItems };
}
