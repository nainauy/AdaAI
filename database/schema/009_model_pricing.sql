CREATE TABLE IF NOT EXISTS model_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  version TEXT NOT NULL,
  currency CHAR(3) NOT NULL CHECK (currency = upper(currency)),
  input_cost_per_million NUMERIC(12,6) NOT NULL CHECK (input_cost_per_million >= 0),
  cached_input_cost_per_million NUMERIC(12,6) NOT NULL CHECK (cached_input_cost_per_million >= 0),
  output_cost_per_million NUMERIC(12,6) NOT NULL CHECK (output_cost_per_million >= 0),
  source_url TEXT NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, model, version),
  UNIQUE (provider, model, effective_from)
);

INSERT INTO model_pricing(provider,model,version,currency,input_cost_per_million,cached_input_cost_per_million,output_cost_per_million,source_url,effective_from)
VALUES
  ('openai','gpt-4.1-mini','openai-standard-2026-12-10-v1','USD',0.40,0.10,1.60,'https://developers.openai.com/api/docs/models/gpt-4.1-mini',TIMESTAMPTZ '2026-12-10 00:00:00+00'),
  ('openai','gpt-4.1-mini-2025-04-14','openai-standard-2026-12-10-v1','USD',0.40,0.10,1.60,'https://developers.openai.com/api/docs/models/gpt-4.1-mini',TIMESTAMPTZ '2026-12-10 00:00:00+00')
ON CONFLICT (provider,model,version) DO NOTHING;
CREATE INDEX IF NOT EXISTS idx_model_pricing_lookup ON model_pricing(provider,model,effective_from DESC);

CREATE OR REPLACE FUNCTION prevent_model_pricing_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'model pricing versions are append-only';
END;
$$;
DROP TRIGGER IF EXISTS model_pricing_immutable ON model_pricing;
CREATE TRIGGER model_pricing_immutable BEFORE UPDATE OR DELETE ON model_pricing
FOR EACH ROW EXECUTE FUNCTION prevent_model_pricing_mutation();

ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS cached_prompt_tokens INTEGER
  CHECK (cached_prompt_tokens IS NULL OR (prompt_tokens IS NOT NULL AND cached_prompt_tokens >= 0 AND cached_prompt_tokens <= prompt_tokens));
ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS pricing_version_id UUID REFERENCES model_pricing(id);
ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS estimated_cost NUMERIC(24,12) CHECK (estimated_cost IS NULL OR estimated_cost >= 0);
ALTER TABLE usage_records ADD COLUMN IF NOT EXISTS cost_currency CHAR(3);

CREATE OR REPLACE FUNCTION estimate_usage_cost() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  price model_pricing%ROWTYPE;
BEGIN
  NEW.pricing_version_id := NULL;
  NEW.estimated_cost := NULL;
  NEW.cost_currency := NULL;
  IF NEW.outcome <> 'completed' OR NEW.prompt_tokens IS NULL OR NEW.cached_prompt_tokens IS NULL OR NEW.completion_tokens IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO price FROM model_pricing
    WHERE provider = NEW.provider AND model = NEW.model AND effective_from <= NEW.created_at
    ORDER BY effective_from DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  NEW.pricing_version_id := price.id;
  NEW.cost_currency := price.currency;
  NEW.estimated_cost := round((
    (NEW.prompt_tokens - NEW.cached_prompt_tokens)::NUMERIC * price.input_cost_per_million
    + NEW.cached_prompt_tokens::NUMERIC * price.cached_input_cost_per_million
    + NEW.completion_tokens::NUMERIC * price.output_cost_per_million
  ) / 1000000, 12);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS usage_records_estimate_cost ON usage_records;
CREATE TRIGGER usage_records_estimate_cost BEFORE INSERT ON usage_records
FOR EACH ROW EXECUTE FUNCTION estimate_usage_cost();

