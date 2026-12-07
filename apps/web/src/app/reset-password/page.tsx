"use client";
import { FormEvent, useEffect, useState } from "react";
export default function ResetPasswordPage() {
  const [token,setToken]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{setToken(new URLSearchParams(window.location.search).get("token")??"");},[]);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response=await fetch("/api/v1/auth/reset-password",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token,password})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error?.message??"This reset link is invalid or has expired.");
      setMessage(data.message??"Password updated. Please sign in again."); setPassword("");
    } catch(e) { setError(e instanceof Error?e.message:"Unable to reset your password."); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><div className="brand">✳ AdaAI</div><section className="auth-card"><h1>Choose a new password</h1><p className="subtext">Reset links are single-use and expire after 30 minutes.</p><form className="auth-form" onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/></label><button className="primary full" disabled={busy||!token}>{busy?"Updating…":"Update password"}</button></form>{message&&<p role="status">{message} <a href="/">Sign in</a></p>}{error&&<p className="error" role="alert">{error}</p>}{!token&&<p className="error" role="alert">Reset token is missing. Request a new link.</p>}<p className="hint"><a href="/forgot-password">Request another reset link</a></p></section></main>;
}
