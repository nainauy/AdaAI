"use client";
import { FormEvent, useState } from "react";
export default function ForgotPasswordPage() {
  const [email,setEmail]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response=await fetch("/api/v1/auth/forgot-password",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error?.message??"Unable to process the request.");
      setMessage(data.message??"If the account is eligible, instructions will be sent to the registered email address.");
    } catch(e) { setError(e instanceof Error?e.message:"Unable to process the request."); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><div className="brand">✳ AdaAI</div><section className="auth-card"><h1>Reset your password</h1><p className="subtext">Enter your account email. If it is eligible, we’ll send a secure reset link.</p><form className="auth-form" onSubmit={submit}><label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><button className="primary full" disabled={busy}>{busy?"Sending…":"Send reset link"}</button></form>{message&&<p role="status">{message}</p>}{error&&<p className="error" role="alert">{error}</p>}<p className="hint"><a href="/">Back to sign in</a></p></section></main>;
}
