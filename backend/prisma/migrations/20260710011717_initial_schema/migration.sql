-- CreateEnum
CREATE TYPE "EmergencyPriority" AS ENUM ('Critical', 'High', 'Normal');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(100) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "account_locked_until" TIMESTAMP(6),
    "password_changed_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "password_history" TEXT,
    "last_login_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,
    "fcm_token" VARCHAR(255),
    "sound_enabled" BOOLEAN NOT NULL DEFAULT true,
    "vibration_enabled" BOOLEAN NOT NULL DEFAULT true,
    "staff_id" UUID,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "module" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_members" (
    "id" UUID NOT NULL,
    "employee_number" VARCHAR(50) NOT NULL,
    "user_id" UUID,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "mobile_number" VARCHAR(50) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "department_id" UUID NOT NULL,
    "employment_status" VARCHAR(50) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "designation" VARCHAR(100),
    "department" VARCHAR(100),
    "hire_date" DATE,
    "status" VARCHAR(20) NOT NULL DEFAULT 'Active',
    "availability" VARCHAR(20) NOT NULL DEFAULT 'Available',
    "last_procedure_completed_at" TIMESTAMP(6),
    "active_shift_id" UUID,
    "max_active_assignments" INTEGER NOT NULL DEFAULT 3,
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'Asia/Riyadh',

    CONSTRAINT "staff_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qualifications" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "code" VARCHAR(50),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "qualifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_qualifications" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "qualification_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_from" DATE DEFAULT CURRENT_TIMESTAMP,
    "valid_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "staff_qualifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shifts" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "start_time" TIME(6) NOT NULL,
    "end_time" TIME(6) NOT NULL,
    "duration_hours" INTEGER NOT NULL,
    "shift_type" VARCHAR(50) NOT NULL,
    "is_seasonal" BOOLEAN NOT NULL DEFAULT false,
    "is_ramadan" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'Asia/Riyadh',
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL,
    "assignment_number" VARCHAR(50) NOT NULL DEFAULT 'ASGN-' || substring(gen_random_uuid()::text, 1, 8),
    "assignment_type" VARCHAR(50) NOT NULL,
    "assigned_staff_id" UUID,
    "priority" VARCHAR(50) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'Created',
    "created_by" UUID NOT NULL,
    "source_type" VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
    "description" TEXT,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMP(6),
    "completed_at" TIMESTAMP(6),
    "in_progress_at" TIMESTAMP(6),
    "assignment_time" INTEGER,
    "acceptance_time" INTEGER,
    "completion_time" INTEGER,
    "escalation_count" INTEGER NOT NULL DEFAULT 0,
    "reassignment_count" INTEGER NOT NULL DEFAULT 0,
    "score" DOUBLE PRECISION,
    "score_breakdown" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "theatre_requests" (
    "id" UUID NOT NULL,
    "procedure_name" VARCHAR(255) NOT NULL,
    "theatre_room" VARCHAR(100) NOT NULL,
    "scheduled_datetime" TIMESTAMP(6) NOT NULL,
    "requesting_user_id" UUID NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "assignment_id" UUID,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "c_arm_required" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "patient_id" VARCHAR(50),
    "location" VARCHAR(50),
    "modality" VARCHAR(50),
    "modality_id" UUID,
    "duration_minutes" INTEGER NOT NULL DEFAULT 60,
    "countdown_alert_fired" BOOLEAN,
    "scheduled_time" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "theatre_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_requests" (
    "id" UUID NOT NULL,
    "emergency_number" VARCHAR(50) NOT NULL DEFAULT 'EMERG-' || substring(gen_random_uuid()::text, 1, 8),
    "patient_identifier" VARCHAR(100) NOT NULL,
    "requesting_user_id" UUID NOT NULL,
    "urgency_level" VARCHAR(50) NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "assignment_id" UUID,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "request_type" VARCHAR(100),
    "priority" VARCHAR(100) NOT NULL DEFAULT 'Normal',
    "requested_modality" VARCHAR(50),
    "notes" TEXT,
    "patient_id" VARCHAR(50),
    "location" VARCHAR(255),
    "modality" VARCHAR(50),
    "modality_id" UUID,
    "triage_priority" INTEGER,
    "duration_minutes" INTEGER,
    "is_acknowledged" BOOLEAN,
    "acknowledged_at" TIMESTAMP(6),
    "is_escalated" BOOLEAN,
    "escalated_at" TIMESTAMP(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "emergency_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_history" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "action" VARCHAR(100),
    "user_id" UUID,
    "old_value" JSONB,
    "new_value" JSONB,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "old_status" VARCHAR(50) NOT NULL,
    "new_status" VARCHAR(50) NOT NULL,
    "changed_by" UUID NOT NULL,
    "changed_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "assignment_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(100),
    "module" VARCHAR(100),
    "entity_type" VARCHAR(100),
    "entity_id" UUID,
    "old_value" JSONB,
    "new_value" JSONB,
    "ip_address" VARCHAR(100),
    "device_id" VARCHAR(255),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),
    "reason" TEXT,
    "event_type" VARCHAR(100),
    "actor_id" UUID,
    "payload" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "user_id" UUID NOT NULL,
    "expires_at" TIMESTAMP(6) NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "leave_type_id" UUID,
    "leave_type" VARCHAR(50) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'Pending',
    "reason" TEXT,
    "approved_by" UUID,
    "approved_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_configuration" (
    "id" UUID NOT NULL,
    "key" VARCHAR(150) NOT NULL,
    "value" TEXT NOT NULL,
    "config_key" VARCHAR(150),
    "config_value" TEXT,
    "updated_by" UUID,
    "updated_at" TIMESTAMP(6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "system_configuration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "c_arm_requests" (
    "id" UUID NOT NULL,
    "theatre_request_id" UUID NOT NULL,
    "scheduled_datetime" TIMESTAMP(6) NOT NULL,
    "assigned_staff_id" UUID,
    "reminder_sent" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "theatre_room_id" VARCHAR(50),
    "scheduled_incision_time" TIMESTAMP(6),
    "equipment_status" VARCHAR(50),
    "qualification_lock" BOOLEAN,
    "countdown_alert_fired" BOOLEAN,
    "scheduled_time" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "c_arm_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "notification_type" VARCHAR(100) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "sent_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMP(6),
    "sent_time" TIMESTAMP(6),
    "delivered_time" TIMESTAMP(6),
    "viewed_time" TIMESTAMP(6),
    "acknowledged_time" TIMESTAMP(6),
    "event_type" VARCHAR(100),
    "payload" TEXT,
    "delivery_status" VARCHAR(50),
    "message_id" VARCHAR(255),
    "acknowledged_at" TIMESTAMP(6),
    "category" VARCHAR(50) NOT NULL DEFAULT 'NORMAL',
    "priority" VARCHAR(50) NOT NULL DEFAULT 'NORMAL',
    "viewed_at" TIMESTAMP(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "report_name" VARCHAR(255),
    "report_type" VARCHAR(100) NOT NULL,
    "generated_by" UUID,
    "file_path" TEXT,
    "generated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),
    "name" VARCHAR(150) NOT NULL,
    "data_payload" TEXT NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_templates" (
    "id" UUID NOT NULL,
    "shift_name" VARCHAR(100) NOT NULL,
    "start_time" TIME(6) NOT NULL,
    "end_time" TIME(6) NOT NULL,
    "duration_hours" DECIMAL NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "is_seasonal" BOOLEAN NOT NULL DEFAULT false,
    "is_ramadan" BOOLEAN NOT NULL DEFAULT false,
    "department_id" UUID,
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'Asia/Riyadh',

    CONSTRAINT "shift_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_shifts" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "shift_template_id" UUID,
    "shift_id" UUID,
    "shift_date" DATE NOT NULL,
    "assigned_by" UUID NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_seasonal" BOOLEAN NOT NULL DEFAULT false,
    "is_ramadan" BOOLEAN NOT NULL DEFAULT false,
    "department_id" UUID,
    "status" VARCHAR(50) NOT NULL DEFAULT 'Draft',
    "start_time" TIME(6),
    "end_time" TIME(6),
    "duration_hours" DECIMAL,
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'Asia/Riyadh',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "staff_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_types" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modalities" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "modalities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backups" (
    "id" UUID NOT NULL,
    "backup_type" VARCHAR(50) NOT NULL,
    "backup_size" BIGINT NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "storage_location" TEXT NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "file_name" VARCHAR(255) NOT NULL DEFAULT 'backup.enc',
    "file_size" BIGINT NOT NULL DEFAULT 0,
    "verification_status" VARCHAR(50) NOT NULL DEFAULT 'Verified',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "backups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_health_logs" (
    "id" UUID NOT NULL,
    "service_name" VARCHAR(100) NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "details" JSONB NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_health_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_escalations" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "escalation_level" INTEGER NOT NULL,
    "escalated_to" UUID NOT NULL,
    "escalated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_escalations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_devices" (
    "id" UUID NOT NULL,
    "device_id" VARCHAR(255) NOT NULL,
    "user_id" UUID NOT NULL,
    "browser_type" VARCHAR(255) NOT NULL,
    "operating_system" VARCHAR(50) NOT NULL,
    "fcm_token" TEXT NOT NULL,
    "last_seen" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "device_name" VARCHAR(255),
    "platform" VARCHAR(50) NOT NULL DEFAULT 'CHROME',
    "device_type" VARCHAR(50) NOT NULL DEFAULT 'MOBILE',
    "last_seen_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "notification_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_daily_summary" (
    "id" UUID NOT NULL,
    "summary_date" DATE NOT NULL,
    "assignments_created" INTEGER NOT NULL,
    "assignments_completed" INTEGER NOT NULL,
    "emergency_cases" INTEGER NOT NULL,
    "theatre_cases" INTEGER NOT NULL,
    "c_arm_cases" INTEGER NOT NULL,

    CONSTRAINT "analytics_daily_summary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_engine_logs" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "modality" VARCHAR(50) NOT NULL,
    "candidates" JSONB NOT NULL,
    "scores" JSONB NOT NULL,
    "winner_id" UUID,
    "executed_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_engine_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escalation_tracking" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "escalation_level" INTEGER NOT NULL,
    "target_user_id" UUID NOT NULL,
    "timestamp" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "escalation_tracking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_aggregates" (
    "id" UUID NOT NULL,
    "aggregate_type" VARCHAR(50) NOT NULL,
    "period_start" TIMESTAMP(6) NOT NULL,
    "period_end" TIMESTAMP(6) NOT NULL,
    "department_id" UUID,
    "total_staff" INTEGER NOT NULL DEFAULT 0,
    "active_staff" INTEGER NOT NULL DEFAULT 0,
    "on_leave_staff" INTEGER NOT NULL DEFAULT 0,
    "shift_compliance" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "assignment_load" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "assignments_created" INTEGER NOT NULL DEFAULT 0,
    "assignments_accepted" INTEGER NOT NULL DEFAULT 0,
    "assignments_rejected" INTEGER NOT NULL DEFAULT 0,
    "assignments_completed" INTEGER NOT NULL DEFAULT 0,
    "assignment_success_rate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "emergency_total_count" INTEGER NOT NULL DEFAULT 0,
    "emergency_avg_response_time" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "emergency_escalation_rate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "emergency_avg_completion_time" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "theatre_cases_scheduled" INTEGER NOT NULL DEFAULT 0,
    "theatre_delayed_procedures" INTEGER NOT NULL DEFAULT 0,
    "theatre_cancelled_procedures" INTEGER NOT NULL DEFAULT 0,
    "theatre_utilization_percentage" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "carm_utilization_percentage" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "notifications_delivered" INTEGER NOT NULL DEFAULT 0,
    "user_logins" INTEGER NOT NULL DEFAULT 0,
    "failed_logins" INTEGER NOT NULL DEFAULT 0,
    "permission_violations" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "analytics_aggregates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_error_queue" (
    "id" UUID NOT NULL,
    "raw_message" TEXT NOT NULL,
    "error_reason" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'Pending_Review',
    "retry_attempts" INTEGER NOT NULL DEFAULT 0,
    "timestamp" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_error_queue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "migration_history" (
    "id" UUID NOT NULL,
    "current_version" VARCHAR(50),
    "script_name" VARCHAR(255),
    "executed_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "execution_status" VARCHAR(50),
    "version" VARCHAR(50) NOT NULL DEFAULT 'v1.0',
    "executed_by" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "migration_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uat_defect_ledger" (
    "id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "discovered_by_role" VARCHAR(100) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'Open',
    "severity" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "uat_defect_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escalation_events" (
    "id" UUID NOT NULL,
    "source_type" VARCHAR(50) NOT NULL,
    "source_id" UUID NOT NULL,
    "escalation_level" INTEGER NOT NULL,
    "target_user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "escalation_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_messages" (
    "id" UUID NOT NULL,
    "message_type" VARCHAR(50) NOT NULL,
    "source_system" VARCHAR(100) NOT NULL,
    "raw_message" TEXT NOT NULL,
    "processing_status" VARCHAR(50) NOT NULL,
    "processed_at" TIMESTAMP(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "integration_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_metrics" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "assignment_counts" INTEGER NOT NULL DEFAULT 0,
    "emergency_counts" INTEGER NOT NULL DEFAULT 0,
    "theatre_counts" INTEGER NOT NULL DEFAULT 0,
    "carm_counts" INTEGER NOT NULL DEFAULT 0,
    "average_response_times_ms" BIGINT NOT NULL DEFAULT 0,
    "escalation_counts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "daily_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_metrics" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "assignment_counts" INTEGER NOT NULL DEFAULT 0,
    "emergency_counts" INTEGER NOT NULL DEFAULT 0,
    "theatre_counts" INTEGER NOT NULL DEFAULT 0,
    "carm_counts" INTEGER NOT NULL DEFAULT 0,
    "average_response_times_ms" BIGINT NOT NULL DEFAULT 0,
    "escalation_counts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "monthly_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "yearly_metrics" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "assignment_counts" INTEGER NOT NULL DEFAULT 0,
    "emergency_counts" INTEGER NOT NULL DEFAULT 0,
    "theatre_counts" INTEGER NOT NULL DEFAULT 0,
    "carm_counts" INTEGER NOT NULL DEFAULT 0,
    "average_response_times_ms" BIGINT NOT NULL DEFAULT 0,
    "escalation_counts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(6),

    CONSTRAINT "yearly_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_staff_id_key" ON "users"("staff_id");

-- CreateIndex
CREATE INDEX "users_role_id_idx" ON "users"("role_id");

-- CreateIndex
CREATE INDEX "users_username_idx" ON "users"("username");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_members_employee_number_key" ON "staff_members"("employee_number");

-- CreateIndex
CREATE UNIQUE INDEX "staff_members_user_id_key" ON "staff_members"("user_id");

-- CreateIndex
CREATE INDEX "staff_members_employee_number_idx" ON "staff_members"("employee_number");

-- CreateIndex
CREATE UNIQUE INDEX "qualifications_name_key" ON "qualifications"("name");

-- CreateIndex
CREATE UNIQUE INDEX "qualifications_code_key" ON "qualifications"("code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_qualifications_staff_id_qualification_id_key" ON "staff_qualifications"("staff_id", "qualification_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignments_assignment_number_key" ON "assignments"("assignment_number");

-- CreateIndex
CREATE INDEX "assignments_status_idx" ON "assignments"("status");

-- CreateIndex
CREATE INDEX "assignments_priority_idx" ON "assignments"("priority");

-- CreateIndex
CREATE INDEX "assignments_assignment_number_idx" ON "assignments"("assignment_number");

-- CreateIndex
CREATE UNIQUE INDEX "theatre_requests_assignment_id_key" ON "theatre_requests"("assignment_id");

-- CreateIndex
CREATE INDEX "theatre_requests_scheduled_time_idx" ON "theatre_requests"("scheduled_time");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_requests_emergency_number_key" ON "emergency_requests"("emergency_number");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_requests_assignment_id_key" ON "emergency_requests"("assignment_id");

-- CreateIndex
CREATE INDEX "emergency_requests_patient_identifier_idx" ON "emergency_requests"("patient_identifier");

-- CreateIndex
CREATE INDEX "emergency_requests_emergency_number_idx" ON "emergency_requests"("emergency_number");

-- CreateIndex
CREATE INDEX "emergency_requests_status_idx" ON "emergency_requests"("status");

-- CreateIndex
CREATE INDEX "assignment_history_new_value_idx" ON "assignment_history" USING GIN ("new_value");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_module_idx" ON "audit_logs"("module");

-- CreateIndex
CREATE INDEX "audit_logs_metadata_idx" ON "audit_logs" USING GIN ("metadata");

-- CreateIndex
CREATE INDEX "leave_requests_start_date_idx" ON "leave_requests"("start_date");

-- CreateIndex
CREATE INDEX "leave_requests_end_date_idx" ON "leave_requests"("end_date");

-- CreateIndex
CREATE UNIQUE INDEX "system_configuration_key_key" ON "system_configuration"("key");

-- CreateIndex
CREATE UNIQUE INDEX "system_configuration_config_key_key" ON "system_configuration"("config_key");

-- CreateIndex
CREATE INDEX "c_arm_requests_status_idx" ON "c_arm_requests"("status");

-- CreateIndex
CREATE INDEX "notifications_user_id_idx" ON "notifications"("user_id");

-- CreateIndex
CREATE INDEX "notifications_status_idx" ON "notifications"("status");

-- CreateIndex
CREATE INDEX "staff_shifts_shift_date_idx" ON "staff_shifts"("shift_date");

-- CreateIndex
CREATE INDEX "staff_shifts_shift_id_idx" ON "staff_shifts"("shift_id");

-- CreateIndex
CREATE UNIQUE INDEX "modalities_name_key" ON "modalities"("name");

-- CreateIndex
CREATE INDEX "backups_created_at_idx" ON "backups"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notification_devices_device_id_key" ON "notification_devices"("device_id");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_daily_summary_summary_date_key" ON "analytics_daily_summary"("summary_date");

-- CreateIndex
CREATE INDEX "analytics_aggregates_aggregate_type_idx" ON "analytics_aggregates"("aggregate_type");

-- CreateIndex
CREATE INDEX "analytics_aggregates_period_start_period_end_idx" ON "analytics_aggregates"("period_start", "period_end");

-- CreateIndex
CREATE INDEX "analytics_aggregates_department_id_idx" ON "analytics_aggregates"("department_id");

-- CreateIndex
CREATE INDEX "integration_error_queue_status_idx" ON "integration_error_queue"("status");

-- CreateIndex
CREATE INDEX "integration_error_queue_timestamp_idx" ON "integration_error_queue"("timestamp");

-- CreateIndex
CREATE INDEX "integration_messages_processing_status_idx" ON "integration_messages"("processing_status");

-- CreateIndex
CREATE UNIQUE INDEX "daily_metrics_date_key" ON "daily_metrics"("date");

-- CreateIndex
CREATE INDEX "daily_metrics_date_idx" ON "daily_metrics"("date");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_metrics_date_key" ON "monthly_metrics"("date");

-- CreateIndex
CREATE INDEX "monthly_metrics_date_idx" ON "monthly_metrics"("date");

-- CreateIndex
CREATE UNIQUE INDEX "yearly_metrics_date_key" ON "yearly_metrics"("date");

-- CreateIndex
CREATE INDEX "yearly_metrics_date_idx" ON "yearly_metrics"("date");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_active_shift_id_fkey" FOREIGN KEY ("active_shift_id") REFERENCES "shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_qualifications" ADD CONSTRAINT "staff_qualifications_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_qualifications" ADD CONSTRAINT "staff_qualifications_qualification_id_fkey" FOREIGN KEY ("qualification_id") REFERENCES "qualifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theatre_requests" ADD CONSTRAINT "theatre_requests_requesting_user_id_fkey" FOREIGN KEY ("requesting_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theatre_requests" ADD CONSTRAINT "theatre_requests_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theatre_requests" ADD CONSTRAINT "theatre_requests_modality_id_fkey" FOREIGN KEY ("modality_id") REFERENCES "modalities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_requests" ADD CONSTRAINT "emergency_requests_requesting_user_id_fkey" FOREIGN KEY ("requesting_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_requests" ADD CONSTRAINT "emergency_requests_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_requests" ADD CONSTRAINT "emergency_requests_modality_id_fkey" FOREIGN KEY ("modality_id") REFERENCES "modalities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_history" ADD CONSTRAINT "assignment_history_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_history" ADD CONSTRAINT "assignment_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_history" ADD CONSTRAINT "assignment_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_configuration" ADD CONSTRAINT "system_configuration_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "c_arm_requests" ADD CONSTRAINT "c_arm_requests_theatre_request_id_fkey" FOREIGN KEY ("theatre_request_id") REFERENCES "theatre_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "c_arm_requests" ADD CONSTRAINT "c_arm_requests_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_templates" ADD CONSTRAINT "shift_templates_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_shift_template_id_fkey" FOREIGN KEY ("shift_template_id") REFERENCES "shift_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_shifts" ADD CONSTRAINT "staff_shifts_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_escalations" ADD CONSTRAINT "notification_escalations_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_escalations" ADD CONSTRAINT "notification_escalations_escalated_to_fkey" FOREIGN KEY ("escalated_to") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_devices" ADD CONSTRAINT "notification_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation_tracking" ADD CONSTRAINT "escalation_tracking_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation_tracking" ADD CONSTRAINT "escalation_tracking_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_aggregates" ADD CONSTRAINT "analytics_aggregates_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "migration_history" ADD CONSTRAINT "migration_history_executed_by_fkey" FOREIGN KEY ("executed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalation_events" ADD CONSTRAINT "escalation_events_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
