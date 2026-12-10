"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
type User = { id: string; email: string; displayName?: string | null };
type Conversation = { id: string; title: string; updated_at: string; is_pinned: boolean; archived_at: string | null };
type Message = { role: "user" | "assistant"; content: string };
type Session = { id: string; device_label: string; device_type: string; browser: string | null; created_at: string; expires_at: string; is_current: boolean };
let refreshInFlight: Promise<boolean> | null = null;
async function fetchWithSession(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
 const response = await fetch(input, init);
 if (response.status !== 401) return response;
 if (!refreshInFlight) {
  refreshInFlight = fetch("/api/v1/auth/refresh", { method: "POST" })
   .then(result => result.ok)
   .catch(() => false)
   .finally(() => { refreshInFlight = null; });
 }
 if (!await refreshInFlight) return response;
 return fetch(input, init);
}

export default function Home() {
 const [user,setUser]=useState<User|null>(null),[verificationNotice,setVerificationNotice]=useState(false),[authMode,setAuthMode]=useState<"login"|"register">("login");
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[displayName,setDisplayName]=useState("");
 const [conversations,setConversations]=useState<Conversation[]>([]),[activeId,setActiveId]=useState<string|null>(null),[messages,setMessages]=useState<Message[]>([]);
 const [searchTerm,setSearchTerm]=useState(""),[conversationScope,setConversationScope]=useState<"active"|"archived">("active"),[mobileHistoryOpen,setMobileHistoryOpen]=useState(false);
 const [input,setInput]=useState(""),[busy,setBusy]=useState(false),[authBusy,setAuthBusy]=useState(false),[error,setError]=useState("");
 const [sessionsOpen,setSessionsOpen]=useState(false),[sessions,setSessions]=useState<Session[]>([]),[sessionsBusy,setSessionsBusy]=useState(false),[sessionsError,setSessionsError]=useState("");
 const [accountToolsOpen,setAccountToolsOpen]=useState(false),[accountBusy,setAccountBusy]=useState(false),[accountError,setAccountError]=useState(""),[deletePassword,setDeletePassword]=useState("");
 const streamAbortRef=useRef<AbortController|null>(null);
 const loadConversations=useCallback(async(query="",scope:"active"|"archived"="active")=>{const params=new URLSearchParams({scope});if(query.trim())params.set("q",query.trim());const r=await fetchWithSession(`/api/v1/conversations?${params.toString()}`,{cache:"no-store"});if(r.ok){const d=await r.json();setConversations(d.conversations??[]);}},[]);
 const loadMessages=useCallback(async(id:string)=>{const r=await fetchWithSession(`/api/v1/conversations/${encodeURIComponent(id)}/messages`,{cache:"no-store"});if(r.ok){const d=await r.json();setMessages((d.messages??[]).map((m:Message)=>({role:m.role,content:m.content})));setActiveId(id);setMobileHistoryOpen(false);}},[]);
 useEffect(()=>{let live=true;fetchWithSession("/api/v1/auth/me",{cache:"no-store"}).then(async r=>r.ok? r.json():null).then(async d=>{if(live&&d?.user){setUser(d.user);await loadConversations();}}).catch(()=>{});return()=>{live=false;};},[loadConversations]);
 useEffect(()=>{if(!user)return;const timer=window.setTimeout(()=>{void loadConversations(searchTerm,conversationScope);},250);return()=>window.clearTimeout(timer);},[user,searchTerm,conversationScope,loadConversations]);
 async function authenticate(event:FormEvent<HTMLFormElement>){event.preventDefault();const registering=authMode==="register";setAuthBusy(true);setError("");setVerificationNotice(false);try{const r=await fetch(`/api/v1/auth/${authMode}`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password,displayName})});const d=await r.json();if(!r.ok)throw new Error(d.error?.message??"Unable to sign in.");setPassword("");if(registering&&d.emailVerificationPending===true){setVerificationNotice(true);return;}setUser(d.user);await loadConversations();}catch(e){setError(e instanceof Error?e.message:"Unable to sign in.");}finally{setAuthBusy(false);}}
 async function logout(){streamAbortRef.current?.abort();await fetch("/api/v1/auth/logout",{method:"POST"});setAuthMode("login");setUser(null);setConversations([]);setMessages([]);setActiveId(null);}
 async function openSessions(){setSessionsOpen(true);setSessionsBusy(true);setSessionsError("");try{const r=await fetchWithSession("/api/v1/auth/sessions",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error?.message??"Unable to load sessions.");setSessions(d.sessions??[]);}catch(e){setSessionsError(e instanceof Error?e.message:"Unable to load sessions.");}finally{setSessionsBusy(false);}}
 async function revokeSession(id:string){setSessionsBusy(true);setSessionsError("");try{const r=await fetchWithSession(`/api/v1/auth/sessions/${encodeURIComponent(id)}`,{method:"DELETE"});const d=await r.json();if(!r.ok)throw new Error(d.error?.message??"Unable to revoke session.");setSessions(current=>current.filter(s=>s.id!==id));}catch(e){setSessionsError(e instanceof Error?e.message:"Unable to revoke session.");}finally{setSessionsBusy(false);}}
 async function downloadAccountData(){setAccountBusy(true);setAccountError("");try{const r=await fetchWithSession("/api/v1/account/export",{cache:"no-store"});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error?.message??"Unable to export account data.");}const blob=await r.blob();const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="adaai-data-export.json";link.click();URL.revokeObjectURL(url);}catch(e){setAccountError(e instanceof Error?e.message:"Unable to export account data.");}finally{setAccountBusy(false);}}
 async function deleteAccount(event:FormEvent<HTMLFormElement>){event.preventDefault();setAccountBusy(true);setAccountError("");try{const r=await fetch("/api/v1/account",{method:"DELETE",headers:{"content-type":"application/json"},body:JSON.stringify({password:deletePassword})});const d=await r.json();if(!r.ok)throw new Error(d.error?.message??"Unable to delete account.");streamAbortRef.current?.abort();setAccountToolsOpen(false);setDeletePassword("");setUser(null);setConversations([]);setMessages([]);setActiveId(null);setAuthMode("login");setPassword("");}catch(e){setAccountError(e instanceof Error?e.message:"Unable to delete account.");}finally{setAccountBusy(false);}}
 async function revokeAllSessions(){setSessionsBusy(true);setSessionsError("");try{const r=await fetchWithSession("/api/v1/auth/sessions/revoke-all",{method:"POST"});const d=await r.json();if(!r.ok)throw new Error(d.error?.message??"Unable to sign out all devices.");setAuthMode("login");setUser(null);setConversations([]);setMessages([]);setActiveId(null);setSessionsOpen(false);setSessions([]);}catch(e){setSessionsError(e instanceof Error?e.message:"Unable to sign out all devices.");}finally{setSessionsBusy(false);}}
 async function newChat(){setMessages([]);setActiveId(null);setInput("");setError("");setMobileHistoryOpen(false);}
 async function updateConversation(id:string,changes:{title?:string;isPinned?:boolean;archived?:boolean}){try{const r=await fetchWithSession(`/api/v1/conversations/${encodeURIComponent(id)}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify(changes)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error?.message??"Unable to update conversation.");await loadConversations(searchTerm,conversationScope);}catch(e){setError(e instanceof Error?e.message:"Unable to update conversation.");}}
 function renameConversation(conversation:Conversation){const title=window.prompt("Rename conversation",conversation.title);if(title!==null)void updateConversation(conversation.id,{title});}
 async function send(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const text=input.trim();
  if(!text||busy)return;
  const next=[...messages,{role:"user" as const,content:text}];
  setMessages([...next,{role:"assistant",content:""}]);
  setInput("");
  setBusy(true);
  setError("");
  const controller=new AbortController();
  streamAbortRef.current=controller;
  try{
   const r=await fetchWithSession("/api/v1/chat/completions/stream",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({messages:next,...(activeId?{conversationId:activeId}:{})}),signal:controller.signal});
   if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error?.message??`Request failed (${r.status})`);}
   if(!r.body)throw new Error("AdaAI returned an empty stream.");
   const reader=r.body.getReader();
   const decoder=new TextDecoder();
   let buffer="";
   let eventName="message";
   let eventData:string[]=[];
   let answer="";
   let conversationId:string|null=null;
   let completed=false;
   const applyFrame=(frame:string)=>{
    eventName="message";
    eventData=[];
    for(const line of frame.split(/\r?\n/)){
     if(line.startsWith("event:"))eventName=line.slice(6).trim();
     else if(line.startsWith("data:"))eventData.push(line.slice(5).trimStart());
    }
    const data=eventData.join("\n");
    if(!data)return;
    if(eventName==="error"){const payload=JSON.parse(data);throw new Error(payload.error?.message??"AdaAI stream failed.");}
    if(eventName==="adaai.conversation"){conversationId=JSON.parse(data).conversationId;return;}
    if(data==="[DONE]"){completed=true;return;}
    try{
     const payload=JSON.parse(data);
     const delta=payload.choices?.[0]?.delta?.content;
     if(typeof delta==="string"){
      answer+=delta;
      setMessages(current=>{
       const copy=current.slice();
       const last=copy[copy.length-1];
       if(last?.role==="assistant")copy[copy.length-1]={...last,content:answer};
       return copy;
      });
     }
    }catch(error){if(error instanceof SyntaxError)return;throw error;}
   };
   const consume=()=>{
    for(;;){
     const boundary=buffer.match(/\r?\n\r?\n/);
     if(!boundary||boundary.index===undefined)return;
     const frame=buffer.slice(0,boundary.index);
     buffer=buffer.slice(boundary.index+boundary[0].length);
     applyFrame(frame);
    }
   };
   while(!completed){
    const part=await reader.read();
    if(part.done)break;
    buffer+=decoder.decode(part.value,{stream:true});
    consume();
   }
   buffer+=decoder.decode();
   if(buffer.trim()&&!completed)applyFrame(buffer);
   if(!completed)throw new Error("AdaAI stream ended before completion.");
   if(conversationId){setActiveId(conversationId);await loadConversations(searchTerm,conversationScope);}
  }catch(e){
   setMessages(messages);
   setError(controller.signal.aborted?"Response cancelled.":e instanceof Error?e.message:"Unable to reach AdaAI.");
  }finally{
   if(streamAbortRef.current===controller)streamAbortRef.current=null;
   setBusy(false);
  }
 }
 if(!user)return <main className="auth-shell"><div className="brand">✳ AdaAI</div><section className="auth-card"><div className="auth-mark">✳</div><h1>{authMode==="login"?"Welcome back":"Create your AdaAI account"}</h1><p className="subtext">Your helpful AI for ideas, learning and everyday life.</p><div className="tabs"><button className={authMode==="login"?"selected":""} onClick={()=>{setAuthMode("login");setError("");}}>Sign in</button><button className={authMode==="register"?"selected":""} onClick={()=>{setAuthMode("register");setError("");}}>Create account</button></div><form className="auth-form" onSubmit={authenticate}>{authMode==="register"&&<label>Your name<input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="How should AdaAI call you?" maxLength={100}/></label>}<label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" autoComplete={authMode==="login"?"current-password":"new-password"} minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/></label>{authMode==="login"&&<div className="auth-links"><a href="/forgot-password">Forgot password?</a></div>}<button className="primary full" disabled={authBusy}>{authBusy?"Please wait…":authMode==="login"?"Sign in":"Create account"}</button></form>{verificationNotice&&<p role="status">Account created. Verify your email before signing in. Check your inbox, or <a href="/verify-email">request a new verification link</a>.</p>}{error&&<p className="error" role="alert">{error}</p>}<p className="hint">By continuing, you agree to use AdaAI responsibly.</p></section></main>;
 return <main className="app-shell"><aside className={`sidebar ${mobileHistoryOpen?"mobile-open":""}`}><div className="sidebar-top"><div className="brand">✳ AdaAI</div><button className="history-close" onClick={()=>setMobileHistoryOpen(false)}>Close</button></div><button className="new-chat" onClick={newChat}>＋ New chat</button><div className="history-tools"><input type="search" aria-label="Search conversations" placeholder="Search conversations" value={searchTerm} onChange={event=>setSearchTerm(event.target.value)}/><div className="history-scopes"><button className={conversationScope==="active"?"selected":""} onClick={()=>setConversationScope("active")}>Recent</button><button className={conversationScope==="archived"?"selected":""} onClick={()=>setConversationScope("archived")}>Archived</button></div></div><nav className="history">{conversations.length===0?<p className="history-empty">No conversations found.</p>:conversations.map(c=><div className="conversation-row" key={c.id}><button className={`history-item ${activeId===c.id?"active":""}`} onClick={()=>loadMessages(c.id)}>{c.title}</button><div className="conversation-actions"><button className="conversation-action" aria-label={c.is_pinned?`Unpin conversation ${c.title}`:`Pin conversation ${c.title}`} aria-pressed={c.is_pinned} onClick={()=>void updateConversation(c.id,{isPinned:!c.is_pinned})}>{c.is_pinned?"★":"☆"}</button><button className="conversation-action" aria-label={`Rename conversation ${c.title}`} onClick={()=>renameConversation(c)}>✎</button><button className="conversation-action" aria-label={conversationScope==="active"?`Archive conversation ${c.title}`:`Restore conversation ${c.title}`} onClick={()=>void updateConversation(c.id,{archived:conversationScope==="active"})}>{conversationScope==="active"?"↧":"↥"}</button></div></div>)}</nav><div className="account"><div className="avatar">{(user.displayName||user.email).slice(0,1).toUpperCase()}</div><div className="account-meta"><strong>{user.displayName||"AdaAI member"}</strong><small>{user.email}</small></div><button className="sessions-button" onClick={()=>{setAccountToolsOpen(true);setAccountError("");}}>Your data</button><button className="sessions-button" onClick={openSessions}>Sessions</button><button className="logout" onClick={logout} aria-label="Sign out" title="Sign out">↗</button></div></aside><section className="workspace"><header className="mobile-head"><span className="brand">✳ AdaAI</span><div className="mobile-actions"><button onClick={()=>setMobileHistoryOpen(true)}>History</button><button onClick={()=>{setAccountToolsOpen(true);setAccountError("");}}>Your data</button><button onClick={openSessions}>Sessions</button><button onClick={logout}>Sign out</button></div></header><div className="hero"><h1>{messages.length?"":"What would you like to do?"}</h1>{!messages.length&&<p>A helpful AI for ideas, everyday questions, planning and getting things done.</p>}{verificationNotice&&<p role="status">A verification link has been requested for your email. Check your inbox, or <a href="/verify-email">resend verification</a>.</p>}</div><div className="chat-area"><div className="messages" aria-live="polite">{messages.map((m,i)=><div className={`message ${m.role}`} key={i}><span className="role-label">{m.role==="assistant"?"AdaAI":"You"}</span><div>{m.content}</div></div>)}{busy&&<div className="message assistant"><span className="role-label">AdaAI</span><div>Thinking…</div></div>}</div><form className="composer" onSubmit={send}><textarea aria-label="Message AdaAI" placeholder="Ask AdaAI anything…" value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/>{busy?<button type="button" className="primary" onClick={()=>streamAbortRef.current?.abort()}>Cancel</button>:<button className="primary" disabled={!input.trim()}>Send ↑</button>}</form>{error&&<p className="error" role="alert">{error}</p>}<p className="hint">AI can make mistakes. Check important information.</p></div></section>{accountToolsOpen&&<div className="session-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget&&!accountBusy)setAccountToolsOpen(false);}}><section className="session-dialog" role="dialog" aria-modal="true" aria-labelledby="account-tools-title"><header className="session-heading"><div><h2 id="account-tools-title">Your data</h2><p>Export a copy or permanently delete your AdaAI account and its stored data.</p></div><button className="session-close" onClick={()=>setAccountToolsOpen(false)} aria-label="Close" disabled={accountBusy}>×</button></header><div className="session-footer"><button className="session-done" disabled={accountBusy} onClick={downloadAccountData}>{accountBusy?"Please wait…":"Download my data"}</button></div><form className="auth-form" onSubmit={deleteAccount}><label>Current password<input type="password" autoComplete="current-password" minLength={12} maxLength={128} required value={deletePassword} onChange={e=>setDeletePassword(e.target.value)}/></label><p className="hint">Deleting your account permanently removes its conversations, messages, preferences, sessions and authentication records. This cannot be undone.</p><button className="danger-button" disabled={accountBusy||!deletePassword}>{accountBusy?"Please wait…":"Delete account and all data"}</button></form>{accountError&&<p className="error" role="alert">{accountError}</p>}<footer className="session-footer"><button className="session-done" disabled={accountBusy} onClick={()=>setAccountToolsOpen(false)}>Close</button></footer></section></div>}{sessionsOpen&&<div className="session-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)setSessionsOpen(false);}}><section className="session-dialog" role="dialog" aria-modal="true" aria-labelledby="sessions-title"><header className="session-heading"><div><h2 id="sessions-title">Signed-in sessions</h2><p>Manage devices that can access your AdaAI account.</p></div><button className="session-close" onClick={()=>setSessionsOpen(false)} aria-label="Close">×</button></header>{sessionsBusy&&<p className="session-empty">Loading sessions…</p>}{!sessionsBusy&&sessions.length===0&&<p className="session-empty">No active sessions found.</p>}<div className="session-list">{sessions.map(s=><article className="session-item" key={s.id}><div className="session-info"><strong>{s.device_label || (s.is_current ? "This device" : "Other signed-in device")}</strong><span>{s.device_type !== "unknown" ? s.device_type : "Device"}{s.browser ? " · " + s.browser : ""} · Signed in {new Date(s.created_at).toLocaleString()}</span><small>Expires {new Date(s.expires_at).toLocaleString()} · Session {s.id.slice(0,8)}</small></div><div className="session-actions">{s.is_current?<span className="current-session">Current</span>:<button disabled={sessionsBusy} onClick={()=>revokeSession(s.id)}>Sign out</button>}</div></article>)}</div>{sessionsError&&<p className="error" role="alert">{sessionsError}</p>}<footer className="session-footer"><button className="danger-button" disabled={sessionsBusy||sessions.length===0} onClick={revokeAllSessions}>Sign out all devices</button><button className="session-done" onClick={()=>setSessionsOpen(false)}>Done</button></footer></section></div>}</main>;
}

