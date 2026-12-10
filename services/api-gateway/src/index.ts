import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { pool, initializeDatabase } from "./db.js";
import { authenticate, issueToken, issueAccessTokenForSession, verifyAccessToken, type AuthUser } from "./auth.js";
import { createRefreshToken, rotateRefreshToken, revokeRefreshFamily, revokeRefreshToken } from "./refresh-tokens.js";
import { consumeRateLimit } from "./rate-limit.js";
import { issueEmailActionToken, consumeEmailActionToken } from "./email-tokens.js";
import { createEmailSenderFromEnvironment } from "./email-delivery.js";
import { startRetentionCleanup } from "./retention-cleanup.js";
import { parseRegisterInput, parseLoginInput, parseConversationTitle, parseChatInput, parseSessionId } from "./validation.js";
import { parseTokenUsage, providerModel, providerRequestId } from "./usage.js";
import { hasEntitlement } from "./subscriptions.js";

const trustedProxyCidrs = (process.env.TRUSTED_PROXY_CIDRS ?? "").split(",").map(value => value.trim()).filter(Boolean);
const app = Fastify({
  logger: true,
  bodyLimit: 1024 * 1024,
  ...(trustedProxyCidrs.length ? { trustProxy: trustedProxyCidrs } : {})
});
const port = Number(process.env.API_GATEWAY_PORT ?? 4000);
const modelGateway = process.env.MODEL_GATEWAY_URL ?? "http://localhost:4100";
app.decorateRequest("authUser", null);
app.decorateRequest("authTokenId", null);

function rateLimitKey(scope: string, value: string): string {
  const secret = process.env.RATE_LIMIT_HASH_SECRET ?? process.env.JWT_SECRET ?? "";
  const digest = createHash("sha256").update(secret).update(":").update(value).digest("hex");
  return `${scope}:${digest}`;
}

async function enforceRateLimit(
  request: Pick<FastifyRequest, "ip">,
  reply: FastifyReply,
  scope: string,
  value: string,
  maxHits: number,
  windowSeconds: number
): Promise<boolean> {
  const decision = await consumeRateLimit(pool, rateLimitKey(scope, value), maxHits, windowSeconds);
  if (decision.allowed) return true;
  reply.header("Retry-After", String(decision.retryAfterSeconds));
  reply.code(429).send({ error: { message: "Too many requests. Please try again later.", retryAfterSeconds: decision.retryAfterSeconds } });
  return false;
}

function configuredLimit(name: string, fallback: number, ceiling: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? Math.min(value, ceiling) : fallback;
}

async function recordIncompleteUsage(userId: string, outcome: "failed"|"aborted", latencyMs: number, metadata: {model?:unknown;id?:unknown} = {}): Promise<void> {
  try {
    await pool.query(
      "INSERT INTO usage_records(user_id,provider,model,request_id,latency_ms,outcome) VALUES($1,$2,$3,$4,$5,$6)",
      [userId,process.env.MODEL_PROVIDER??"openai-compatible",providerModel(metadata.model),providerRequestId(metadata.id),latencyMs,outcome]
    );
  } catch (error) { app.log.warn({err:error},"Could not record incomplete model usage attempt"); }
}

async function enforceChatRateLimits(request: FastifyRequest, reply: FastifyReply, userId: string): Promise<boolean> {
  if (!await enforceRateLimit(request, reply, "chat:ip", request.ip, configuredLimit("CHAT_IP_RATE_LIMIT_MAX_HITS", 60, 1000), 900)) return false;
  if (!await enforceRateLimit(request, reply, "chat:user", userId, configuredLimit("CHAT_USER_RATE_LIMIT_MAX_HITS", 20, 500), 900)) return false;
  return enforceRateLimit(request, reply, "chat:user:daily", userId, configuredLimit("CHAT_USER_DAILY_RATE_LIMIT_MAX_HITS", 100, 5000), 86400);
}

async function enforceChatEntitlement(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
  if (await hasEntitlement(pool, request.authUser!.id, "chat.access")) return true;
  reply.code(403).send({ error: { code: "ENTITLEMENT_REQUIRED", message: "Your current plan does not include chat access." } });
  return false;
}

app.get("/health", async (_request, reply) => { try { await pool.query("SELECT 1"); return { status: "ok", service: "api-gateway", database: "ok" }; } catch { return reply.code(503).send({ status: "degraded", service: "api-gateway", database: "unavailable" }); } });

