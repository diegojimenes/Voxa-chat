ALTER TABLE invitation_codes
ADD COLUMN created_by_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_invitation_codes_created_by_user
ON invitation_codes(created_by_user_id);
