"use client";
import { FormEvent, useEffect, useState } from "react";
export default function VerifyEmailPage() {
  const [token,setToken]=useState("");
  const [email,setEmail]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{setToken(new URLSearchParams(window.location.search).get("token")??"");},[]);
  async function verify() {
    if(!token)return; setBusy(true); setError(""); setMessage("");
    try {
      const response=await fetch("/api/v1/auth/verify-email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error?.message??"This verification link is invalid or has expired.");
      setMessage(data.message??"Email address verified.");
    } catch(e) { setError(e instanceof Error?e.message:"Unable to verify this email."); }
    finally { setBusy(false); }
  }
  useEffect(()=>{if(token)void verify();},[token]);
  async function resend(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response=await fetch("/api/v1/auth/resend-verification",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error?.message??"Unable to process the request.");
      setMessage(data.message??"If the account is eligible, instructions will be sent to the registered email address.");
    } catch(e) { setError(e instanceof Error?e.message:"Unable to process the request."); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><div className="brand">✳ AdaAI</div><section className="auth-card"><h1>Verify your email</h1><p className="subtext">Confirm your email address to help keep your AdaAI account secure.</p>{token?<button className="primary full" disabled={busy} onClick={()=>void verify()}>{busy?"Verifying…":"Verify email"}</button>:<form className="auth-form" onSubmit={resend}><label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><button className="primary full" disabled={busy}>{busy?"Sending…":"Resend verification email"}</button></form>}{message&&<p role="status">{message}</p>}{error&&<p className="error" role="alert">{error}</p>}<p className="hint"><a href="/">Back to AdaAI</a></p></section></main>;
}
