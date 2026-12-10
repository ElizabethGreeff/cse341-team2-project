import { Router } from 'express';
import {
  getSchedulesForTrip,
  getSchedulesForTripAndMonth
} from '../controllers/schedules.js';
import {
  getAllTrips,
  getTripById
} from '../controllers/trips.js';
import {
    createTrip,
    deleteTrip,
    getAllTrips,
    getTripById,
    updateTrip,
} from "../controllers/trips.js";
import { requireApiRole } from "../middleware/auth.js";
  getUsers,
  updateUser,
  deleteUser
} from '../controllers/users.js';

const router = Router();

/**
 * @swagger
 * components:
 *   schemas:
 *     Trip:
 *       type: object
 *       required:
 *         - id
 *         - name
 *         - description
 *         - region
 *         - startStation
 *         - endStation
 *         - duration
 *         - distance
 *         - highlights
 *         - bestSeason
 *         - operatingMonths
 *         - imageUrl
 *       properties:
 *         id:
 *           type: string
 *           example: alpine-panorama
 *         name:
 *           type: string
 *           example: Alpine Panorama Express
 *         description:
 *           type: string
 *         region:
 *           type: string
 *         startStation:
 *           type: string
 *         endStation:
 *           type: string
 *         duration:
 *           type: string
 *         distance:
 *           type: number
 *           minimum: 0
 *           description: Distance in kilometers
 *         highlights:
 *           type: array
 *           minItems: 1
 *           items:
 *             type: string
 *         bestSeason:
 *           type: string
 *         operatingMonths:
 *           type: array
 *           minItems: 1
 *           uniqueItems: true
 *           items:
 *             type: integer
 *             minimum: 1
 *             maximum: 12
 *         imageUrl:
 *           type: string
 *           pattern: ^/images/
 *     TripError:
 *       type: object
 *       required:
 *         - error
 *       properties:
 *         error:
 *           type: string
 *     TripListResponse:
 *       type: object
 *       required:
 *         - data
 *         - pagination
 *         - metadata
 *       properties:
 *         data:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Trip'
 *         pagination:
 *           type: object
 *           required:
 *             - page
 *             - limit
 *             - totalItems
 *             - totalPages
 *             - hasNextPage
 *             - hasPreviousPage
 *           properties:
 *             page:
 *               type: integer
 *               example: 1
 *             limit:
 *               type: integer
 *               example: 10
 *             totalItems:
 *               type: integer
 *               example: 6
 *             totalPages:
 *               type: integer
 *               example: 1
 *             hasNextPage:
 *               type: boolean
 *               example: false
 *             hasPreviousPage:
 *               type: boolean
 *               example: false
 *         metadata:
 *           type: object
 *           required:
 *             - filters
 *             - availableFilters
 *             - sort
 *           properties:
 *             filters:
 *               type: object
 *               properties:
 *                 region:
 *                   type: string
 *                   example: central
 *                 season:
 *                   type: string
 *                   example: autumn
 *                 q:
 *                   type: string
 *                   example: alpine
 *             availableFilters:
 *               type: object
 *               required:
 *                 - regions
 *                 - seasons
 *               properties:
 *                 regions:
 *                   type: array
 *                   items:
 *                     type: string
 *                   example: [central, hokkaido, kansai, northern]
 *                 seasons:
 *                   type: array
 *                   items:
 *                     type: string
 *                   example: [autumn, spring, summer, winter]
 *             sort:
 *               type: object
 *               required:
 *                 - by
 *                 - order
 *               properties:
 *                 by:
 *                   type: string
 *                   enum: [name, region, bestSeason, distance, id]
 *                   example: name
 *                 order:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: asc
 *     TripValidationError:
 *       type: object
 *       required:
 *         - errors
 *       properties:
 *         errors:
 *           type: array
 *           items:
 *             type: object
 *             required:
 *               - field
 *               - message
 *             properties:
 *               field:
 *                 type: string
 *                 enum: [page, limit, region, season, q, sortBy, sortOrder]
 *               message:
 *                 type: string
 */
