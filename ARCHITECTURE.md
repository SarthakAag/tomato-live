# Tomato Live — System Architecture

## 1. Overview

Tomato Live is a real-time food delivery backend designed as a modular monolith using Node.js, TypeScript, Express, PostgreSQL, Prisma ORM, Redis, and BullMQ.

The system manages the complete food delivery lifecycle, from customer authentication and order placement to payment verification, restaurant processing, rider assignment, and real-time delivery tracking.

The architecture focuses on:
- Reliable order processing and idempotency.
- Secure role-based access control.
- Asynchronous background processing.
- Concurrency-safe rider assignment.
- Real-time order tracking.
- Database-grounded AI customer support.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Runtime | Node.js |
| Language | TypeScript |
| Backend Framework | Express.js |
| Database | PostgreSQL |
| ORM | Prisma |
| Caching and Geospatial Operations | Redis |
| Background Jobs | BullMQ |
| Authentication | JWT and bcrypt |
| Validation | Zod |
| API Documentation | Swagger / OpenAPI |
| Real-time Communication | Server-Sent Events (SSE) |
| AI Integration | Gnani Evon |
| Testing | Jest and Supertest |
| Containerization | Docker |
| Deployment | Render |

## 3. High-Level Architecture

The application follows a modular monolith architecture. The API and background workers are separate processes in development and are configured to run together in the current single-service Render deployment.

```text
                 CLIENT APPLICATIONS
                         |
                         v
                 EXPRESS REST API
                         |
          +--------------+--------------+
          |              |              |
       AUTH           ORDERS         RESTAURANTS
          |              |              |
          +--------------+--------------+
                         |
                         v
                    PRISMA ORM
                         |
                         v
                   POSTGRESQL
                         |
                    OUTBOX EVENTS
                         |
                         v
                   OUTBOX WORKER
                         |
                         v
                    BULLMQ / REDIS
                         |
                         v
                   DISPATCH WORKER
                         |
                 RIDER ASSIGNMENT
                         |
                         v
                  REDIS GEO / SSE
                         |
                         v
                  CUSTOMER TRACKING

                 AI SUPPORT MODULE
                         |
                         v
                 GNANI EVON MODEL
```

## 4. Application Modules

### 4.1 Authentication Module

Provides secure authentication and authorization.

Responsibilities:
- Customer, restaurant, and rider registration.
- User login and JWT generation.
- Password hashing using bcrypt.
- JWT-based authentication middleware.
- Role-based access control.
- Authenticated user profile retrieval.

Supported roles include:
- CUSTOMER
- RESTAURANT
- RIDER

### 4.2 Order Management Module

Handles the customer order lifecycle.

Responsibilities:
- Creating customer orders.
- Validating restaurant and menu item availability.
- Calculating order totals.
- Maintaining order status history.
- Preventing duplicate order creation using idempotency keys.
- Retrieving customer order information.

Order creation is performed transactionally to maintain consistency between orders, order items, payments, status history, and outbox events.

### 4.3 Restaurant Module

Allows restaurant users to manage incoming orders.

Responsibilities:
- Retrieving restaurant orders.
- Accepting eligible orders.
- Marking orders as ready.
- Enforcing valid order status transitions.

Order status progression:

```text
PLACED
   |
   v
ACCEPTED
   |
   v
READY
   |
   v
PICKED_UP
   |
   v
DELIVERED
```

### 4.4 Payment Module

Implements payment webhook processing.

Key capabilities:
- HMAC-based webhook signature verification.
- Payment status updates.
- Duplicate webhook event protection.
- Idempotent payment event processing.
- Dispatch eligibility based on successful payment.

An order becomes eligible for dispatch only when the restaurant marks it READY and payment status is SUCCEEDED.

### 4.5 Rider and Dispatch Module

Responsible for finding and assigning available delivery riders.

Redis GEO is used to identify nearby riders based on geographical coordinates.

The dispatch workflow:
1. An eligible order generates a dispatch event.
2. The background worker processes the event.
3. Nearby available riders are identified.
4. Rider eligibility and capacity are checked.
5. An offer is created for an eligible rider.
6. The rider can accept the offer.
7. An active assignment is created after successful acceptance.

