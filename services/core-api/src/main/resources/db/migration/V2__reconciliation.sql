CREATE TABLE file_pair (
 org UUID REFERENCES organization(id) NOT NULL,
 id UUID NOT NULL, digest VARCHAR(129) NOT NULL,
 order_count INT NOT NULL, settlement_count INT NOT NULL,
 PRIMARY KEY(org,id), UNIQUE(org,digest)
);
CREATE TABLE source_record (
 org UUID NOT NULL, pair UUID NOT NULL, seq INT NOT NULL,
 order_id VARCHAR(64) NOT NULL, facts TEXT NOT NULL,
 PRIMARY KEY(org,pair,seq), FOREIGN KEY(org,pair) REFERENCES file_pair(org,id)
);
CREATE INDEX source_lookup ON source_record(org,pair,order_id);
CREATE TABLE reconciliation (
 org UUID NOT NULL, id UUID NOT NULL, pair UUID NOT NULL,
 seq BIGINT GENERATED ALWAYS AS IDENTITY,
 expected BIGINT NOT NULL, received BIGINT NOT NULL, total INT NOT NULL, matched INT NOT NULL,
 PRIMARY KEY(org,id), UNIQUE(org,pair), FOREIGN KEY(org,pair) REFERENCES file_pair(org,id)
);
CREATE TABLE result_group (
 org UUID NOT NULL, run_id UUID NOT NULL, position_no INT NOT NULL,
 order_id VARCHAR(64) NOT NULL, expected BIGINT NOT NULL, received BIGINT NOT NULL,
 classification VARCHAR(32) NOT NULL, case_id UUID, state VARCHAR(10) NOT NULL, version INT NOT NULL,
 PRIMARY KEY(org,run_id,position_no), UNIQUE(org,case_id), UNIQUE(org,run_id,order_id),
 FOREIGN KEY(org,run_id) REFERENCES reconciliation(org,id)
);
CREATE TABLE replay (
 org UUID NOT NULL REFERENCES organization(id), actor VARCHAR(255) NOT NULL, operation VARCHAR(100) NOT NULL,
 request_key UUID NOT NULL, digest VARCHAR(129) NOT NULL, response TEXT NOT NULL,
 PRIMARY KEY(org,actor,operation,request_key)
);
CREATE TABLE ledger_event (
 id UUID PRIMARY KEY, org UUID NOT NULL REFERENCES organization(id), actor VARCHAR(255) NOT NULL REFERENCES account(subject),
 action VARCHAR(32) NOT NULL, target VARCHAR(100) NOT NULL, detail TEXT NOT NULL,
 seq BIGINT GENERATED ALWAYS AS IDENTITY, occurred_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX case_timeline ON ledger_event(org,target,seq);
CREATE TABLE delivery (
 id UUID PRIMARY KEY, org UUID NOT NULL, run_id UUID NOT NULL, envelope TEXT NOT NULL,
 state VARCHAR(16) DEFAULT 'PENDING' NOT NULL, attempts INT DEFAULT 0 NOT NULL,
 available_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
 UNIQUE(org,run_id), FOREIGN KEY(org,run_id) REFERENCES reconciliation(org,id)
);
CREATE INDEX delivery_work ON delivery(state,available_at);
CREATE TABLE report_snapshot (
 event_id UUID PRIMARY KEY, org UUID NOT NULL, run_id UUID NOT NULL,
 total INT NOT NULL, matched INT NOT NULL,
 UNIQUE(org,run_id), FOREIGN KEY(org,run_id) REFERENCES reconciliation(org,id)
);
