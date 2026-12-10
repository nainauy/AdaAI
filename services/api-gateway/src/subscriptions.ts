type EntitlementResult = { rows: Array<{ enabled: boolean }> };
export type EntitlementDatabase = {
  query(sql: string, values: unknown[]): Promise<EntitlementResult>;
};

/** Unknown, missing, inactive, and non-boolean grants all fail closed. */
export async function hasEntitlement(db: EntitlementDatabase, userId: string, entitlementKey: string): Promise<boolean> {
  const result = await db.query(
    `SELECT (entitlement.value = 'true'::jsonb) AS enabled
     FROM user_subscriptions AS subscription
     JOIN subscription_plans AS plan ON plan.id = subscription.plan_id
     JOIN plan_entitlements AS entitlement ON entitlement.plan_id = plan.id
     WHERE subscription.user_id = $1
       AND subscription.status = 'active'
       AND subscription.starts_at <= now()
       AND (subscription.ends_at IS NULL OR subscription.ends_at > now())
       AND entitlement.entitlement_key = $2
     LIMIT 1`,
    [userId, entitlementKey]
  );
  return result.rows[0]?.enabled === true;
}

