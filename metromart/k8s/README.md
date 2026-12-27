# MetroMart — Kubernetes Manifests

Plain, production-ready Kubernetes YAML manifests for deploying **MetroMart** (frontend, API gateway, 6 backend microservices, PostgreSQL 16, Redis 7, RabbitMQ 3, Ingress, and HPAs) into the `metromart` namespace.

> **Prerequisite**: Ensure the local Docker images (`metromart-frontend:latest`, `metromart-api-gateway:latest`, `metromart-auth-service:latest`, `metromart-catalog-service:latest`, `metromart-cart-service:latest`, `metromart-order-service:latest`, `metromart-payment-service:latest`, `metromart-notification-worker:latest`) are built and loaded into your cluster (or update the `image:` fields to point to your container registry).
>
> Replace the placeholder values in `02-secret.yaml` before deploying to staging or production.

---

## Manifest Order

| File | Resources |
| :--- | :--- |
| `00-namespace.yaml` | Namespace `metromart` |
| `01-configmap.yaml` | Shared non-sensitive configuration (`metromart-config`) |
| `02-secret.yaml` | Dev placeholder secrets (`metromart-secret`) |
| `03-postgres.yaml` | `init-db.sql` ConfigMap, 1Gi PVC, PostgreSQL 16 Deployment & Service (`:5432`) |
| `04-redis.yaml` | Redis 7 Deployment & Service (`:6379`) |
| `05-rabbitmq.yaml` | RabbitMQ 3 Management Deployment & Service (`:5672`, `:15672`) |
| `06-auth-service.yaml` | Auth Service Deployment & Service (`:3001`) |
| `07-catalog-service.yaml` | Catalog Service Deployment & Service (`:3002`) |
| `08-cart-service.yaml` | Cart Service Deployment & Service (`:3003`) |
| `09-order-service.yaml` | Order Service Deployment & Service (`:3004`) |
| `10-payment-service.yaml` | Payment Service Deployment & Service (`:3005`) |
| `11-notification-worker.yaml` | Notification Worker Deployment & Service (`:3006`) |
| `12-api-gateway.yaml` | API Gateway Deployment & Service (`:8000`) |
| `13-frontend.yaml` | Frontend (Nginx + React) Deployment & Service (`:80`) |
| `14-ingress.yaml` | NGINX Ingress (`/` → `frontend:80`, `/api` → `api-gateway:8000`) |
| `15-hpa.yaml` | HPAs for `frontend`, `api-gateway`, `catalog-service`, `order-service` (1–5 pods @ 70% CPU) |

---

## Deploy

From the `metromart/` directory:

```bash
# Apply all numbered manifests (avoids non-resource files like kind-config.yaml)
kubectl apply -f k8s/0*.yaml -f k8s/1*.yaml
```

Or apply infrastructure first so databases/queues are ready before services start:

```bash
kubectl apply -f k8s/00-namespace.yaml -f k8s/01-configmap.yaml -f k8s/02-secret.yaml
kubectl apply -f k8s/03-postgres.yaml -f k8s/04-redis.yaml -f k8s/05-rabbitmq.yaml
kubectl rollout status deployment/postgres deployment/redis deployment/rabbitmq -n metromart

kubectl apply -f k8s/0*.yaml -f k8s/1*.yaml
```

---

## Verify Pods, Services, Ingress & HPAs

```bash
# Watch all pods come up Ready
kubectl get pods -n metromart -w

# List Services, PVC, Ingress, and HPAs
kubectl get svc,pvc,ingress,hpa -n metromart

# Check readiness across pods
kubectl rollout status deployment -n metromart

# Inspect events if a pod is Pending/CrashLooping
kubectl get events -n metromart --sort-by=.lastTimestamp

# Tail logs for any service
kubectl logs -f deployment/api-gateway -n metromart
kubectl logs -f deployment/notification-worker -n metromart
kubectl logs -f deployment/catalog-service -n metromart
```

> **Note**: HPAs require `metrics-server` to be installed in your cluster (`kubectl top pods -n metromart` to verify).

---

## Local Access via Port-Forward

If you are not routing traffic through an NGINX Ingress Controller locally, run these in separate terminals:

```bash
# Storefront UI -> http://localhost:3000
kubectl port-forward svc/frontend 3000:80 -n metromart

# API Gateway -> http://localhost:8000 (health: http://localhost:8000/health/ready)
kubectl port-forward svc/api-gateway 8000:8000 -n metromart

# RabbitMQ Management UI -> http://localhost:15672
kubectl port-forward svc/rabbitmq 15672:15672 -n metromart
```

Quick API health check:

```bash
curl http://localhost:8000/health/ready
```

---

## Delete the Stack

```bash
# Delete all MetroMart resources (including the metromart namespace and PVC)
kubectl delete -f k8s/0*.yaml -f k8s/1*.yaml
```

Or remove only the namespace:

```bash
kubectl delete namespace metromart
```
