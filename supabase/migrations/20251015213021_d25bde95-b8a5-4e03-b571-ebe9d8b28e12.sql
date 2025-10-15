-- Enable pgcrypto extension for password hashing
-- This extension provides the crypt() and gen_salt() functions
-- used by authentication functions

CREATE EXTENSION IF NOT EXISTS pgcrypto;