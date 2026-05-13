// Screen 3 — results dashboard: LeftPanel / MiddlePanel / RightPanel.
const { useState: useState3, useEffect: useEffect3, useRef: useRef3, useCallback: useCallback3, useMemo: useMemo3 } = React;

function HatAvatar({ hat, size=28 }) {
  const h = ALL_HATS.find(h => h.id === hat) || ALL_HATS[0];
  return (
    <div title={h.label} style={{
      width:size, height:size, borderRadius:'50%',
      background:h.color, border:'2px solid rgba(0,0,0,0.08)',
      display:'flex', alignItems:'center', justifyContent:'center',
      fontSize:size*0.45, flexShrink:0,
    }}>
      {h.emoji}
    </div>
  );
}

function LeftPanel({ activeTab, results, selectedHat, setSelectedHat, selection, setSelection }) {
  const final = results?.final;
  const agentByHat = useMemo3(() => {
    const m = {};
    (results?.agent_results || []).forEach(r => {
      if (!m[r.hat]) m[r.hat] = {};
      m[r.hat][r.step] = r.payload;
    });
    return m;
  }, [results]);

  const hat = HATS.find(h => h.id === selectedHat);
  const hatPayload = agentByHat[selectedHat] || {};
  const hatThemes = hatPayload[2]?.themes || hatPayload[3]?.themes || hatPayload[4]?.themes || [];

  const pickTheme = (key, rawIds, quotes) => {
    if (selection?.key === key) {
      setSelection(null);
    } else {
      setSelection({ key, rawIds: rawIds || [], quotes: quotes || [] });
    }
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100%' }}>
      {activeTab === 'agent' ? (
        <div style={{ display:'flex', flexDirection:'column', gap:12, flex:1, overflow:'hidden' }}>
          <div style={{ display:'flex', gap:8, flexShrink:0 }}>
            {HATS.map(h => (
              <div
                key={h.id}
                onClick={() => setSelectedHat(h.id)}
                title={h.label}
                style={{
                  width:54, height:54, borderRadius:10,
                  background: selectedHat===h.id ? h.color : '#F5F5F7',
                  border: selectedHat===h.id ? `2px solid ${h.color}` : '2px solid transparent',
                  cursor:'pointer', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
                  gap:2, transition:'all 0.15s',
                  boxShadow: selectedHat===h.id ? '0 2px 8px rgba(0,0,0,0.15)' : 'none',
                  transform: selectedHat===h.id ? 'translateY(-2px)' : 'none',
                }}
              >
                <span style={{ fontSize:20, lineHeight:1 }}>{h.emoji}</span>
                <span style={{ fontSize:9, fontWeight:700, color: selectedHat===h.id ? '#333' : '#999' }}>
                  {h.label.replace(' 모자','')}
                </span>
              </div>
            ))}
          </div>

          <div style={{ flex:1, overflowY:'auto', display:'flex', flexDirection:'column', gap:12 }}>
            <div style={{ padding:'14px 16px', borderRadius:14, background:hat.color+'44', boxShadow:'0 2px 8px rgba(0,0,0,0.1)' }}>
              <div style={{ fontWeight:700, fontSize:13, color:'#0F172A', marginBottom:6 }}>{hat.label} — {hat.desc}</div>
              <div style={{ fontSize:12, color:'#555', lineHeight:1.5 }}>
                {hatThemes.length > 0 ? `${hatThemes.length}개 주제 발견됨` : '아직 결과가 없습니다.'}
              </div>
            </div>

            <div style={{ fontWeight:700, fontSize:12, color:C.grayText, textTransform:'uppercase', letterSpacing:'0.08em' }}>발견된 주제 (Hat별 분석 결과)</div>
            {hatThemes.length === 0 && (
              <div style={{ fontSize:13, color:C.grayText, padding:8 }}>주제가 없습니다.</div>
            )}
            {hatThemes.map((th, i) => {
              const rawIds = th.raw_ids || [];
              const quotes = th.evidence_quotes || th.supporting_quotes || [];
              const key = `agent:${selectedHat}:${i}`;
              const active = selection?.key === key;
              return (
                <div
                  key={i}
                  onClick={() => pickTheme(key, rawIds, quotes)}
                  style={{
                    padding:'12px 14px', borderRadius:12,
                    background:'#fff',
                    border: active ? `1.5px solid ${hat.color}` : '1px solid #eee',
                    boxShadow: active ? `0 0 0 3px ${hat.color}55` : '0 1px 4px rgba(0,0,0,0.06)',
                    cursor:'pointer', transition:'all 0.15s',
                  }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
                    <div style={{ fontWeight:700, fontSize:13 }}>{th.label}</div>
                    <div style={{ fontSize:11, color:C.grayText }}>raw {rawIds.length}건</div>
                  </div>
                  {th.description && (
                    <div style={{ fontSize:12, color:'#555', lineHeight:1.55, marginBottom:6 }}>{th.description}</div>
                  )}
                  {(th.supporting_codes || th.codes) && (
                    <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
                      {(th.supporting_codes || th.codes).slice(0, 8).map((c, j) => (
                        <span key={j} style={{ fontSize:10, padding:'2px 8px', borderRadius:20, background:hat.color+'66', color:'#333' }}>{c}</span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* 최종 결과 (orchestrator) */
        <div style={{ flex:1, overflowY:'auto', display:'flex', flexDirection:'column', gap:14 }}>
          {!final ? (
            <div style={{ color:C.grayText, fontSize:13 }}>최종 결과가 아직 없습니다.</div>
          ) : (
            <>
              <div style={{ padding:'16px', borderRadius:14, background:'#0F172A', color:'#fff' }}>
                <div style={{ fontWeight:700, fontSize:13, marginBottom:8 }}>📊 핵심 결론</div>
                <div style={{ fontSize:13, lineHeight:1.7, color:'rgba(255,255,255,0.88)', whiteSpace:'pre-wrap' }}>
                  {final.conclusion}
                </div>
              </div>
              {(final.themes || []).map((th, i) => {
                const rawIds = th.raw_ids || [];
                const key = `final:${i}`;
                const active = selection?.key === key;
                return (
                  <div key={i}
                    onClick={() => {
                      if (selection?.key === key) setSelection(null);
                      else setSelection({ key, rawIds, quotes: th.supporting_quotes || [] });
                    }}
                    style={{
                      padding:'14px', borderRadius:12,
                      border: active ? `1.5px solid ${C.blue}` : '1px solid #eee',
                      background:'#fff',
                      boxShadow: active ? `0 0 0 3px ${C.blue}33` : 'none',
                      cursor:'pointer', transition:'all 0.15s',
                  }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:8 }}>
                      <div style={{ fontWeight:700, fontSize:13 }}>{th.label}</div>
                      <div style={{ marginLeft:'auto', fontSize:11, color:C.grayText, fontWeight:600 }}>raw {rawIds.length}건</div>
                    </div>
                    {th.definition && (
                      <div style={{ fontSize:12, color:'#555', lineHeight:1.6, marginBottom:8 }}>{th.definition}</div>
                    )}
                    {(th.hats_contributed || []).length > 0 && (
                      <div style={{ display:'flex', gap:4, marginBottom:8 }}>
                        {th.hats_contributed.map(h => <HatAvatar key={h} hat={h} size={20}/>)}
                      </div>
                    )}
                    {(th.supporting_quotes || []).slice(0, 3).map((q, j) => (
                      <div key={j} style={{ fontSize:11, color:'#666', borderLeft:`3px solid ${C.blue}`, padding:'4px 8px', marginTop:4, background:'#F8F9FB' }}>
                        <strong>[id={q.raw_id}]</strong> "{q.quote}"
                      </div>
                    ))}
                    {th.tensions && (
                      <div style={{ fontSize:11, color:'#A60', marginTop:8, fontStyle:'italic' }}>긴장: {th.tensions}</div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function excerptAround(text, quote, highlight, ctx = 18) {
  if (!text || !quote) return text || '';
  const idx = text.indexOf(quote);
  if (idx < 0) return quote;
  const start = Math.max(0, idx - ctx);
  const end = Math.min(text.length, idx + quote.length + ctx);
  const prefix = start > 0 ? '… ' : '';
  const suffix = end < text.length ? ' …' : '';
  return { prefix, before: text.slice(start, idx), quote: text.slice(idx, idx + quote.length), after: text.slice(idx + quote.length, end), suffix, highlight: highlight || null };
}

function MiddlePanel({ raw, showRawData, selection }) {
  const rawIds = selection?.rawIds || [];
  const quotes = selection?.quotes || [];

  const quoteByRaw = useMemo3(() => {
    const m = {};
    quotes.forEach(q => {
      if (q && typeof q === 'object' && q.raw_id != null && q.quote) {
        if (!m[q.raw_id]) m[q.raw_id] = [];
        m[q.raw_id].push({ quote: q.quote, highlight: q.highlight || null });
      }
    });
    return m;
  }, [quotes]);

  const rawById = useMemo3(() => {
    const m = {};
    raw.forEach(r => { m[r.idx] = r; });
    return m;
  }, [raw]);

  const excerpts = useMemo3(() => {
    if (!selection) return [];
    const out = [];
    rawIds.forEach(id => {
      const r = rawById[id];
      if (!r) return;
      const qs = quoteByRaw[id] || [];
      if (qs.length === 0) {
        const fallback = (r.text || '').slice(0, 90);
        out.push({ id, speaker: r.speaker, fallback, parts: null });
      } else {
        qs.forEach(qObj => {
          const q = qObj.quote.trim();
          const hl = qObj.highlight || null;
          const part = excerptAround(r.text || '', q, hl);
          out.push({ id, speaker: r.speaker, parts: typeof part === 'string' ? null : part, fallback: typeof part === 'string' ? part : null });
        });
      }
    });
    return out;
  }, [selection, rawIds, quoteByRaw, rawById]);

  const noQuotesAtAll = selection && quotes.length === 0;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100%' }}>
      <div style={{ fontWeight:700, fontSize:12, color:C.grayText, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:14, flexShrink:0 }}>
        근거 데이터 {selection && <span style={{ color:C.blue }}>· 발췌 {excerpts.length}건 · raw {rawIds.length}건</span>}
      </div>
      {!showRawData ? (
        <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', color:C.grayText, fontSize:13 }}>
          Raw 데이터 표시가 비활성화되었습니다
        </div>
      ) : !selection ? (
        <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:8, color:C.grayText, fontSize:13, padding:'0 24px', textAlign:'center' }}>
          <svg width={36} height={36} viewBox="0 0 24 24" fill="none">
            <path d="M9 5h7l4 4v10a2 2 0 01-2 2H9a2 2 0 01-2-2V7a2 2 0 012-2z" stroke="#bbb" strokeWidth={1.5}/>
            <path d="M14 5v5h5" stroke="#bbb" strokeWidth={1.5}/>
          </svg>
          왼쪽 패널에서 주제를 클릭하면<br/>해당 주제의 근거 발췌가 여기에 표시됩니다.
        </div>
      ) : excerpts.length === 0 ? (
        <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', color:C.grayText, fontSize:13 }}>
          이 주제에 연결된 발췌가 없습니다.
        </div>
      ) : (
        <div style={{ flex:1, overflowY:'auto', display:'flex', flexDirection:'column', gap:10 }}>
          {noQuotesAtAll && (
            <div style={{ fontSize:11, color:'#A60', background:'#FFF8E1', padding:'8px 10px', borderRadius:8, lineHeight:1.5 }}>
              ⚠️ 이 주제에는 발췌 인용이 저장돼 있지 않아 raw 발화의 시작 부분만 표시합니다. (이전 세션에서 분석된 결과예요. 새 세션부터는 발췌가 자동 추출됩니다.)
            </div>
          )}
          {excerpts.map((e, i) => (
            <div
              key={`${e.id}-${i}`}
              style={{
                padding:'12px 14px', borderRadius:12,
                border:'1px solid #eee', background:'#fff',
                boxShadow:'0 1px 4px rgba(0,0,0,0.05)',
              }}
            >
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                <div style={{ fontWeight:700, fontSize:11, color:C.blue, textTransform:'uppercase', letterSpacing:'0.06em' }}>
                  {e.speaker || `발화 ${e.id}`}
                </div>
                <div style={{ fontSize:10, color:'#999', fontFamily:'monospace' }}>id={e.id}</div>
              </div>
              <div style={{ fontSize:13, color:'#333', lineHeight:1.7 }}>
                {e.parts ? (
                  <>
                    <span style={{ color:'#999' }}>{e.parts.prefix}{e.parts.before}</span>
                    {(() => {
                      const fullQ = e.parts.quote;
                      const rawHl = e.parts.highlight;
                      const hl = (rawHl && fullQ.includes(rawHl))
                        ? rawHl
                        : (fullQ.length <= 40 ? fullQ : (fullQ.slice(0, 40).replace(/\S+$/, '') || fullQ.slice(0, 40)));
                      if (hl && fullQ.includes(hl)) {
                        const hi = fullQ.indexOf(hl);
                        return <>
                          {fullQ.slice(0, hi)}
                          <mark style={{ background:'#FFF3A8', padding:'1px 2px', borderRadius:3, color:'#222' }}>{hl}</mark>
                          {fullQ.slice(hi + hl.length)}
                        </>;
                      }
                      return fullQ;
                    })()}
                    <span style={{ color:'#999' }}>{e.parts.after}{e.parts.suffix}</span>
                  </>
                ) : (
                  <span>{e.fallback}{e.fallback && e.fallback.length >= 90 ? '…' : ''}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RightPanel({ session, results, setSelection }) {
  const initialMsgs = useMemo3(() => {
    const out = [];
    (results?.discussion || []).forEach(d => {
      out.push({ from:'agent', hat:d.hat, text:d.text, round:d.round });
    });
    (results?.qa || []).forEach(q => {
      out.push({ from: q.role === 'user' ? 'user' : 'orchestrator', text: q.text, citations: q.citations });
    });
    return out;
  }, [results]);

  const [msgs, setMsgs] = useState3([]);
  useEffect3(() => { setMsgs(initialMsgs); }, [initialMsgs]);
  const [input, setInput] = useState3('');
  const [sending, setSending] = useState3(false);
  const bottomRef = useRef3();

  const send = async () => {
    if (!input.trim() || sending) return;
    const q = input.trim();
    setInput('');
    setSending(true);
    setMsgs(m => [...m, { from:'user', text:q }]);
    try {
      const res = await fetch(`${API_BASE}/api/sessions/${session.sessionId}/qa`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'QA 실패');
      setMsgs(m => [...m, { from:'orchestrator', text: data.answer, citations: data.citations || [] }]);
    } catch (e) {
      setMsgs(m => [...m, { from:'orchestrator', text:`오류: ${e.message || e}`, citations:[] }]);
    } finally {
      setSending(false);
    }
  };

  useEffect3(() => {
    if (bottomRef.current) {
      bottomRef.current.parentElement.scrollTop = bottomRef.current.offsetTop;
    }
  }, [msgs]);

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100%' }}>
      <div style={{ fontWeight:700, fontSize:12, color:C.grayText, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:14, flexShrink:0 }}>
        토론 기록 / 오케스트레이터에게 질문
      </div>
      <div style={{ flex:1, overflowY:'auto', display:'flex', flexDirection:'column', gap:10 }}>
        {msgs.map((m, i) => {
          if (m.from === 'agent') {
            const h = ALL_HATS.find(x => x.id === m.hat) || ALL_HATS[0];
            return (
              <div key={i} style={{ animation:'fadeIn 0.2s ease' }}>
                <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:3 }}>
                  <HatAvatar hat={m.hat} size={22}/>
                  <span style={{ fontSize:11, color:C.grayText }}>{h.label}{m.round ? ` · R${m.round}` : ''}</span>
                </div>
                <div style={{
                  maxWidth:'92%', padding:'9px 14px', borderRadius:16,
                  background:'#F5F5F7', color:'#000', fontSize:12, lineHeight:1.55,
                  borderBottomLeftRadius:4,
                }}>{m.text}</div>
              </div>
            );
          }
          if (m.from === 'user') {
            return (
              <div key={i} style={{ display:'flex', justifyContent:'flex-end', animation:'fadeIn 0.2s ease' }}>
                <div style={{
                  maxWidth:'85%', padding:'9px 14px', borderRadius:16,
                  background:C.blue, color:'#fff', fontSize:12, lineHeight:1.55,
                  borderBottomRightRadius:4,
                }}>{m.text}</div>
              </div>
            );
          }
          // orchestrator reply
          return (
            <div key={i} style={{ animation:'fadeIn 0.2s ease' }}>
              <div style={{ fontSize:10, color:C.grayText, marginBottom:3, fontWeight:600 }}>오케스트레이터</div>
              <div style={{
                maxWidth:'92%', padding:'9px 14px', borderRadius:16,
                background:'#EEF6FF', color:'#000', fontSize:12, lineHeight:1.6,
                borderBottomLeftRadius:4,
              }}>
                {m.text}
                {(m.citations || []).length > 0 && (
                  <div style={{ marginTop:8, display:'flex', flexWrap:'wrap', gap:4 }}>
                    {m.citations.map(id => (
                      <span key={id}
                        onClick={() => setSelection({ key:`qa:${i}:${id}`, rawIds:[id], quotes:[] })}
                        style={{ fontSize:10, padding:'2px 8px', borderRadius:12, background:C.blue+'22', color:C.blue, cursor:'pointer', fontWeight:600 }}>
                        id={id}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef}/>
      </div>
      <div style={{ display:'flex', gap:8, flexShrink:0 }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key==='Enter' && send()}
          placeholder={sending ? '답변 생성 중…' : '오케스트레이터에게 질문하기...'}
          disabled={sending}
          style={{
            flex:1, height:40, borderRadius:20, border:`1px solid ${C.gray}`,
            padding:'0 16px', fontFamily:'Inter', fontSize:13, outline:'none',
          }}
        />
        <button onClick={send} disabled={sending || !input.trim()}
          style={{
            width:40, height:40, borderRadius:20, border:'none',
            background: sending || !input.trim() ? C.gray : C.blue, color:'#fff',
            cursor: sending || !input.trim() ? 'not-allowed' : 'pointer',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
          <svg width={16} height={16} viewBox="0 0 16 16" fill="none">
            <path d="M14 8L2 2l2.5 6L2 14l12-6z" fill="#fff"/>
          </svg>
        </button>
      </div>
    </div>
  );
}

function Screen3({ session, tweaks }) {
  const [activeTab, setActiveTab] = useState3('agent');
  const [results, setResults] = useState3(null);
  const [raw, setRaw] = useState3(session?.raw || []);
  const [selectedHat, setSelectedHat] = useState3('red');
  const [selection, setSelection] = useState3(null);

  useEffect3(() => { setSelection(null); }, [activeTab, selectedHat]);

  const reload = useCallback3(async () => {
    if (session?.demoResults) {
      setResults(session.demoResults);
      setRaw(session.raw || []);
      return;
    }
    if (!session?.sessionId) return;
    const [rRes, rawRes] = await Promise.all([
      fetch(`${API_BASE}/api/sessions/${session.sessionId}/results`),
      fetch(`${API_BASE}/api/sessions/${session.sessionId}/raw`),
    ]);
    if (rRes.ok) setResults(await rRes.json());
    if (rawRes.ok) setRaw(await rawRes.json());
  }, [session?.sessionId, session?.demoResults]);

  useEffect3(() => { reload(); }, [reload]);

  return (
    <div style={{ width:'100%', height:'100%', background:'#F5F5F7', display:'flex', flexDirection:'column' }}>
      <div style={{ height:56, background:'#fff', borderBottom:'1px solid #eee', display:'flex', alignItems:'center', padding:'0 24px', gap:12, flexShrink:0 }}>
        <div style={{ fontWeight:800, fontSize:15, color:'#0F172A' }}>질적 분석 결과</div>
        <div style={{ fontSize:11, color:C.grayText }}>· {session?.sessionId === 'demo' ? '데모 데이터' : session?.sessionId}</div>
        <div style={{ marginLeft:'auto', display:'flex', gap:8 }}>
          {[{id:'agent', label:'Agent별 결과'}, {id:'final', label:'최종 결과'}].map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              style={{
                padding:'5px 14px', borderRadius:10, border:'none', cursor:'pointer',
                fontFamily:'Inter', fontWeight:700, fontSize:12,
                background: activeTab===t.id ? '#000' : C.gray,
                color:'#fff',
              }}
            >{t.label}</button>
          ))}
        </div>
      </div>

      <div style={{ flex:1, display:'grid', gridTemplateColumns:'628fr 327fr 327fr', gap:16, padding:16, overflow:'hidden' }}>
        <div style={{ background:'#fff', borderRadius:20, boxShadow:C.shadow, padding:24, overflow:'hidden', display:'flex', flexDirection:'column' }}>
          <LeftPanel
            activeTab={activeTab}
            results={results}
            selectedHat={selectedHat}
            setSelectedHat={setSelectedHat}
            selection={selection}
            setSelection={setSelection}
          />
        </div>
        <div style={{ background:'#fff', borderRadius:20, boxShadow:C.shadow, padding:24, overflow:'hidden', display:'flex', flexDirection:'column' }}>
          <MiddlePanel raw={raw} showRawData={tweaks.showRawData !== false} selection={selection}/>
        </div>
        <div style={{ background:'#fff', borderRadius:20, boxShadow:C.shadow, padding:24, overflow:'hidden', display:'flex', flexDirection:'column' }}>
          <RightPanel session={session} results={results} setSelection={setSelection}/>
        </div>
      </div>
    </div>
  );
}

window.Screen3 = Screen3;
