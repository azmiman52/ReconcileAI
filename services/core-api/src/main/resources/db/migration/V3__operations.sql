CREATE TABLE agreement (
 org UUID NOT NULL REFERENCES organization(id), revision INT NOT NULL,
 label VARCHAR(64) NOT NULL, basis_points INT NOT NULL CHECK(basis_points BETWEEN 1 AND 9999),
 starts DATE NOT NULL, ends DATE NOT NULL CHECK(ends>=starts),
 PRIMARY KEY(org,revision)
);
CREATE TABLE import_job (
 id UUID PRIMARY KEY, org UUID NOT NULL REFERENCES organization(id),
 actor VARCHAR(255) NOT NULL REFERENCES account(subject), due TIMESTAMP WITH TIME ZONE NOT NULL,
 state VARCHAR(20) NOT NULL, orders_data TEXT, settlements_data TEXT,
 run_id UUID, detail VARCHAR(200), FOREIGN KEY(org,run_id) REFERENCES reconciliation(org,id)
);
CREATE INDEX job_ready ON import_job(state,due);
CREATE TABLE notification (
 id UUID PRIMARY KEY, org UUID NOT NULL REFERENCES organization(id), action VARCHAR(32) NOT NULL,
 target VARCHAR(100) NOT NULL, occurred_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
 mail_state VARCHAR(20) NOT NULL DEFAULT 'PENDING'
);
CREATE INDEX notification_feed ON notification(org,occurred_at);
ALTER TABLE reconciliation ADD COLUMN rules VARCHAR(10) DEFAULT 'v1' NOT NULL;
