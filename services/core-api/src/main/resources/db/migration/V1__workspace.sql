CREATE TABLE account (
    subject VARCHAR(255) PRIMARY KEY
);
CREATE TABLE organization (
    id UUID PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    creator VARCHAR(255) NOT NULL REFERENCES account(subject),
    request_key UUID NOT NULL,
    UNIQUE (creator, request_key)
);
CREATE TABLE membership (
    org_id UUID NOT NULL REFERENCES organization(id),
    subject VARCHAR(255) NOT NULL REFERENCES account(subject),
    member_role VARCHAR(10) NOT NULL CHECK (member_role IN ('ADMIN','ANALYST','REVIEWER')),
    PRIMARY KEY (org_id, subject)
);
CREATE INDEX membership_account ON membership(subject, org_id);
CREATE TABLE membership_audit (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organization(id),
    actor VARCHAR(255) NOT NULL REFERENCES account(subject),
    target VARCHAR(255) NOT NULL REFERENCES account(subject),
    previous_role VARCHAR(10),
    new_role VARCHAR(10),
    occurred_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX membership_history ON membership_audit(org_id, occurred_at);
