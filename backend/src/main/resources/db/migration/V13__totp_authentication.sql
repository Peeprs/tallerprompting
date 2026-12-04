ALTER TABLE user_account
    ADD COLUMN totp_ciphertext VARBINARY(128) NULL,
    ADD COLUMN totp_nonce BINARY(12) NULL,
    ADD COLUMN totp_last_step BIGINT NULL,
    ADD COLUMN login_challenge_hash CHAR(64) NULL,
    ADD COLUMN login_challenge_expires_at TIMESTAMP(6) NULL,
    ADD UNIQUE KEY uk_login_challenge_hash (login_challenge_hash);
