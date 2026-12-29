CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY, username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS characters (
  id SERIAL PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  tagline TEXT NOT NULL, system_prompt TEXT NOT NULL, greeting TEXT NOT NULL,
  theme_color TEXT NOT NULL DEFAULT '#ff6fae');
CREATE TABLE IF NOT EXISTS conversations (
  id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id INT NOT NULL REFERENCES characters(id),
  title TEXT NOT NULL DEFAULT 'New chat', updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY, conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')), content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS usage_daily (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL, count INT NOT NULL, PRIMARY KEY (user_id, day));
CREATE INDEX IF NOT EXISTS conv_user ON conversations (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS msg_conv ON messages (conversation_id, id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar BYTEA;
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (lower(email));
CREATE TABLE IF NOT EXISTS codes (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempts INT NOT NULL DEFAULT 0, PRIMARY KEY (user_id, purpose));
-- today's message count survives account deletion, keyed by the hashed email
CREATE TABLE IF NOT EXISTS usage_kept (email TEXT NOT NULL, day DATE NOT NULL, count INT NOT NULL, PRIMARY KEY (email, day));
DELETE FROM usage_kept WHERE day < CURRENT_DATE;
CREATE OR REPLACE FUNCTION keep_usage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO usage_kept SELECT OLD.email, day, count FROM usage_daily
    WHERE user_id = OLD.id AND day = CURRENT_DATE AND OLD.email IS NOT NULL
    ON CONFLICT (email, day) DO UPDATE SET count = GREATEST(usage_kept.count, EXCLUDED.count);
  RETURN OLD;
END $$;
CREATE OR REPLACE FUNCTION restore_usage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO usage_daily SELECT NEW.id, day, count FROM usage_kept WHERE email = NEW.email AND day = CURRENT_DATE
    ON CONFLICT (user_id, day) DO UPDATE SET count = GREATEST(usage_daily.count, EXCLUDED.count);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS users_keep ON users;
CREATE TRIGGER users_keep BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION keep_usage();
DROP TRIGGER IF EXISTS users_restore ON users;
CREATE TRIGGER users_restore AFTER INSERT OR UPDATE OF email ON users FOR EACH ROW EXECUTE FUNCTION restore_usage();
