ALTER TABLE user_account ADD COLUMN totp_ciphertext VARBINARY(128) NULL;
ALTER TABLE user_account ADD COLUMN totp_nonce BINARY(12) NULL;
ALTER TABLE user_account ADD COLUMN totp_last_step BIGINT NULL;
ALTER TABLE user_account ADD COLUMN login_challenge_hash CHAR(64) NULL;
ALTER TABLE user_account ADD COLUMN login_challenge_expires_at TIMESTAMP(6) NULL;
CREATE UNIQUE INDEX uk_login_challenge_hash ON user_account (login_challenge_hash);