app.post<{Body:{email?:string;password?:string;displayName?:string}}>("/v1/auth/register",async(request,reply)=>{
 const registerIpLimit=Math.max(10,Number(process.env.REGISTER_IP_RATE_LIMIT_MAX_HITS)||10);
 if(!await enforceRateLimit(request,reply,"register:ip",request.ip,registerIpLimit,3600))return;
 const input=parseRegisterInput(request.body);
 if(!input)return reply.code(400).send({error:{message:"Enter a valid email, a password of 12–128 characters, and a name of at most 100 characters."}});
 const {email,password,displayName}=input;
 const client=await pool.connect();
 let row:{id:string;email:string;display_name:string|null};
 let verificationToken:string;
 try {
  const hash=await bcrypt.hash(password,12);
  await client.query("BEGIN");
  const created=await client.query("INSERT INTO users(email,display_name,auth_provider,password_hash) VALUES($1,$2,'password',$3) RETURNING id,email,display_name",[email,displayName,hash]);
  row=created.rows[0] as {id:string;email:string;display_name:string|null};
  verificationToken=await issueEmailActionToken(client,row.id,"verify_email",1800);
  await client.query("COMMIT");
 } catch(error) {
  await client.query("ROLLBACK");
  if((error as {code?:string}).code==="23505")return reply.code(409).send({error:{message:"An account with this email already exists."}});
  request.log.error({err:error},"Account registration failed");
  return reply.code(503).send({error:{message:"Account service is temporarily unavailable."}});
 } finally { client.release(); }
 try { await deliverActionEmail(row.email,"verify_email",verificationToken); }
 catch(error) { request.log.warn({err:error},"Verification email delivery unavailable"); }
 const user:AuthUser={id:row.id,email:row.email,displayName:row.display_name};
 return reply.code(201).send({user,emailVerificationPending:true});
});

app.post<{Body:{email?:string;password?:string}}>("/v1/auth/login",async(request,reply)=>{
 const loginIpLimit = Math.max(30, Number(process.env.LOGIN_IP_RATE_LIMIT_MAX_HITS) || 30);
 if(!await enforceRateLimit(request,reply,"login:ip",request.ip,loginIpLimit,900))return;
 const input=parseLoginInput(request.body);if(!input)return reply.code(400).send({error:{message:"Enter a valid email and password."}});
 if(!await enforceRateLimit(request,reply,"login:account",input.email,10,900))return;
 const {email,password}=input;
 const r=await pool.query("SELECT id,email,display_name,password_hash,email_verified_at FROM users WHERE lower(email)=lower($1) AND auth_provider='password' LIMIT 1",[email]);const row=r.rows[0] as {id:string;email:string;display_name:string|null;password_hash:string;email_verified_at:Date|null}|undefined;
 if(!row||!await bcrypt.compare(password,row.password_hash))return reply.code(401).send({error:{message:"Email or password is incorrect."}});
 if(!row.email_verified_at)return reply.code(403).send({error:{code:"EMAIL_VERIFICATION_REQUIRED",message:"Verify your email address before signing in."}});
 const user:AuthUser={id:row.id,email:row.email,displayName:row.display_name};const accessToken=await issueToken(user, { userAgent: request.headers["user-agent"], ip: request.ip });const accessPayload=await verifyAccessToken(accessToken);const refreshToken=await createRefreshToken(user.id,accessPayload.jti!);return {user,accessToken,refreshToken,tokenType:"Bearer"};
});



app.post<{Body:{refreshToken?:string}}>( "/v1/auth/refresh", async (request, reply) => {
  if (!await enforceRateLimit(request, reply, "refresh:ip", request.ip, 60, 900)) return;
  const raw = request.body?.refreshToken;
  if (typeof raw !== "string") return reply.code(401).send({ error: { code: "REFRESH_TOKEN_INVALID", message: "Refresh token is invalid or expired." } });
  try {
    const rotated = await rotateRefreshToken(raw);
    if (rotated.status !== "ok") {
      return reply.code(401).send({ error: { code: rotated.status === "reuse" ? "REFRESH_TOKEN_REUSE_DETECTED" : "REFRESH_TOKEN_INVALID", message: "Refresh token is invalid or expired. Please sign in again." } });
    }
    const found = await pool.query("SELECT id,email,display_name FROM users WHERE id=$1 AND (auth_provider<>'password' OR email_verified_at IS NOT NULL)", [rotated.userId]);
    const row = found.rows[0] as {id:string;email:string|null;display_name:string|null}|undefined;
    if (!row) {
      await revokeRefreshFamily(rotated.sessionId);
      await pool.query("UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1", [rotated.sessionId]);
      return reply.code(401).send({ error: { code: "REFRESH_TOKEN_INVALID", message: "Refresh token is invalid or expired. Please sign in again." } });
    }
    const user:AuthUser={id:row.id,email:row.email,displayName:row.display_name};
    const accessToken=await issueAccessTokenForSession(user,rotated.sessionId);
    return { user, accessToken, refreshToken:rotated.refreshToken, tokenType:"Bearer" };
  } catch (error) {
    request.log.error({err:error},"Refresh token rotation failed");
    return reply.code(503).send({error:{message:"Authentication service is temporarily unavailable."}});
  }
});

