CREATE EXTENSION IF NOT EXISTS vector;
\getenv reader_password READER_PASSWORD
CREATE ROLE retriever LOGIN PASSWORD :'reader_password';
ALTER ROLE retriever SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO retriever;
GRANT CONNECT ON DATABASE evidence TO retriever;
