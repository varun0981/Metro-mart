# MetroMart — Cloud-Native Microservices Grocery Marketplace

**MetroMart** is a full-stack, US-based online supermarket and grocery marketplace (inspired by Target, Whole Foods, and Instacart) built with a clean microservices architecture designed to run locally via Docker Compose and transition cleanly to cloud/Kubernetes environments later (all connection strings, ports, and secrets are driven strictly via environment variables).

---

## Architecture Overview

```
                    ┌─────────────────────────┐
                    │   Frontend (React+Vite) │
                    │   Nginx :80 (Host :3000)│
                    └────────────┬────────────┘
                                 │ HTTP (VITE_API_URL)
                                 ▼
                    ┌─────────────────────────┐
                    │       API Gateway       │
                    │  Express Proxy :8000    │
                    │ CORS · Rate Limit · JWT │
                    └─┬───┬───┬───┬───┬───┬───┘
        ┌─────────────┘   │   │   │   │   └──────────────────┐
        ▼                 ▼   │   ▼   ▼                      ▼
 ┌─────────────┐  ┌──────────┴┐ ┌──────────┐ ┌───────────┐ ┌──────────────────┐
 │ auth-service│  │catalog-svc│ │cart-svc  │ │order-svc  │ │notification-wrkr │
 │    :3001    │  │   :3002   │ │  :3003   │ │   :3004   │ │      :3006       │
 └──────┬──────┘  └───┬───┬───┘ └────┬─────┘ └─┬───┬─────┘ └────────▲─────────┘
        │             │   │          │         │   │                │
        │             │   │          │         │   │  ┌───────────┐ │
        │             │   │          │         │   └─►│payment-svc│ │
        │             │   │          │         │      │   :3005   │ │
        ▼             ▼   ▼          ▼         ▼      └─────┬─────┘ │
 ┌──────────────────────┐ ┌───────────────┐  ┌──────────────▼───────┴──┐
 │    PostgreSQL 16     │ │    Redis 7    │  │        RabbitMQ 3       │
 │ auth_db · catalog_db │ │  Cart state   │  │   metromart.events      │
 │ order_db · payment_db│ │ Catalog cache │  │ order.created           │
 └──────────────────────┘ └───────────────┘  │ payment.completed       │
                                             └─────────────────────────┘
```

---

## Service & Port Map

| Service | Host Port | Container Port | Tech Stack | Backing Store |
| :--- | :---: | :---: | :--- | :--- |
| `frontend` | `3000` | `80` | React 18, Vite 6, Tailwind CSS, Nginx | — |
| `api-gateway` | `8000` | `8000` | Express, `http-proxy-middleware`, Rate Limit, JWT | Proxies all APIs |
| `auth-service` | `3001` | `3001` | Express, `bcryptjs`, `jsonwebtoken`, `pg` | PostgreSQL (`auth_db`) |
| `catalog-service` | `3002` | `3002` | Express, `pg`, `redis` (48 seeded products) | PostgreSQL (`catalog_db`) + Redis |
| `cart-service` | `3003` | `3003` | Express, `redis`, JWT / guest session ID | Redis |
| `order-service` | `3004` | `3004` | Express, `pg`, `amqplib` | PostgreSQL (`order_db`) + RabbitMQ |
| `payment-service` | `3005` | `3005` | Express, `pg`, `amqplib`, idempotency keys | PostgreSQL (`payment_db`) + RabbitMQ |
| `notification-worker` | `3006` | `3006` | Node.js, `amqplib`, Express health server | RabbitMQ Consumer |
| `postgres` | `5432` | `5432` | PostgreSQL 16 Alpine | Volume: `postgres_data` |
| `redis` | `6379` | `6379` | Redis 7 Alpine (AOF enabled) | Volume: `redis_data` |
| `rabbitmq` | `5672` / `15672` | `5672` / `15672` | RabbitMQ 3 Management Alpine | Volume: `rabbitmq_data` |

> Every backend service exposes:
> - `GET /health` — liveness check
> - `GET /health/ready` — readiness check verifying PostgreSQL, Redis, and/or RabbitMQ connectivity
> - Graceful shutdown handling for `SIGTERM` and `SIGINT`

---

## Quick Start (Docker Compose)

1. **Navigate to the monorepo root**
   ```bash
   cd metromart
   ```

2. **(Optional) Customize environment variables**
   ```bash
   cp .env.example .env
   ```

3. **Build and start all services**
   ```bash
   docker compose up --build
   ```
   Or run detached:
   ```bash
   docker compose up --build -d
   ```

4. **Verify health**
   ```bash
   docker compose ps
   curl http://localhost:8000/health/ready
   ```

5. **Open MetroMart**
   - **Storefront UI**: http://localhost:3000
   - **API Gateway**: http://localhost:8000
   - **RabbitMQ Management UI**: http://localhost:15672 (default user/pass: `metromart` / `metromart_mq_change_me`)

---

## Demo Account & Test Checkout

`auth-service` automatically seeds a ready-to-use demo shopper account on first startup:
- **Email**: `demo@metromart.com`
- **Password**: `MetroMart123!`

You can also click **"Continue with Demo Account"** inside the Sign In modal or register a brand-new account (guest cart items merge automatically into your user cart on login/signup!).

**Mock Payment Simulation**:
- **Card**: Any card number approves instantly (`4242 4242 4242 4242` pre-filled). A card number ending in **`0002`** simulates a declined transaction (`402`).
- **Apple Pay**: Instant simulated authorization.
- **Cash on Delivery**: Marks payment as `PENDING_COD`.
- **Idempotency**: Duplicate requests sharing the same `Idempotency-Key` header return the cached receipt without double-charging.

---

## Key API Endpoints (via API Gateway `:8000`)

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/me`, `GET/POST/PUT/DELETE /api/auth/addresses`
- **Catalog**: `GET /api/categories`, `GET /api/products?category=&search=&sort=&organic=&sale=`, `GET /api/products/:idOrSlug`
- **Cart**: `GET /api/cart`, `POST /api/cart/items`, `PUT /api/cart/items/:productId`, `DELETE /api/cart/items/:productId`, `DELETE /api/cart`, `POST /api/cart/merge`
- **Orders**: `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `PATCH /api/orders/:id/status`
- **Payments**: `POST /api/payments/process`, `GET /api/payments`, `GET /api/payments/order/:orderId`
- **Notifications**: `GET /api/notifications` (recent events consumed from RabbitMQ by `notification-worker`)

---

## Useful Commands

```bash
# Tail notification-worker logs to watch RabbitMQ events in real time
docker compose logs -f notification-worker

# Stop all containers (preserve database/redis/rabbitmq data)
docker compose down

# Stop and wipe all named volumes for a fresh seed
docker compose down -v
```
