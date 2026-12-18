CREATE TABLE broker_quarantine (
    topic VARCHAR(249) NOT NULL,
    partition_no INT NOT NULL,
    offset_no BIGINT NOT NULL,
    reason VARCHAR(32) NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(topic,partition_no,offset_no)
);