Database constraints and conditional updates help prevent duplicate active assignments and concurrent double allocation.

### 4.6 Real-Time Tracking Module

Uses Server-Sent Events (SSE) to deliver live order updates to customers.

Capabilities:
- Initial order tracking snapshot.
- Rider location updates.
- Order status updates.
- ETA updates.
- Redis Pub/Sub for distributing tracking events across API instances.

The customer receives updates through a persistent SSE connection associated with their order.

### 4.7 AI Customer Support Module

Integrates the Gnani Evon reasoning model for customer support.

The workflow:
1. Authenticates the customer.
2. Retrieves order information from PostgreSQL.
3. Builds verified operational context.
4. Classifies the current delivery stage.
5. Sends the relevant context and customer question to the AI model.
6. Applies response validation and safeguards.
7. Returns an answer grounded in retrieved order information.

The AI support module does not independently invent order or delivery status.

## 5. Background Processing

BullMQ and Redis handle asynchronous processing.

Two background workers are implemented:

**Outbox Worker**
- Processes pending outbox events.
- Publishes events for asynchronous processing.
- Supports decoupling transactional order creation from downstream operations.

**Dispatch Worker**
- Processes dispatch jobs.
- Identifies eligible nearby riders.
- Creates rider offers.
- Handles asynchronous delivery assignment operations.

Separating background processing from HTTP request handling improves responsiveness and supports independent worker execution.

In the current Render deployment, the API and workers run within the same service to avoid additional hosting costs.

## 6. Database Design

PostgreSQL is the primary persistent data store.

Prisma ORM manages database access and schema migrations.

Core entities include:

- User
- Restaurant
- MenuItem
- Order
- OrderItem
- Payment
- OrderStatusHistory
- OutboxEvent
- Rider
- RiderOffer
- Assignment
- PaymentWebhookEvent

Important database design considerations:

- Foreign key relationships maintain referential integrity.
- Transactions protect multi-step order operations.
- Idempotency records prevent duplicate processing.
- Partial unique indexes enforce assignment constraints.
- Status history provides an audit trail of order progression.

## 7. Reliability and Security

The system implements several reliability and security mechanisms:

**Authentication**
- JWT authentication.
- bcrypt password hashing.
- Role-based authorization.

**Order reliability**
- Idempotent order creation.
- Transactional database writes.
- Explicit order status transitions.

**Payment security**
- HMAC webhook signature validation.
- Duplicate event protection.

**Dispatch concurrency**
- Conditional database updates.
- Unique partial indexes for active assignments and pending offers.

**Operational reliability**
- Redis-backed event distribution.
- Graceful shutdown handling.
- Health and readiness endpoints.
- Sensitive request header redaction in logs.

## 8. API Documentation

The API is documented using Swagger UI and OpenAPI.

The interactive documentation provides endpoint descriptions, request schemas, response structures, and JWT authorization support.

Live API documentation:

https://tomato-live-oowh.onrender.com/docs/

## 9. Testing

The project uses Jest and Supertest for automated testing.

Testing covers:
- Authentication and authorization.
- Order creation and idempotency.
- Payment webhook processing.
- Order lifecycle transitions.
- Tracking event distribution.
- Health and readiness checks.
- AI support response validation.

Integration tests use an isolated test database to avoid modifying development data.

## 10. Deployment Architecture

The backend is containerized using Docker and deployed on Render.

The deployment includes:
- Node.js API service.
- Background processing workers.
- PostgreSQL database.
- Redis service.

Health and readiness checks are exposed through:

- `/health`
- `/ready`

Interactive API documentation is available through `/docs/`.

## 11. Future Improvements

Potential improvements include:

- Independent API and worker scaling.
- Durable SSE reconnection and event replay.
- More comprehensive dispatch retry strategies.
- Road-network-based ETA calculations.
- Production-grade payment gateway integration.
- Load testing and performance benchmarking.
- Dedicated monitoring and alerting.

## 12. Conclusion

Tomato Live demonstrates a backend architecture for real-time food delivery, combining transactional database operations, asynchronous job processing, geospatial rider discovery, secure payment webhook handling, and live customer tracking.

The modular architecture keeps business responsibilities separated while allowing the application to be deployed and operated as a single backend system.