CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (code, version)
);

CREATE TABLE IF NOT EXISTS plan_entitlements (
  plan_id UUID NOT NULL REFERENCES subscription_plans(id),
  entitlement_key TEXT NOT NULL CHECK (entitlement_key ~ '^[a-z][a-z0-9_.-]{1,99}$'),
  value JSONB NOT NULL CHECK (jsonb_typeof(value) IN ('boolean','number','string')),
  PRIMARY KEY (plan_id, entitlement_key)
);

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id),
  status TEXT NOT NULL CHECK (status IN ('active','ended')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (status <> 'ended' OR ends_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_subscriptions_one_active
  ON user_subscriptions(user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_plan ON user_subscriptions(plan_id);

CREATE OR REPLACE FUNCTION prevent_subscription_plan_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'subscription plan versions and entitlements are append-only';
END;
$$;
DROP TRIGGER IF EXISTS subscription_plans_immutable ON subscription_plans;
CREATE TRIGGER subscription_plans_immutable BEFORE UPDATE OR DELETE ON subscription_plans
FOR EACH ROW EXECUTE FUNCTION prevent_subscription_plan_mutation();
DROP TRIGGER IF EXISTS plan_entitlements_immutable ON plan_entitlements;
CREATE TRIGGER plan_entitlements_immutable BEFORE UPDATE OR DELETE ON plan_entitlements
FOR EACH ROW EXECUTE FUNCTION prevent_subscription_plan_mutation();

INSERT INTO subscription_plans(code,version,display_name)
VALUES ('free',1,'Free')
ON CONFLICT (code,version) DO NOTHING;

INSERT INTO plan_entitlements(plan_id,entitlement_key,value)
SELECT id, entitlement_key, 'true'::jsonb
FROM subscription_plans
CROSS JOIN (VALUES ('chat.access'),('chat.streaming'),('usage.read_own'),('account.export'),('account.delete')) AS entitlements(entitlement_key)
WHERE code='free' AND version=1
ON CONFLICT (plan_id,entitlement_key) DO NOTHING;

CREATE OR REPLACE FUNCTION assign_default_free_subscription() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  free_plan_id UUID;
BEGIN
  SELECT id INTO free_plan_id FROM subscription_plans WHERE code='free' AND version=1;
  IF free_plan_id IS NULL THEN
    RAISE EXCEPTION 'default free subscription plan is missing';
  END IF;
  INSERT INTO user_subscriptions(user_id,plan_id,status)
  VALUES (NEW.id,free_plan_id,'active')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS users_assign_default_subscription ON users;
CREATE TRIGGER users_assign_default_subscription AFTER INSERT ON users
FOR EACH ROW EXECUTE FUNCTION assign_default_free_subscription();

INSERT INTO user_subscriptions(user_id,plan_id,status)
SELECT users.id, subscription_plans.id, 'active'
FROM users CROSS JOIN subscription_plans
WHERE subscription_plans.code='free' AND subscription_plans.version=1
ON CONFLICT DO NOTHING;

