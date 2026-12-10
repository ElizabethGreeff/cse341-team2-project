# Feature Set 1: Trip List Pagination

**Specification version:** 2.0  

## Goal

Paginate `GET /api/trips` and update `/trips` so its client-side JavaScript fetches and displays only the requested page. The API defaults to 10 records per page and permits a maximum of 20. The page UI continues to move through results 10 at a time by requesting `limit=10`.

## Scope

- Add page-based pagination to `GET /api/trips`.
- Return result metadata on every successful response, including empty results.
- Add Previous/Next controls and a current-page indicator to `/trips`.
- Provide deterministic, selectable sorting.
- Preserve existing trip card content and `/trips/{id}` links.
- Document the complete endpoint contract in OpenAPI 3 / swagger-jsdoc.

## API contract

### `GET /api/trips`

#### Query parameters

| Parameter | Type | Required | Default | Validation |
| --- | --- | --- | --- | --- |
| `page` | Integer | No | `1` | Positive base-10 integer |
| `limit` | Integer | No | `10` | Integer from `1` through `20` |
| `sortBy` | String | No | `name` | One of `name`, `region`, `bestSeason`, `distance`, `id` |
| `sortOrder` | String | No | `asc` | Exactly `asc` or `desc` |

`page` and `limit` must contain decimal digits only (no sign, decimal point, whitespace-only value, array, or repeated parameter). `sortBy` and `sortOrder` are case-sensitive and must occur at most once. Invalid values return HTTP `400`. Unknown query parameters are ignored for forward compatibility.

The endpoint sorts string values case-insensitively and sorts `distance` numerically. Append `id` ascending as a stable tie-breaker unless sorting by `id`. Apply sorting before pagination. Use a database query with `skip`/`limit` or equivalent; do not load the complete collection and slice it in application memory.

#### Success: `200 OK`

Return JSON with `data`, `pagination`, and `metadata`:

```json
{
  "data": [
    {
      "id": "alpine-panorama",
      "name": "Alpine Panorama Express",
      "description": "Journey through the Japanese Alps with stunning mountain views and traditional villages.",
      "region": "central",
      "startStation": "nagoya",
      "endStation": "toyama",
      "duration": "4.5 hours",
      "distance": 180,
      "highlights": ["Mount Tateyama views", "Hida River gorge"],
      "bestSeason": "autumn",
      "operatingMonths": [4, 5, 6, 7, 8, 9, 10, 11],
      "imageUrl": "/images/routes/alpine-panorama.png"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "totalItems": 6,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "metadata": {
    "sort": {
      "by": "name",
      "order": "asc"
    }
  }
}
```
#### Errors

Return `400 Bad Request` with an `errors` array. Include one object per invalid parameter, in query-parameter order:

```json
{
  "errors": [
    {
      "field": "limit",
      "message": "limit must be a number between 1 and 20."
    }
  ]
}
```

| Invalid field | Message |
| --- | --- |
| `page` | `page must be a positive integer.` |
| `limit` | `limit must be a number between 1 and 20.` |
| `sortBy` | `sortBy must be one of name, region, bestSeason, distance, or id.` |
| `sortOrder` | `sortOrder must be asc or desc.` |
| Repeated parameter | `<field> must be provided only once.` |

Do not include pagination metadata on a rejected request. If the database query fails, return HTTP `500`:

```json
{ "error": "Failed to fetch trips" }
```

## Client behavior on `/trips`

- Fetch `/api/trips?page=1&limit=10` on initial load unless a valid page/sort is present in the URL.
- Render only `data`; show loading, error, and empty states.
- Display Previous/Next controls and a page indicator. Disable Previous when `hasPreviousPage` is false and Next when `hasNextPage` is false.
- Page changes request the corresponding server page without reloading the document.
- Store `page`, `sortBy`, and `sortOrder` in the URL using the History API; restore valid values on reload and preserve unrelated query parameters.
- Provide a sort control for the allowed fields and ascending/descending order. Changing sort resets the page to 1.
- Keep the page UI at 10 results per request by default. A page-size selector is not required in this PR.
- If an API request fails or has an invalid response shape, show an error state rather than a success-shaped empty state.
- Render API values through safe DOM APIs (`textContent`/text nodes), and encode IDs in details links.

## OpenAPI documentation

Document `GET /api/trips` with optional `page`, `limit`, `sortBy`, and `sortOrder` parameters, defaults, constraints, and examples. Document the complete `200` response envelope, including pagination and sorting metadata, plus the `400` field-error array and generic `500` body. Swagger must match runtime behavior.

## Efficiency and safety considerations

- Enforce `limit <= 20` on the server regardless of client behavior.
- Sort deterministically before applying pagination.
- Use a database count for `totalItems` and a database-limited result query. Count and page retrieval may observe concurrent writes independently; snapshot consistency is not required.
- Do not interpolate query parameters into database operators or arbitrary sort objects; validate sort fields against the allow-list.
- Return only public trip fields and generic server errors.

## Acceptance and test plan

1. Verify omitted parameters return page 1, limit 10, at most 10 records, and correct pagination/sort metadata.
2. Verify requested `limit` constrains the response size; specifically test limits 1, 10, and 20.
3. Verify with more than 10 records that page 2 has different records from page 1 and that stable sorting produces no duplicates/omissions for an unchanged dataset.
4. Verify pagination metadata includes `page`, `limit`, `totalItems`, `totalPages`, `hasNextPage`, and `hasPreviousPage` with correct values.
5. Verify an empty collection returns `data: []`, `totalItems: 0`, `totalPages: 0`, and both page flags false on page 1.
6. Verify a valid page beyond the last page returns `200` with empty data and correct totals.
7. Verify invalid, missing-value, repeated, signed, decimal, zero, negative, nonnumeric, and over-maximum `page`/`limit` values return `400`; assert exact `errors` fields/messages.
8. Verify each supported sort changes order as expected, defaults are reported, unsupported sorts return `400`, and ties are stable.
9. Verify database failures return generic `500` without internal details.
10. Verify Swagger query parameters and response/error schemas/examples match the contract.
11. Verify `/trips` renders 10 records per request, updates pagination controls from the response, pages without document reload, restores URL state, and handles loading/error/empty states.
12. Run automated tests locally; manually exercise the paginated API and `/trips` on a deployed test/staging environment after implementation.