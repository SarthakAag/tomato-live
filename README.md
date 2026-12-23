
# Tomato Live

A real-time food delivery backend built with Node.js, TypeScript, Express, PostgreSQL, Prisma, Redis and BullMQ.

## Overview

Tomato Live manages the food delivery lifecycle, from customer order creation to restaurant confirmation, payment verification, rider assignment and live delivery tracking.

The project follows a modular monolith architecture with separate API and background worker processes.

## Key Features

- JWT-based authentication and role-based authorization.
- Customer order creation with idempotency protection.
- Restaurant order acceptance, preparation and cancellation.
- HMAC-signed and idempotent payment webhooks.
- Redis GEO-based nearby rider discovery.
- Asynchronous rider dispatch using BullMQ.
- Rider offer acceptance and delivery lifecycle management.
- Server-Sent Events (SSE) for live order tracking.
- AI-powered customer support using the Gnani API.
- Health and readiness endpoints.
- Interactive OpenAPI documentation.
- Integration and unit tests.
- Docker-based local deployment.

## Technology Stack

| Component | Technology |
|---|---|
| Runtime | Node.js |
| Language | TypeScript |
| API | Express.js |
| Database | PostgreSQL |
| ORM | Prisma |
| Cache and geolocation | Redis |
| Background jobs | BullMQ |
| Authentication | JWT and bcrypt |
| Validation | Zod |
| API documentation | Swagger / OpenAPI |
| Testing | Jest and Supertest |
| AI support | Gnani API |
| Containerization | Docker Compose |

## Architecture

```text
Customer / Restaurant / Rider
              |
              v
         Express API
              |
      +-------+--------+
      |       |        |
      v       v        v
 PostgreSQL  Redis   SSE Tracking
      |       |
      v       v
    Outbox  BullMQ
              |
              v
       Dispatch Worker
              |
              v
        Rider Offers
```

## Prerequisites

- Node.js 22 or later
- npm
- Docker Desktop
- Git

## Local Setup

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd tomato-live
```

### 2. Install dependencies

```bash
npm ci
```

### 3. Configure environment variables

Copy the example environment file:

```bash
copy .env.example .env
```

Update `.env` with your local PostgreSQL, Redis, JWT, webhook and Gnani API configuration.

Never commit `.env` or expose API secrets.

### 4. Start PostgreSQL and Redis

```bash
docker compose up -d postgres redis
```

### 5. Generate Prisma Client and run migrations

```bash
npm run db:generate
npm run db:migrate
```

### 6. Start the API

```bash
npm run dev
```

### 7. Start the background worker

In another terminal:

```bash
npm run dev:worker
```

## Docker Deployment

Build and start the complete local stack:

```bash
docker compose up -d --build
```

Check service status:

```bash
docker compose ps
```

View API logs:

```bash
docker compose logs -f api
```

View worker logs:

```bash
docker compose logs -f worker
```

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register user |
| POST | `/api/auth/login` | User login |
| GET | `/api/auth/me` | Current user |
| POST | `/api/orders` | Create order |
| GET | `/api/orders/:id` | Get order |
| GET | `/api/menu/:restaurantId` | Get restaurant menu |
| GET | `/api/restaurants/orders` | Restaurant orders |
| POST | `/api/restaurants/orders/:orderId/status` | Update restaurant order status |
| POST | `/api/payments/webhook` | Payment webhook |
| POST | `/api/riders/location` | Update rider location |
| GET | `/api/riders/:id/offers` | Get rider offers |
| POST | `/api/riders/:id/offers/:offerId/accept` | Accept rider offer |
| POST | `/api/riders/:id/orders/:orderId/status` | Update delivery status |
| GET | `/api/orders/:id/track` | Live order tracking |
| POST | `/api/support/ask` | AI customer support |

## API Documentation

When the API is running:

- Swagger UI: `http://localhost:3000/docs`
- OpenAPI JSON: `http://localhost:3000/docs-json`
- Health: `http://localhost:3000/health`
- Readiness: `http://localhost:3000/ready`

## Testing

Run the test suite:

```bash
npm test
```

Build the TypeScript project:

```bash
npm run build
```

## Environment Variables

Refer to `.env.example` for the required environment variable names.

## Project Status

Core API functionality, order lifecycle, payment processing, rider dispatch, live tracking, AI support, integration testing, Docker setup and Swagger documentation have been implemented.

Public production deployment and production-scale validation are separate deployment steps.

## License

MIT
```
