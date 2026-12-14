import React, { FormEvent, useState } from 'react';
import { CalendarCheck, Link as LinkIcon, MessageCircle, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { studentAssistantApi } from '../services/api';
import { StudentCaseExplanation } from '../types';

type Message = { role: 'assistant' | 'student'; text: string };

export const StudentAIAssistant: React.FC<{ cases: { id: string; status: string; currentDepartment: string }[] }> = ({ cases }) => {
  const [selectedCaseId, setSelectedCaseId] = useState(cases[0]?.id ?? '');
  const [explanation, setExplanation] = useState<StudentCaseExplanation | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', text: 'Hi. I can help explain your own case, upcoming appointments and follow-up needs using the information already in your SECOND CHANCE account.' },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const explain = async (caseId: string) => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      setExplanation(await studentAssistantApi.explainCase(caseId));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to explain this case.');
    } finally {
      setLoading(false);
    }
  };

  const submitMessage = async (event: FormEvent) => {
    event.preventDefault();
    const message = input.trim();
    if (!message) return;
    setInput('');
    setMessages((current) => [...current, { role: 'student', text: message }]);
    setLoading(true);
    setError(null);
    try {
      const response = await studentAssistantApi.chat(message, selectedCaseId || undefined);
      setMessages((current) => [...current, { role: 'assistant', text: `${response.answer}\n\nNext: ${response.recommendedAction}` }]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The support assistant could not answer this question.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#043344]/95 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#62D84E]">Personal support companion</p>
            <h2 className="mt-1 font-display text-xl font-bold text-white flex items-center gap-2"><Sparkles className="h-5 w-5 text-[#62D84E]" /> AI Support Assistant</h2>
          </div>
          <ShieldCheck className="h-7 w-7 text-[#7cc4ff]" />
        </div>
        <div className="h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#002633] p-4 space-y-3">
          {messages.map((message, index) => (
            <div key={index} className={`flex ${message.role === 'student' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm ${message.role === 'student' ? 'bg-[#62D84E] text-[#002B3A]' : 'border border-white/10 bg-[#043344] text-[#d7e8ed]'}`}>{message.text}</div>
            </div>
          ))}
        </div>
        <form onSubmit={submitMessage} className="flex gap-2">
          <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about your case, appointments or next step…" className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#002633] px-4 py-3 text-sm text-white placeholder:text-[#7ea6b5]" />
          <button type="submit" disabled={loading || !input.trim()} className="rounded-xl bg-[#62D84E] px-4 py-3 text-[#002B3A] disabled:opacity-50" aria-label="Send"><Send className="h-4 w-4" /></button>
        </form>
        {error && <p role="alert" className="text-xs text-[#ffb5b2]">{error}</p>}
      </div>

      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl border border-white/10 bg-[#043344]/95 p-5 space-y-3">
          <h3 className="font-display font-bold text-white flex items-center gap-2"><MessageCircle className="h-4 w-4 text-[#7cc4ff]" /> Your case explanation</h3>
          {cases.length ? (
            <div className="flex gap-2">
              <select value={selectedCaseId} onChange={(event) => { setSelectedCaseId(event.target.value); setExplanation(null); }} className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#002633] px-3 py-2 text-xs text-white">
                {cases.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.status}</option>)}
              </select>
              <button type="button" disabled={loading} onClick={() => void explain(selectedCaseId)} className="rounded-xl border border-[#62D84E]/40 px-3 py-2 text-xs font-bold text-[#62D84E]">Explain</button>
            </div>
          ) : <p className="text-xs text-[#9ec5d1]">No recovery case is linked to your account.</p>}
          {explanation && (
            <div className="space-y-3 text-xs">
              <p className="leading-relaxed text-[#d7e8ed]">{explanation.simpleExplanation}</p>
              <div><span className="font-bold text-[#9ec5d1]">Next recommended action:</span><p className="mt-1 text-[#62D84E]">{explanation.nextRecommendedAction}</p></div>
              {explanation.humanAdvisorNeeded && <p className="rounded-lg border border-[#ffc368]/30 bg-[#E89B32]/10 p-2 text-[#ffc368]">A human advisor should confirm the next step.</p>}
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#043344]/95 p-5 space-y-3">
          <h3 className="font-display font-bold text-white flex items-center gap-2"><CalendarCheck className="h-4 w-4 text-[#62D84E]" /> Follow-ups and appointments</h3>
          <p className="text-xs leading-relaxed text-[#b6d0da]">Use the assistant to check upcoming or missed appointments, pending follow-ups and unread reminders.</p>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/app/appointments" className="rounded-xl border border-white/10 bg-[#002633] px-3 py-2.5 text-xs font-bold text-[#7cc4ff] text-center">Appointments</Link>
            <Link to="/app/recovery" className="rounded-xl border border-white/10 bg-[#002633] px-3 py-2.5 text-xs font-bold text-[#62D84E] text-center">Recovery</Link>
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#002633] p-4 text-xs text-[#9ec5d1] flex gap-2">
          <LinkIcon className="h-4 w-4 shrink-0 text-[#62D84E]" />
          <p>Support recommendations are limited to information available in your account. The assistant does not make eligibility or outcome decisions.</p>
        </div>
      </div>
    </section>
  );
};
