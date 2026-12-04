ALTER TABLE user_account DROP COLUMN totp_ciphertext;
ALTER TABLE user_account DROP COLUMN totp_nonce;
ALTER TABLE user_account DROP COLUMN totp_last_step;
ALTER TABLE user_account DROP COLUMN totp_enabled;
