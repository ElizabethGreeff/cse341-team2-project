import trip from "./schemas/trips.js";

export async function getTripById(id) {
    return trip.findOne({ id }).select("-_id -__v").lean();
}

export async function getAllTrips({ page, limit, sortBy, sortOrder }) {
    const direction = sortOrder === "desc" ? -1 : 1;
    const offset = (page - 1) * limit;
    const sort = sortBy === "distance"
        ? { distance: direction, id: 1 }
        : sortBy === "id"
            ? { __sortValue: direction, id: direction }
            : { __sortValue: direction, id: 1 };
    const pipeline = [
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
        trip.countDocuments({}),
    ]);

    return { data, totalItems };
}
