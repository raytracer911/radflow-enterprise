# RADFLOW ENTERPRISE V1.0 - CORE TECHNICAL BASELINE & OVERRIDES

## 1. ARCHITECTURAL FOUNDATION
- **Architecture Style**: Modular Monolith (Strict boundary isolation per module)
- **Frontend Stack**: Next.js (Latest stable LTS, TypeScript, Tailwind CSS, PWA capability)
- **Backend Stack**: NestJS (TypeScript, Prisma ORM, REST API v1 + WebSockets)
- **Database & Cache**: PostgreSQL 16+ (Relational, snake_case notation) & Redis (Session, Rate limiting, Notification queue)
- **Deployment**: Docker Compose containerization (Frontend, Backend, PostgreSQL, Redis, Nginx Proxy)

## 2. CRITICAL SCHEMA OVERRIDES & RECONCILIATIONS
To resolve design variations between early ERD models and final structural schemas, all code generation, Prisma templates, and database migrations must comply strictly with these four adjustments:

### Rule 1: Schema Specification Naming Authority
- Disregard the table naming rules in earlier ERD drafts. Use TDD Volume 13 as the absolute blueprint for entity models and database attributes.
- Use strict `snake_case` column matching. 
- Technologists' profile records must use separate `first_name` and `last_name` columns (per Volume 13) instead of a combined `full_name` metric.
- Personnel contact entries must use `mobile_number` and surgical timing fields must use `scheduled_time`.

### Rule 2: Shift Template Structural Correction
- In TDD Volume 13, Section 13 (`Table: shifts`), ignore the duplicate overlapping block that defines qualification ledgers (`qualification_id`, `valid_from`, `valid_to`).
- Define the `shifts` table strictly as a clean master template ledger utilizing these attributes: `id` (UUID), `name` (VARCHAR), `start_time` (TIME), `end_time` (TIME), `duration_hours` (INTEGER), `shift_type` (VARCHAR), and `created_at` (TIMESTAMP).

### Rule 3: Cross-Module Relational Enforcement
- To support the event state models defined in TDD Volume 17, automatically inject an explicit foreign key column named `assignment_id UUID NULL` directly into the structural column parameters for both the `emergency_requests` and `theatre_requests` destination tables. 
- This enables downstream automated assignments to cleanly map child requests directly back to the central engine tracking router.

### Rule 4: Immutable Mutation Auditing Metadata
- To satisfy the auditing and compliance tracking parameters mapped in TDD Volume 17 Section 49, inject an explicit `reason TEXT NULL` tracking attribute directly into the schema columns list for both the `assignment_history` and `audit_logs` tracking tables.
- This text parameter must hold the text explanation payload passed during manual state alterations, technician rejections, or supervisor forced overrides.