const genericEmailResponse = { message: "If the account is eligible, instructions will be sent to the registered email address." };
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function actionUrl(path: string, token: string): string {
  const base = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/${path}?token=${encodeURIComponent(token)}`;
}
async function deliverActionEmail(to: string, purpose: "verify_email" | "password_reset", token: string): Promise<void> {
  const verify = purpose === "verify_email";
  const url = actionUrl(verify ? "verify-email" : "reset-password", token);
  const subject = verify ? "Verify your AdaAI email" : "Reset your AdaAI password";
  const action = verify ? "Verify email" : "Reset password";
  const text = "Use this one-time link to " + (verify ? "verify your email address" : "reset your password") + ": " + url + "\n\nThis link expires in 30 minutes. If you did not request this, you can ignore this email.";
  const html = `<p>Use the link below to ${verify ? "verify your AdaAI email address" : "reset your AdaAI password"}.</p><p><a href="${url}">${action}</a></p><p>This one-time link expires in 30 minutes. If you did not request this, you can ignore this email.</p>`;
  await createEmailSenderFromEnvironment()({ to, subject, html, text });
}
app.post<{Body:{token?:string}}>( "/v1/auth/email/verify", async (request, reply) => {
  if (!await enforceRateLimit(request, reply, "email-verify:ip", request.ip, 30, 3600)) return;
  const token = request.body?.token;
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return reply.code(400).send({ error: { message: "This verification link is invalid or has expired." } });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userId = await consumeEmailActionToken(client, token, "verify_email");
    if (!userId) { await client.query("ROLLBACK"); return reply.code(400).send({ error: { message: "This verification link is invalid or has expired." } }); }
    const updated = await client.query("UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1 RETURNING id", [userId]);
    if (!updated.rowCount) { await client.query("ROLLBACK"); return reply.code(400).send({ error: { message: "This verification link is invalid or has expired." } }); }
    await client.query("UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
    await client.query("COMMIT");
    return { ok: true, message: "Email address verified." };
  } catch (error) { await client.query("ROLLBACK"); request.log.error({ err: error }, "Email verification failed"); return reply.code(503).send({ error: { message: "Email verification is temporarily unavailable." } }); }
  finally { client.release(); }
});
app.post<{Body:{email?:string}}>( "/v1/auth/email/resend", async (request, reply) => {
  if (!await enforceRateLimit(request, reply, "email-resend:ip", request.ip, 10, 3600)) return;
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !emailPattern.test(email)) return reply.code(400).send({ error: { message: "Enter a valid email address." } });
  if (!await enforceRateLimit(request, reply, "email-resend:account", email, 3, 3600)) return reply.code(202).send(genericEmailResponse);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT id,email FROM users WHERE lower(email)=lower($1) AND email_verified_at IS NULL LIMIT 1", [email]);
    if (found.rowCount) {
      const row = found.rows[0] as {id:string;email:string};
      const token = await issueEmailActionToken(client, row.id, "verify_email", 1800);
      await client.query("COMMIT");
      try { await deliverActionEmail(row.email, "verify_email", token); }
      catch (error) { request.log.warn({ err: error }, "Verification email delivery unavailable"); }
    } else { await client.query("COMMIT"); }
    return reply.code(202).send(genericEmailResponse);
  } catch (error) { await client.query("ROLLBACK"); request.log.error({ err: error }, "Verification email request failed"); return reply.code(202).send(genericEmailResponse); }
  finally { client.release(); }
});
app.post<{Body:{email?:string}}>( "/v1/auth/password/forgot", async (request, reply) => {
  if (!await enforceRateLimit(request, reply, "password-forgot:ip", request.ip, 10, 3600)) return;
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !emailPattern.test(email)) return reply.code(400).send({ error: { message: "Enter a valid email address." } });
  if (!await enforceRateLimit(request, reply, "password-forgot:account", email, 3, 3600)) return reply.code(202).send(genericEmailResponse);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT id,email FROM users WHERE lower(email)=lower($1) AND auth_provider='password' LIMIT 1", [email]);
    if (found.rowCount) {
      const row = found.rows[0] as {id:string;email:string};
      const token = await issueEmailActionToken(client, row.id, "password_reset", 1800);
      await client.query("COMMIT");
      try { await deliverActionEmail(row.email, "password_reset", token); }
      catch (error) { request.log.warn({ err: error }, "Password reset email delivery unavailable"); }
    } else { await client.query("COMMIT"); }
    return reply.code(202).send(genericEmailResponse);
  } catch (error) { await client.query("ROLLBACK"); request.log.error({ err: error }, "Password recovery request failed"); return reply.code(202).send(genericEmailResponse); }
  finally { client.release(); }
});
app.post<{Body:{token?:string;password?:string}}>( "/v1/auth/password/reset", async (request, reply) => {
  if (!await enforceRateLimit(request, reply, "password-reset:ip", request.ip, 10, 3600)) return;
  const token = request.body?.token;
  const password = request.body?.password;
  if (typeof token !== "string" || token.length < 32 || token.length > 128 || typeof password !== "string" || password.length < 12 || password.length > 128) {
    return reply.code(400).send({ error: { message: "Provide a valid reset link and a password of 12–128 characters." } });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userId = await consumeEmailActionToken(client, token, "password_reset");
    if (!userId) { await client.query("ROLLBACK"); return reply.code(400).send({ error: { message: "This password reset link is invalid or has expired." } }); }
    const hash = await bcrypt.hash(password, 12);
    const updated = await client.query("UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2 AND auth_provider='password' RETURNING id", [hash, userId]);
    if (!updated.rowCount) { await client.query("ROLLBACK"); return reply.code(400).send({ error: { message: "This password reset link is invalid or has expired." } }); }
    await client.query("UPDATE email_action_tokens SET consumed_at=now() WHERE user_id=$1 AND purpose='password_reset' AND consumed_at IS NULL", [userId]);
    await client.query("UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL", [userId]);
    await client.query("COMMIT");
    return { ok: true, message: "Password updated. Please sign in again." };
  } catch (error) { await client.query("ROLLBACK"); request.log.error({ err: error }, "Password reset failed"); return reply.code(503).send({ error: { message: "Password reset is temporarily unavailable." } }); }
  finally { client.release(); }
});

app.get("/v1/account/export",{preHandler:authenticate},async request=>{
  const userResult=await pool.query(
    "SELECT id,email,display_name,auth_provider,created_at,updated_at,email_verified_at FROM users WHERE id=$1",
    [request.authUser!.id]
  );
  const preferencesResult=await pool.query(
    "SELECT locale,theme,default_model,updated_at FROM user_preferences WHERE user_id=$1",
    [request.authUser!.id]
  );
  const conversationsResult=await pool.query(
    `SELECT c.id,c.title,c.created_at,c.updated_at,c.archived_at,
       COALESCE(json_agg(json_build_object('id',m.id,'role',m.role,'content',m.content,'createdAt',m.created_at) ORDER BY m.created_at)
         FILTER (WHERE m.id IS NOT NULL),'[]'::json) AS messages
     FROM conversations c
     LEFT JOIN messages m ON m.conversation_id=c.id
     WHERE c.user_id=$1
     GROUP BY c.id
     ORDER BY c.created_at`,
    [request.authUser!.id]
  );
  const sessionsResult=await pool.query(
    "SELECT id,device_label,device_type,browser,created_at,expires_at,revoked_at FROM auth_sessions WHERE user_id=$1 ORDER BY created_at",
    [request.authUser!.id]
  );
  return {
    exportedAt:new Date().toISOString(),
    user:userResult.rows[0]??null,
    preferences:preferencesResult.rows[0]??null,
    conversations:conversationsResult.rows,
    sessions:sessionsResult.rows
  };
});
app.delete<{Body:{password?:string}}>(
  "/v1/account",
  {preHandler:authenticate},
  async(request,reply)=>{
    const userId=request.authUser!.id;
    if(!await enforceRateLimit(request,reply,"account-delete:user",userId,3,3600))return;
    const password=request.body?.password;
    if(typeof password!=="string"||password.length<12||password.length>128)
      return reply.code(400).send({error:{message:"Enter your current password to confirm account deletion."}});
    const found=await pool.query("SELECT password_hash,auth_provider FROM users WHERE id=$1",[userId]);
    const row=found.rows[0] as {password_hash:string|null;auth_provider:string|null}|undefined;
    if(!row||row.auth_provider!=="password"||!row.password_hash||!await bcrypt.compare(password,row.password_hash))
      return reply.code(401).send({error:{message:"Your password could not be verified."}});
    const deleted=await pool.query("DELETE FROM users WHERE id=$1 AND password_hash=$2 RETURNING id",[userId,row.password_hash]);
    if(!deleted.rowCount)return reply.code(409).send({error:{message:"Account changed while deletion was being confirmed. Please try again."}});
    return {ok:true};
  }
);
app.get("/v1/auth/me",{preHandler:authenticate},async request=>({user:request.authUser}));
app.post<{Body:{refreshToken?:string}}>("/v1/auth/logout",async(request,reply)=>{
  const raw = request.body?.refreshToken;
  if (typeof raw === "string") {
    await revokeRefreshToken(raw);
    return { ok: true };
  }
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ") || header.length <= 7) return reply.code(401).send({error:{message:"Authentication required."}});
  try {
    const payload = await verifyAccessToken(header.slice(7));
    await pool.query("UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 AND user_id=$2",[payload.jti,payload.sub]);
    await revokeRefreshFamily(payload.jti!);
    return {ok:true};
  } catch {
    return reply.code(401).send({error:{message:"Invalid, expired, or revoked access token."}});
  }
});
app.get("/v1/auth/sessions",{preHandler:authenticate},async request=>{
  await pool.query("DELETE FROM auth_sessions WHERE expires_at < now() - interval '30 days'");
  const result=await pool.query(
    "SELECT id, device_label, device_type, browser, created_at, expires_at, (id = $2) AS is_current FROM auth_sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at DESC",
    [request.authUser!.id,request.authTokenId]
  );
  return {sessions:result.rows};
});
app.delete<{Params:{sessionId:string}}>("/v1/auth/sessions/:sessionId",{preHandler:authenticate},async(request,reply)=>{
  const sessionId=parseSessionId(request.params.sessionId);
  if(!sessionId)return reply.code(400).send({error:{message:"A valid session ID is required."}});
  const result=await pool.query(
    "UPDATE auth_sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at > now() RETURNING id",
    [sessionId,request.authUser!.id]
  );
  if(!result.rowCount)return reply.code(404).send({error:{message:"Active session not found."}});
  return {ok:true,revokedSessionId:sessionId};
});
app.post("/v1/auth/sessions/revoke-all",{preHandler:authenticate},async request=>{
  const result=await pool.query(
    "UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL AND expires_at > now() RETURNING id",
    [request.authUser!.id]
  );
  return {ok:true,revokedCount:result.rowCount ?? result.rows.length};
});
app.post<{Body:{title?:string}}>("/v1/conversations",{preHandler:authenticate},async(request,reply)=>{const title=parseConversationTitle(request.body);if(!title)return reply.code(400).send({error:{message:"Title must be a string of 200 characters or fewer."}});const r=await pool.query("INSERT INTO conversations(user_id,title) VALUES($1,$2) RETURNING id,title,created_at,updated_at",[request.authUser!.id,title]);return reply.code(201).send({conversation:r.rows[0]});});
app.get<{Querystring:{q?:string;scope?:string;limit?:string;offset?:string}}>("/v1/conversations",{preHandler:authenticate},async(request,reply)=>{
  const query=request.query.q?.trim()??"";
  const scope=request.query.scope??"active";
  const limit=Number(request.query.limit??100),offset=Number(request.query.offset??0);
  if(query.length>200||!(["active","archived","all"] as const).includes(scope as "active"|"archived"|"all")||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000)
    return reply.code(400).send({error:{message:"Provide a search of at most 200 characters, a valid scope, a limit from 1 to 100, and a non-negative offset."}});
  const escapedQuery=query.replace(/[!%_]/g,"!$&");
  const pattern=query?`%${escapedQuery}%`:null;
  const result=await pool.query(
    `SELECT c.id,c.title,c.created_at,c.updated_at,c.is_pinned,c.archived_at
     FROM conversations c
     WHERE c.user_id=$1
       AND ($2='all' OR ($2='active' AND c.archived_at IS NULL) OR ($2='archived' AND c.archived_at IS NOT NULL))
       AND ($3::text IS NULL OR c.title ILIKE $3 ESCAPE '!' OR EXISTS (
         SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.role IN ('user','assistant') AND m.content ILIKE $3 ESCAPE '!'
       ))
     ORDER BY c.is_pinned DESC,c.updated_at DESC,c.id DESC LIMIT $4 OFFSET $5`,
    [request.authUser!.id,scope,pattern,limit+1,offset]
  );
  return {conversations:result.rows.slice(0,limit),hasMore:result.rows.length>limit,limit,offset,scope};
});
app.patch<{Params:{id:string};Body:{title?:unknown;isPinned?:unknown;archived?:unknown}}>("/v1/conversations/:id",{preHandler:authenticate},async(request,reply)=>{
  if(!parseSessionId(request.params.id))return reply.code(400).send({error:{message:"Conversation ID must be a UUID."}});
  const body=request.body;
  if(!body||typeof body!=="object"||Array.isArray(body))return reply.code(400).send({error:{message:"Provide a conversation title, pin state, or archive state."}});
  const fields=Object.keys(body);
  if(fields.length===0||fields.some(field=>!["title","isPinned","archived"].includes(field)))return reply.code(400).send({error:{message:"Only title, isPinned, and archived can be changed."}});
  let title:string|null=null;
  if(Object.prototype.hasOwnProperty.call(body,"title")){
    title=parseConversationTitle({title:body.title});
    if(title===null)return reply.code(400).send({error:{message:"Title must be a string of 200 characters or fewer."}});
  }
  if(body.isPinned!==undefined&&typeof body.isPinned!=="boolean")return reply.code(400).send({error:{message:"isPinned must be a boolean."}});
  if(body.archived!==undefined&&typeof body.archived!=="boolean")return reply.code(400).send({error:{message:"archived must be a boolean."}});
  const result=await pool.query(
    `UPDATE conversations SET title=COALESCE($3,title),is_pinned=COALESCE($4,is_pinned),
       archived_at=CASE WHEN $5::boolean IS NULL THEN archived_at WHEN $5 THEN COALESCE(archived_at,now()) ELSE NULL END,updated_at=now()
     WHERE id=$1 AND user_id=$2 RETURNING id,title,created_at,updated_at,is_pinned,archived_at`,
    [request.params.id,request.authUser!.id,title,body.isPinned??null,body.archived??null]
  );
  if(!result.rowCount)return reply.code(404).send({error:{message:"Conversation not found."}});
  return {conversation:result.rows[0]};
});
app.get<{Querystring:{from?:string;to?:string;limit?:string;offset?:string}}>("/v1/usage",{preHandler:authenticate},async(request,reply)=>{
  const {from,to}=request.query;
  const limit=Number(request.query.limit??50), offset=Number(request.query.offset??0);
  if((from!==undefined&&!Number.isFinite(Date.parse(from)))||(to!==undefined&&!Number.isFinite(Date.parse(to)))||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000)
    return reply.code(400).send({error:{message:"Provide valid ISO date filters, a limit from 1 to 100, and a non-negative offset."}});
  const result=await pool.query(
    `SELECT id,conversation_id,assistant_message_id,provider,model,prompt_tokens,completion_tokens,total_tokens,request_id,latency_ms,outcome,created_at
     FROM usage_records WHERE user_id=$1 AND ($2::timestamptz IS NULL OR created_at >= $2) AND ($3::timestamptz IS NULL OR created_at < $3)
     ORDER BY created_at DESC,id DESC LIMIT $4 OFFSET $5`,
    [request.authUser!.id,from??null,to??null,limit,offset]
  );
  const summary=await pool.query(
    `SELECT count(*)::int AS request_count,coalesce(sum(prompt_tokens),0)::bigint AS prompt_tokens,
       coalesce(sum(completion_tokens),0)::bigint AS completion_tokens,coalesce(sum(total_tokens),0)::bigint AS total_tokens
     FROM usage_records WHERE user_id=$1 AND ($2::timestamptz IS NULL OR created_at >= $2) AND ($3::timestamptz IS NULL OR created_at < $3)`,
    [request.authUser!.id,from??null,to??null]
  );
  return {summary:summary.rows[0],records:result.rows,limit,offset};
});
app.get<{Params:{id:string}}>("/v1/conversations/:id/messages",{preHandler:authenticate},async(request,reply)=>{const own=await pool.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 AND archived_at IS NULL",[request.params.id,request.authUser!.id]);if(!own.rowCount)return reply.code(404).send({error:{message:"Conversation not found."}});const r=await pool.query("SELECT id,role,content,created_at FROM messages WHERE conversation_id=$1 AND role IN ('user','assistant') ORDER BY created_at ASC LIMIT 500",[request.params.id]);return {messages:r.rows};});
app.post<{Body:{conversationId?:string;messages?:Array<{role:"system"|"user"|"assistant";content:string}>}}>("/v1/chat/completions",{preHandler:authenticate},async(request,reply)=>{
 const input=parseChatInput(request.body);if(!input)return reply.code(400).send({error:{message:"Provide 1–100 valid messages within the total prompt size limit, and a valid conversation ID."}});if(!await enforceChatEntitlement(request,reply))return;if(!await enforceChatRateLimits(request,reply,request.authUser!.id))return;const {messages,conversationId}=input;const lastUser=[...messages].reverse().find(m=>m.role==="user")!;
 if(conversationId){const own=await pool.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 AND archived_at IS NULL",[conversationId,request.authUser!.id]);if(!own.rowCount)return reply.code(404).send({error:{message:"Conversation not found."}});}
 const startedAt=Date.now();
 try{const upstream=await fetch(`${modelGateway}/internal/chat/completions`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({messages}),signal:AbortSignal.timeout(60000)});const payload=await upstream.json().catch(()=>({error:{message:"Invalid response from model gateway."}}));const completion=payload as {id?:unknown;model?:unknown;usage?:unknown;choices?:Array<{message?:{content?:unknown}}>};if(!upstream.ok){await recordIncompleteUsage(request.authUser!.id,"failed",Date.now()-startedAt,completion);return reply.code(upstream.status).send(payload);}const answer=completion.choices?.[0]?.message?.content;if(typeof answer!=="string"){await recordIncompleteUsage(request.authUser!.id,"failed",Date.now()-startedAt,completion);return reply.code(502).send({error:{message:"The model provider returned an unexpected response."}});}const usage=parseTokenUsage(completion.usage);const latencyMs=Date.now()-startedAt;
  const client=await pool.connect();let savedConversationId=conversationId;try{await client.query("BEGIN");if(!savedConversationId){const created=await client.query("INSERT INTO conversations(user_id,title) VALUES($1,$2) RETURNING id",[request.authUser!.id,lastUser.content.trim().slice(0,80)||"New conversation"]);savedConversationId=created.rows[0].id;}else{await client.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE",[savedConversationId,request.authUser!.id]);}await client.query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'user',$2)",[savedConversationId,lastUser.content]);const assistant=await client.query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'assistant',$2) RETURNING id",[savedConversationId,answer]);await client.query("INSERT INTO usage_records(user_id,conversation_id,assistant_message_id,provider,model,prompt_tokens,cached_prompt_tokens,completion_tokens,total_tokens,request_id,latency_ms,outcome) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'completed')",[request.authUser!.id,savedConversationId,assistant.rows[0].id,process.env.MODEL_PROVIDER??"openai-compatible",providerModel(completion.model),usage.promptTokens,usage.cachedPromptTokens,usage.completionTokens,usage.totalTokens,providerRequestId(completion.id),latencyMs]);await client.query("UPDATE conversations SET updated_at=now() WHERE id=$1",[savedConversationId]);await client.query("COMMIT");}catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}return {...payload,conversationId:savedConversationId};
 }catch(error){await recordIncompleteUsage(request.authUser!.id,"failed",Date.now()-startedAt);request.log.error(error);return reply.code(502).send({error:{message:"AdaAI could not complete or save this response. Please try again."}});}
});

app.post<{Body:{conversationId?:string;messages?:Array<{role:"system"|"user"|"assistant";content:string}>}}>(
  "/v1/chat/completions/stream",
  {preHandler:authenticate},
  async(request,reply)=>{
    const input=parseChatInput(request.body);
    if(!input)return reply.code(400).send({error:{message:"Provide 1–100 valid messages within the total prompt size limit, and a valid conversation ID."}});
    if(!await enforceChatEntitlement(request,reply))return;
    if(!await enforceChatRateLimits(request,reply,request.authUser!.id))return;
    const {messages,conversationId}=input;
    const lastUser=[...messages].reverse().find(m=>m.role==="user")!;
    const startedAt=Date.now();
    if(conversationId){
      const own=await pool.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 AND archived_at IS NULL",[conversationId,request.authUser!.id]);
      if(!own.rowCount)return reply.code(404).send({error:{message:"Conversation not found."}});
    }
    const abort=new AbortController();
    const abortOnClose=()=>{if(!reply.raw.writableEnded)abort.abort();};
    reply.raw.on("close",abortOnClose);
    let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
    const waitForDrain=()=>new Promise<void>(resolve=>{
      const done=()=>{
        reply.raw.off("drain",done);
        reply.raw.off("close",done);
        abort.signal.removeEventListener("abort",done);
        resolve();
      };
      reply.raw.once("drain",done);
      reply.raw.once("close",done);
      abort.signal.addEventListener("abort",done,{once:true});
    });
    const write=async(value:string)=>{
      if(abort.signal.aborted||reply.raw.destroyed)return false;
      if(!reply.raw.write(value))await waitForDrain();
      return !abort.signal.aborted&&!reply.raw.destroyed;
    };
    let hijacked=false;
    let committed=false;
    try{
      const upstream=await fetch(`${modelGateway}/internal/chat/completions/stream`,{
        method:"POST",
        headers:{"content-type":"application/json"},
        body:JSON.stringify({messages}),
        signal:AbortSignal.any([abort.signal,AbortSignal.timeout(60000)])
      });
      if(!upstream.ok){
        const payload=await upstream.text();
        reply.raw.off("close",abortOnClose);
        return reply.code(upstream.status).header("content-type",upstream.headers.get("content-type")??"application/json").send(payload);
      }
      if(!upstream.body)return reply.code(502).send({error:{message:"Model provider returned no stream."}});
      reader=upstream.body.getReader();
      reply.hijack();
      hijacked=true;
      reply.raw.writeHead(200,{"content-type":"text/event-stream; charset=utf-8","cache-control":"no-cache, no-transform","x-accel-buffering":"no"});
      const decoder=new TextDecoder();
      let pending="";
      let answer="";
      let providerDone=false;
      let streamFailed=false;
      let streamUsage:ReturnType<typeof parseTokenUsage>={promptTokens:null,cachedPromptTokens:null,completionTokens:null,totalTokens:null};
      let streamModel:string|null=null;
      let streamRequestId:string|null=null;
      const processFrame=async(frame:string)=>{
        const lines=frame.split(/\r?\n/);
        const data=lines.filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trimStart()).join("\n");
        if(data==="[DONE]"){providerDone=true;return true;}
        if(data){
          try{
            const payload=JSON.parse(data) as {error?:{message?:string};id?:unknown;model?:unknown;usage?:unknown;choices?:Array<{delta?:{content?:unknown}}>};
            if(payload.error)throw new Error(payload.error.message??"Model stream failed.");
            if(payload.usage!==undefined)streamUsage=parseTokenUsage(payload.usage);
            if(payload.model!==undefined)streamModel=providerModel(payload.model);
            if(payload.id!==undefined)streamRequestId=providerRequestId(payload.id);
            const delta=payload.choices?.[0]?.delta?.content;
            if(typeof delta==="string"){
              answer+=delta;
              if(answer.length>250000)throw new Error("Model response exceeded the streaming limit.");
            }
          }catch(error){
            if(error instanceof SyntaxError){/* Preserve provider event data that is not a JSON delta. */}
            else throw error;
          }
        }
        return await write(frame+"\n\n");
      };
      streamLoop: while(!abort.signal.aborted&&!reply.raw.destroyed){
        const part=await reader.read();
        if(part.done)break;
        pending+=decoder.decode(part.value,{stream:true});
        for(;;){
          const boundary=pending.match(/\r?\n\r?\n/);
          if(!boundary||boundary.index===undefined)break;
          const frame=pending.slice(0,boundary.index);
          pending=pending.slice(boundary.index+boundary[0].length);
          if(frame&&!await processFrame(frame)){streamFailed=true;break streamLoop;}
          if(providerDone)break streamLoop;
        }
      }
      if(!abort.signal.aborted&&!reply.raw.destroyed&&!streamFailed&&pending.trim()){
        const tail=decoder.decode();
        const finalFrame=pending+tail;
        if(finalFrame.trim()&&!await processFrame(finalFrame))streamFailed=true;
      }
      if(abort.signal.aborted||reply.raw.destroyed)return;
      if(streamFailed)throw new Error("Client disconnected while streaming.");
      if(!providerDone)throw new Error("Model provider ended the stream before completion.");
      const client=await pool.connect();
      let savedConversationId=conversationId;
      try{
        await client.query("BEGIN");
        if(!savedConversationId){
          const created=await client.query("INSERT INTO conversations(user_id,title) VALUES($1,$2) RETURNING id",[request.authUser!.id,lastUser.content.trim().slice(0,80)||"New conversation"]);
          savedConversationId=created.rows[0].id;
        }else{
          await client.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE",[savedConversationId,request.authUser!.id]);
        }
        await client.query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'user',$2)",[savedConversationId,lastUser.content]);
        const assistant=await client.query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'assistant',$2) RETURNING id",[savedConversationId,answer]);
        await client.query("INSERT INTO usage_records(user_id,conversation_id,assistant_message_id,provider,model,prompt_tokens,cached_prompt_tokens,completion_tokens,total_tokens,request_id,latency_ms,outcome) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'completed')",[request.authUser!.id,savedConversationId,assistant.rows[0].id,process.env.MODEL_PROVIDER??"openai-compatible",streamModel,streamUsage.promptTokens,streamUsage.cachedPromptTokens,streamUsage.completionTokens,streamUsage.totalTokens,streamRequestId,Date.now()-startedAt]);
        await client.query("UPDATE conversations SET updated_at=now() WHERE id=$1",[savedConversationId]);
        await client.query("COMMIT");
        committed=true;
      }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
      if(await write(`event: adaai.conversation\ndata: ${JSON.stringify({conversationId:savedConversationId})}\n\n`)){
        await write("data: [DONE]\n\n");
      }
    }catch(error){
      request.log.error(error);
      if(hijacked&&!abort.signal.aborted&&!reply.raw.destroyed){
        await write(`event: error\ndata: ${JSON.stringify({error:{message:"AdaAI could not complete or save this response. Please try again."}})}\n\n`);
      }else if(!reply.sent&&!reply.raw.headersSent){
        return reply.code(502).send({error:{message:"AdaAI services are temporarily unavailable."}});
      }
    }finally{
      reply.raw.off("close",abortOnClose);
      if(!committed)await recordIncompleteUsage(request.authUser!.id,abort.signal.aborted?"aborted":"failed",Date.now()-startedAt);
      if(abort.signal.aborted)await reader?.cancel().catch(()=>{});
      reader?.releaseLock();
      if(hijacked&&!reply.raw.destroyed&&!reply.raw.writableEnded)reply.raw.end();
    }
  }
);

let stopRetentionCleanup: (() => void) | undefined;
app.addHook("onClose",async()=>{stopRetentionCleanup?.();await pool.end();});
async function start(){await initializeDatabase();stopRetentionCleanup=startRetentionCleanup(pool);await app.listen({port,host:"0.0.0.0"});}
start().catch(error=>{app.log.error(error);process.exit(1);});




