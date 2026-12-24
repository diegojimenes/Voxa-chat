-- Migration 005: Bio do usuário, Conexões Bilaterais (user_connections) e promoção retrocompatível de DMs existentes

-- 1. Coluna bio em users (SQLite suporta ADD COLUMN com CHECK constante/NULL)
ALTER TABLE users ADD COLUMN bio TEXT NULL CHECK (bio IS NULL OR length(bio) <= 220);

-- 2. Tabela de conexões bilaterais (par canônico user_a_id < user_b_id)
CREATE TABLE IF NOT EXISTS user_connections (
  id TEXT PRIMARY KEY,
  user_a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
  source TEXT NOT NULL DEFAULT 'CONNECTION' CHECK (source IN ('CONNECTION', 'DM_REQUEST')),
  declined_by TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  accepted_at TEXT NULL,
  CHECK (user_a_id < user_b_id),
  CHECK (requester_id = user_a_id OR requester_id = user_b_id),
  CHECK (declined_by IS NULL OR declined_by = user_a_id OR declined_by = user_b_id),
  UNIQUE (user_a_id, user_b_id)
);

CREATE INDEX IF NOT EXISTS idx_user_connections_user_a_status
  ON user_connections(user_a_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_connections_user_b_status
  ON user_connections(user_b_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_connections_requester_status
  ON user_connections(requester_id, status, updated_at DESC);

-- 3. Promoção retrocompatível de conversas DM já existentes em voxa.db para ACCEPTED
INSERT OR IGNORE INTO user_connections (
  id,
  user_a_id,
  user_b_id,
  requester_id,
  status,
  source,
  declined_by,
  created_at,
  updated_at,
  accepted_at
)
SELECT
  dc.id,
  dc.user_a_id,
  dc.user_b_id,
  dc.user_a_id,
  'ACCEPTED',
  'CONNECTION',
  NULL,
  dc.created_at,
  dc.last_message_at,
  dc.last_message_at
FROM direct_conversations dc;
