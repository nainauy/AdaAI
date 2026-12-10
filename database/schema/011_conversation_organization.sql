CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_conversations_user_pinned_updated
  ON conversations(user_id,is_pinned DESC,updated_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_title_trgm
  ON conversations USING GIN (title public.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_messages_content_trgm
  ON messages USING GIN (content public.gin_trgm_ops);