/**
 * @swagger
 * /api/trips:
 *   get:
 *     tags:
 *       - Trips
 *     summary: Get a paginated, sorted list of trips
 *     description: Returns a page of trips matching optional region, season, and literal name/description search filters. Filter choices are case-insensitive; string sorting is also case-insensitive, with trip ID ascending as the tie-breaker unless sorting by ID.
 *     parameters:
 *       - in: query
 *         name: page
 *         required: false
 *         description: Positive base-10 page number.
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         example: 2
 *       - in: query
 *         name: limit
 *         required: false
 *         description: Number of trips per page; the maximum is 20.
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 20
 *           default: 10
 *         example: 10
 *       - in: query
 *         name: region
 *         required: false
 *         description: Trimmed, case-insensitive exact match against an available trip region. Blank values are ignored.
 *         schema:
 *           type: string
 *           maxLength: 50
 *         example: central
 *       - in: query
 *         name: season
 *         required: false
 *         description: Trimmed, case-insensitive exact match against an available trip season. Blank values are ignored.
 *         schema:
 *           type: string
 *           maxLength: 30
 *         example: autumn
 *       - in: query
 *         name: q
 *         required: false
 *         description: Trimmed, case-insensitive literal substring search against trip names or descriptions. Blank values are ignored.
 *         schema:
 *           type: string
 *           maxLength: 100
 *         example: alpine
 *       - in: query
 *         name: sortBy
 *         required: false
 *         description: Field used to sort results.
 *         schema:
 *           type: string
 *           enum: [name, region, bestSeason, distance, id]
 *           default: name
 *         example: distance
 *       - in: query
 *         name: sortOrder
 *         required: false
 *         description: Sort direction.
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: asc
 *         example: desc
 *     responses:
 *       200:
 *         description: Trips returned successfully, including empty results. Pagination totals count only filtered/search-matching trips; available filter values are from the full collection.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripListResponse'
 *             examples:
 *               emptyCollection:
 *                 summary: Empty result set
 *                 value:
 *                   data: []
 *                   pagination:
 *                     page: 1
 *                     limit: 10
 *                     totalItems: 0
 *                     totalPages: 0
 *                     hasNextPage: false
 *                     hasPreviousPage: false
 *                   metadata:
 *                     filters: {}
 *                     availableFilters:
 *                       regions: []
 *                       seasons: []
 *                     sort:
 *                       by: name
 *                       order: asc
 *       400:
 *         description: Invalid parameters return field/message errors in query-parameter order; repeated values return a provided-only-once error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripValidationError'
 *             examples:
 *               invalidLimit:
 *                 summary: Limit outside the supported range
 *                 value:
 *                   errors:
 *                     - field: limit
 *                       message: limit must be a number between 1 and 20.
 *               invalidPage:
 *                 summary: Page is not a positive integer
 *                 value:
 *                   errors:
 *                     - field: page
 *                       message: page must be a positive integer.
 *               invalidSortBy:
 *                 summary: Unsupported sort field
 *                 value:
 *                   errors:
 *                     - field: sortBy
 *                       message: sortBy must be one of name, region, bestSeason, distance, or id.
 *               invalidSortOrder:
 *                 summary: Unsupported sort direction
 *                 value:
 *                   errors:
 *                     - field: sortOrder
 *                       message: sortOrder must be asc or desc.
 *               invalidRegion:
 *                 summary: Region is not available
 *                 value:
 *                   errors:
 *                     - field: region
 *                       message: region must match an available trip region.
 *               invalidSeason:
 *                 summary: Season is not available
 *                 value:
 *                   errors:
 *                     - field: season
 *                       message: season must match an available trip season.
 *               invalidSearch:
 *                 summary: Search term is too long
 *                 value:
 *                   errors:
 *                     - field: q
 *                       message: q must be at most 100 characters.
 *               repeatedParameter:
 *                 summary: A parameter was repeated
 *                 value:
 *                   errors:
 *                     - field: page
 *                       message: page must be provided only once.
 *       500:
 *         description: Failed to fetch trips
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripError'
 */
