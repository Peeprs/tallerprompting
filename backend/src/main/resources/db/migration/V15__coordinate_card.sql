ALTER TABLE user_account ADD COLUMN grid_ciphertext VARBINARY(256) NULL;
ALTER TABLE user_account ADD COLUMN grid_nonce BINARY(12) NULL;
ALTER TABLE user_account ADD COLUMN grid_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_account ADD COLUMN grid_challenge_pair INT NULL;
