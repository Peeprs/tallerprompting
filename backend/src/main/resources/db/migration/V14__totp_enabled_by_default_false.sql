ALTER TABLE user_account
    ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE user_account SET totp_enabled = TRUE WHERE totp_last_step IS NOT NULL;