router.get('/trips', getAllTrips);

/**
 * @swagger
 * /api/trips:
 *   post:
 *     tags:
 *       - Trips
 *     summary: Create a trip
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Trip'
 *     responses:
 *       201:
 *         description: Trip created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Trip'
 *       400:
 *         description: Invalid trip data
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripError'
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Administrator role required
 *       409:
 *         description: A trip with the submitted id already exists
 *       500:
 *         description: Failed to create trip
 */
router.post("/trips", requireApiRole("admin"), createTrip);

/**
 * @swagger
 * /api/trips/{id}:
 *   get:
 *     tags:
 *       - Trips
 *     summary: Get a trip by ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Unique trip identifier
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Trip returned successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Trip'
 *       404:
 *         description: Trip not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripError'
 *       500:
 *         description: Failed to fetch trip
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TripError'
 */
router.get('/trips/:id', getTripById);

/**
 * @swagger
 * /api/trips/{id}:
 *   put:
 *     tags:
 *       - Trips
 *     summary: Update a trip
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Trip updated successfully
 *       400:
 *         description: Invalid trip data
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Administrator role required
 *       404:
 *         description: Trip not found
 *       500:
 *         description: Failed to update trip
 *   delete:
 *     tags:
 *       - Trips
 *     summary: Delete a trip
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Trip deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Trip deleted successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Administrator role required
 *       404:
 *         description: Trip not found
 *       500:
 *         description: Failed to delete trip
 */
router.put("/trips/:id", requireApiRole("admin"), updateTrip);
router.delete("/trips/:id", requireApiRole("admin"), deleteTrip);

/**
 * @swagger
 * /api/trips/{id}/schedules:
 *   get:
 *     tags:
 *       - Schedules
 *     summary: Get schedules for a trip
 *     description: Returns all schedules for a trip, or schedules for a specific month when the month query parameter is provided.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Unique trip identifier
 *         schema:
 *           type: string
 *       - in: query
 *         name: month
 *         required: false
 *         description: Month number from 1 to 12
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 12
 *     responses:
 *       200:
 *         description: Schedules returned successfully
 *       400:
 *         description: Invalid month query parameter
 *       404:
 *         description: Trip not found
 *       500:
 *         description: Failed to fetch schedules
 */
router.get('/trips/:id/schedules', (req, res) => {
  if (req.query.month !== undefined) {
    return getSchedulesForTripAndMonth(req, res);
  }

  return getSchedulesForTrip(req, res);
});

/**
 * @openapi
 * /api/users:
 *   get:
 *     summary: Get users visible to the authenticated user (all users for admins, own record for customers)
 *     tags:
 *       - Users
 *     responses:
 *       200:
 *         description: Array of safe user objects (without passwordHash)
 *       401:
 *         description: Authentication required
 *       500:
 *         description: Unable to retrieve users
 */
router.get('/users', requireApiLogin, getUsers);

/**
 * @openapi
 * /api/users/{id}:
 *   put:
 *     summary: Update a user's details (self or admin; only admins may change roles)
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - displayName
 *               - username
 *               - email
 *             properties:
 *               displayName:
 *                 type: string
 *               username:
 *                 type: string
 *               email:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum:
 *                   - customer
 *                   - admin
 *     responses:
 *       200:
 *         description: User updated successfully
 *       400:
 *         description: Invalid user id or fields
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Forbidden
 *       404:
 *         description: User not found
 *       409:
 *         description: Duplicate username or email
 *       500:
 *         description: Unable to update user
 */
router.put('/users/:id', requireApiLogin, updateUser);

/**
 * @openapi
 * /api/users/{id}:
 *   delete:
 *     summary: Delete a user account (self or admin)
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Authenticated user deleted their own account and session was cleared
 *       204:
 *         description: User deleted by an administrator
 *       400:
 *         description: Invalid user id
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Forbidden
 *       404:
 *         description: User not found
 *       500:
 *         description: Unable to delete user
 */
router.delete('/users/:id', requireApiLogin, deleteUser);

export default router;
