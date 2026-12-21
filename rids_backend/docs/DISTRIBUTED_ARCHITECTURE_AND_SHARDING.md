# RIDS CAPTAIN — Multi-Region Distributed Architecture & MongoDB Atlas Sharding

## 1. Honest Engineering Stance on 1,000,000 RPS Target
- A single Node.js/NestJS process cannot serve 1,000,000 RPS.
- **1,000,000 aggregate RPS** is an infrastructure-wide multi-region engineering target achieved ONLY by horizontally scaling:
  - **Edge CDN/WAF + Anycast Load Balancing** absorbing static/TLS termination & DDoS scrubbing.
  - **Stateless Microservice Pods (`CAPTAIN_SERVICE_GROUP`)** across Mumbai (`ap-south-1`), Hyderabad (`ap-south-2`), and NCR (`ap-south-3`) behind Kubernetes HPAs (`infra/k8s/captain-microservices-hpa.yaml`).
  - **Redis Cluster (Multi-AZ TLS)** handling 65%+ hot GPS reads/writes, deduplication, and OTP caches without touching MongoDB.
  - **Apache Kafka (64 partitions on `captain.location.updated`)** buffering high-velocity asynchronous writes & dispatch events.
  - **MongoDB Atlas Sharded M60+ Cluster** distributing writes across shards cleanly.
- No 1M RPS capacity claim is made until progressive distributed k6 load tests (`load-tests/k6-progressive-suite.js`) pass at `1k -> 10k -> 50k -> 100k -> 250k -> 500k -> 1M` RPS.

---

## 2. Shard Key Analysis (`scripts/atlas-sharding-setup.js`)

| Collection | Shard Key | Why This Prevents Hot Shards |
|---|---|---|
| `captain_users`, `captain_wallets`, `captain_earnings`, `financial_ledger` | `{ captainUuid: "hashed" }` | Uniform 64-bit hash dispersion across all shards; avoids monotonic timestamp hotspots. |
| `captain_locations`, `captain_availability` | `{ workingCity: 1, captainUuid: 1 }` | Enables zone-sharding by Indian city/region while keeping shard chunk cardinality high via `captainUuid`. |
| `captain_location_history` | `{ captainUuid: "hashed" }` | Batched bulk writes spread evenly across shards; 90-day TTL index expires old telemetry automatically. |
| `captain_ride_requests` | `{ bookingUuid: "hashed" }` | Spreads dispatch spikes evenly across shards while keeping per-booking lookup targeted to 1 shard. |

---

## 3. All 17 Independently Scalable Microservices
Managed via `CAPTAIN_SERVICE_GROUP` (`src/microservices.main.ts` & `src/captain-platform/microservices/service-registry.ts`):
`auth-service`, `profile-service`, `verification-service`, `vehicle-service`, `gps-ingestion-service`, `availability-service`, `ride-request-service`, `dispatch-engine-service`, `auto-accept-service`, `earnings-service`, `wallet-service`, `subscription-service`, `payment-service`, `notification-service`, `privacy-service`, `security-monitoring-service`, `audit-logging-service`.
