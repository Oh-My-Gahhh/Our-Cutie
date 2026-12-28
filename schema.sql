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
