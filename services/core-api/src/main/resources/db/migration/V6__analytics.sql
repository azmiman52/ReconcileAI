CREATE TABLE review_rule (
 org UUID NOT NULL REFERENCES organization(id),
 version INT NOT NULL CHECK(version > 0),
 threshold_idr BIGINT NOT NULL CHECK(threshold_idr BETWEEN 1 AND 999999999999),
 PRIMARY KEY(org,version)
);

CREATE TABLE report_schedule (
 org UUID NOT NULL, id UUID NOT NULL, run_id UUID NOT NULL,
 seq BIGINT GENERATED ALWAYS AS IDENTITY,
 actor VARCHAR(255) NOT NULL REFERENCES account(subject),
 interval_hours INT NOT NULL CHECK(interval_hours BETWEEN 1 AND 8760),
 next_due TIMESTAMP WITH TIME ZONE NOT NULL,
 state VARCHAR(10) NOT NULL CHECK(state IN ('ACTIVE','CANCELLED')),
 report_count INT DEFAULT 0 NOT NULL,
 PRIMARY KEY(org,id), FOREIGN KEY(org,run_id) REFERENCES reconciliation(org,id)
);
CREATE INDEX report_schedule_ready ON report_schedule(state,next_due);

CREATE TABLE scheduled_report (
 org UUID NOT NULL, schedule_id UUID NOT NULL, occurrence INT NOT NULL,
 due TIMESTAMP WITH TIME ZONE NOT NULL,
 generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
 snapshot TEXT NOT NULL,
 PRIMARY KEY(org,schedule_id,occurrence), UNIQUE(org,schedule_id,due),
 FOREIGN KEY(org,schedule_id) REFERENCES report_schedule(org,id)
);
