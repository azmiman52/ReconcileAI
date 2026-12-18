ALTER TABLE import_job ADD COLUMN failures INT DEFAULT 0 NOT NULL;
ALTER TABLE import_job ADD COLUMN retry_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE notification ADD COLUMN claimed_at TIMESTAMP WITH TIME ZONE;
CREATE INDEX mail_pending ON notification(mail_state,occurred_at);
