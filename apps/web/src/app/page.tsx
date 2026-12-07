"use client";
import { FormEvent, useState } from "react";
type Message = { role: "user" | "assistant"; content: string };
const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const text = input.trim(); if (!text || busy) return;
    const next: Message[] = [...messages, { role: "user", content: text }];
    setMessages(next); setInput(""); setBusy(true); setError("");
    try {
      const response = await fetch(`${apiBase}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: next }) });
      if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error?.message ?? `Request failed (${response.status})`); }
      const data = await response.json(); const answer = data.choices?.[0]?.message?.content;
      if (typeof answer !== "string") throw new Error("The AI provider returned an unexpected response.");
      setMessages([...next, { role: "assistant", content: answer }]);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to reach AdaAI."); }
    finally { setBusy(false); }
  }
  return <main className="shell"><header className="top"><div className="brand">✳ AdaAI</div><span className="pill">Early preview</span></header>
    <section className="hero"><h1>What would you like to do?</h1><p>A helpful AI for ideas, everyday questions, planning and getting things done. Start with a question — AdaAI will help you take the next step.</p></section>
    <section className="chat"><div className="messages" aria-live="polite">{messages.map((m,i)=><div className={`message ${m.role}`} key={i}>{m.content}</div>)}{busy&&<div className="message assistant">Thinking…</div>}</div>
      <form className="composer" onSubmit={send}><textarea aria-label="Message AdaAI" placeholder="Ask AdaAI anything…" value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/><button disabled={busy||!input.trim()}>{busy?"Sending…":"Send"}</button></form>
      {error&&<p className="error" role="alert">{error}</p>}<p className="hint">AI can make mistakes. Check important information.</p></section></main>;
}
