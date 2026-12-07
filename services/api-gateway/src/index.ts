import Fastify from "fastify";
import bcrypt from "bcryptjs";
import { pool, initializeDatabase } from "./db.js";
import { authenticate, issueToken, type AuthUser } from "./auth.js";
const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
const port = Number(process.env.API_GATEWAY_PORT ?? 4000);
const modelGateway = process.env.MODEL_GATEWAY_URL ?? "http://localhost:4100";
app.decorateRequest("authUser", null);
app.get("/health", async (_request, reply) => { try { await pool.query("SELECT 1"); return { status: "ok", service: "api-gateway", database: "ok" }; } catch { return reply.code(503).send({ status: "degraded", service: "api-gateway", database: "unavailable" }); } });
app.post<{Body:{email?:string;password?:string;displayName?:string}}>("/v1/auth/register",async(request,reply)=>{
 const email=request.body?.email?.trim().toLowerCase(),password=request.body?.password,displayName=request.body?.displayName?.trim()||null;
 if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof password!=="string"||password.length<12||password.length>128)return reply.code(400).send({error:{message:"Enter a valid email and a password of 12–128 characters."}});
 try{const hash=await bcrypt.hash(password,12);const r=await pool.query("INSERT INTO users(email,display_name,auth_provider,password_hash) VALUES($1,$2,'password',$3) RETURNING id,email,display_name",[email,displayName,hash]);const row=r.rows[0] as {id:string;email:string;display_name:string|null};const user:AuthUser={id:row.id,email:row.email,displayName:row.display_name};return reply.code(201).send({user,accessToken:await issueToken(user),tokenType:"Bearer"});}
 catch(error){if((error as {code?:string}).code==="23505")return reply.code(409).send({error:{message:"An account with this email already exists."}});request.log.error(error);return reply.code(503).send({error:{message:"Account service is temporarily unavailable."}});}
});
app.post<{Body:{email?:string;password?:string}}>("/v1/auth/login",async(request,reply)=>{
 const email=request.body?.email?.trim().toLowerCase(),password=request.body?.password;if(!email||typeof password!=="string")return reply.code(400).send({error:{message:"Email and password are required."}});
 const r=await pool.query("SELECT id,email,display_name,password_hash FROM users WHERE lower(email)=lower($1) AND auth_provider='password' LIMIT 1",[email]);const row=r.rows[0] as {id:string;email:string;display_name:string|null;password_hash:string}|undefined;
 if(!row||!await bcrypt.compare(password,row.password_hash))return reply.code(401).send({error:{message:"Email or password is incorrect."}});
 const user:AuthUser={id:row.id,email:row.email,displayName:row.display_name};return {user,accessToken:await issueToken(user),tokenType:"Bearer"};
});
app.get("/v1/auth/me",{preHandler:authenticate},async request=>({user:request.authUser}));
app.post<{Body:{title?:string}}>("/v1/conversations",{preHandler:authenticate},async(request,reply)=>{const title=request.body?.title?.trim()||"New conversation";if(title.length>200)return reply.code(400).send({error:{message:"Title must be 200 characters or fewer."}});const r=await pool.query("INSERT INTO conversations(user_id,title) VALUES($1,$2) RETURNING id,title,created_at,updated_at",[request.authUser!.id,title]);return reply.code(201).send({conversation:r.rows[0]});});
app.get("/v1/conversations",{preHandler:authenticate},async request=>{const r=await pool.query("SELECT id,title,created_at,updated_at FROM conversations WHERE user_id=$1 AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 100",[request.authUser!.id]);return {conversations:r.rows};});
app.get<{Params:{id:string}}>("/v1/conversations/:id/messages",{preHandler:authenticate},async(request,reply)=>{const own=await pool.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 AND archived_at IS NULL",[request.params.id,request.authUser!.id]);if(!own.rowCount)return reply.code(404).send({error:{message:"Conversation not found."}});const r=await pool.query("SELECT id,role,content,created_at FROM messages WHERE conversation_id=$1 AND role IN ('user','assistant') ORDER BY created_at ASC LIMIT 500",[request.params.id]);return {messages:r.rows};});
app.post<{Body:{conversationId?:string;messages?:Array<{role:"system"|"user"|"assistant";content:string}>}}>("/v1/chat/completions",{preHandler:authenticate},async(request,reply)=>{
 const messages=request.body?.messages,conversationId=request.body?.conversationId;
 if(!Array.isArray(messages)||messages.length===0||messages.length>100||messages.some(m=>!m||!["system","user","assistant"].includes(m.role)||typeof m.content!=="string"||m.content.length>20000))return reply.code(400).send({error:{message:"Provide 1–100 valid messages with text content (maximum 20,000 characters each)."}});
 const lastUser=[...messages].reverse().find(m=>m.role==="user");if(!lastUser)return reply.code(400).send({error:{message:"At least one user message is required."}});
 if(conversationId){const own=await pool.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 AND archived_at IS NULL",[conversationId,request.authUser!.id]);if(!own.rowCount)return reply.code(404).send({error:{message:"Conversation not found."}});}
 try{
  const upstream=await fetch(`${modelGateway}/internal/chat/completions`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({messages}),signal:AbortSignal.timeout(60000)});
  const payload=await upstream.json().catch(()=>({error:{message:"Invalid response from model gateway."}}));
  if(!upstream.ok)return reply.code(upstream.status).send(payload);
  const answer=(payload as {choices?:Array<{message?:{content?:unknown}}>}).choices?.[0]?.message?.content;
  if(typeof answer!=="string")return reply.code(502).send({error:{message:"The model provider returned an unexpected response."}});
  const client=await pool.connect();let savedConversationId=conversationId;
  try{await client.query("BEGIN");if(!savedConversationId){const created=await client.query("INSERT INTO conversations(user_id,title) VALUES($1,$2) RETURNING id",[request.authUser!.id,lastUser.content.trim().slice(0,80)||"New conversation"]);savedConversationId=created.rows[0].id;}else{await client.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE",[savedConversationId,request.authUser!.id]);}
   await client.query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'user',$2),($1,'assistant',$3)",[savedConversationId,lastUser.content,answer]);
   await client.query("UPDATE conversations SET updated_at=now() WHERE id=$1",[savedConversationId]);await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  return {...payload,conversationId:savedConversationId};
 }catch(error){request.log.error(error);return reply.code(502).send({error:{message:"AdaAI could not complete or save this response. Please try again."}});}
});
app.addHook("onClose",async()=>{await pool.end();});
async function start(){await initializeDatabase();await app.listen({port,host:"0.0.0.0"});}
start().catch(error=>{app.log.error(error);process.exit(1);});
