// Screen 2 — live pipeline progress via SSE.
const { useState: useState2, useEffect: useEffect2, useRef: useRef2 } = React;

function StepIcon({ status }) {
  if (status === 'done') return (
    <div style={{ width:56, height:56, borderRadius:28, background:C.blueLight, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
      <svg width={20} height={15} viewBox="0 0 22 17" fill="none">
        <path d="M2 8l5 5L20 2" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
  );
  if (status === 'active') return (
    <div style={{ width:56, height:56, borderRadius:28, background:C.green, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, animation:'pulse 1.5s infinite' }}>
      <svg width={20} height={20} viewBox="0 0 22 22" fill="none">
        <circle cx={11} cy={11} r={4} fill="#fff"/>
        <path d="M11 3v2M11 17v2M3 11h2M17 11h2" stroke="#fff" strokeWidth={2} strokeLinecap="round"/>
      </svg>
    </div>
  );
  return (
    <div style={{ width:56, height:56, borderRadius:28, background:C.gray, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
      <svg width={18} height={4} viewBox="0 0 20 4" fill="none">
        {[0,8,16].map(x => <circle key={x} cx={x+2} cy={2} r={2} fill="#aaa"/>)}
      </svg>
    </div>
  );
}

function HatDot({ hat, status }) {
  const h = ALL_HATS.find(x => x.id === hat) || ALL_HATS[0];
  return (
    <div title={`${h.label} — ${status}`} style={{
      width:26, height:26, borderRadius:'50%', background:h.color,
      border:'2px solid rgba(0,0,0,0.08)',
      display:'flex', alignItems:'center', justifyContent:'center', fontSize:11,
      opacity: status === 'pending' ? 0.35 : 1,
      animation: status === 'running' ? 'pulse 1.2s infinite' : 'none',
      boxShadow: status === 'done' ? `0 0 0 2px ${C.blueLight}` : 'none',
    }}>{h.emoji}</div>
  );
}

function Screen2({ session, onDone }) {
  const [currentStep, setCurrentStep] = useState2(0);
  const [agentStatus, setAgentStatus] = useState2({});
  const [discussionMsgs, setDiscussionMsgs] = useState2([]);
  const [errorMsg, setErrorMsg] = useState2('');
  const sseRef = useRef2(null);
  const onDoneRef = useRef2(onDone);
  onDoneRef.current = onDone;

  useEffect2(() => {
    if (!session?.sessionId) return;
    const es = new EventSource(`${API_BASE}/api/sessions/${session.sessionId}/events`);
    sseRef.current = es;

    const setHat = (step, hat, status) => {
      setAgentStatus(s => ({ ...s, [`${step}:${hat}`]: status }));
    };

    es.addEventListener('hello', () => {});
    es.addEventListener('started', () => {});
    es.addEventListener('step', e => {
      const d = JSON.parse(e.data);
      setCurrentStep(d.step);
    });
    es.addEventListener('agent_progress', e => {
      const d = JSON.parse(e.data);
      setHat(d.step, d.hat, d.status);
    });
    es.addEventListener('agent_result', e => {
      const d = JSON.parse(e.data);
      setHat(d.step, d.hat, 'done');
    });
    es.addEventListener('discussion_round', () => {});
    es.addEventListener('discussion_message', e => {
      const d = JSON.parse(e.data);
      setDiscussionMsgs(m => [...m, d]);
    });
    es.addEventListener('final_result', () => {});
    es.addEventListener('done', () => {
      es.close();
      setTimeout(() => onDoneRef.current?.(), 800);
    });
    es.addEventListener('error', e => {
      try { setErrorMsg(JSON.parse(e.data).message || ''); } catch {}
    });
    es.addEventListener('close', () => { es.close(); });
    es.onerror = () => {};

    return () => { try { es.close(); } catch {} };
  }, [session?.sessionId]);

  const status = (idx) => {
    const stepNum = idx + 1;
    if (stepNum < currentStep) return 'done';
    if (stepNum === currentStep) return 'active';
    return 'pending';
  };

  const hatStatus = (step, hat) => agentStatus[`${step}:${hat}`] || 'pending';

  return (
    <div style={{ width:'100%', height:'100%', display:'flex', background:'#fafafa', overflow:'hidden' }}>
      {/* Left: pipeline */}
      <div style={{ flex:'0 0 600px', padding:'48px 48px 24px', overflowY:'auto' }}>
        <div style={{ marginBottom:32 }}>
          <div style={{ fontSize:13, color:C.grayText, letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:6 }}>분석 진행 중</div>
          <h2 style={{ fontSize:24, fontWeight:800, color:'#0F172A' }}>Thematic Analysis Pipeline</h2>
          <p style={{ fontSize:13, color:C.grayText, marginTop:6 }}>
            세션 <code style={{ background:'#eee', padding:'2px 6px', borderRadius:4 }}>{session?.sessionId}</code> · {session?.modelLabel}
          </p>
        </div>

        {STEPS.map((step, idx) => {
          const st = status(idx);
          const showHats = step.showHats || false;
          return (
            <div key={step.id} style={{ display:'flex', flexDirection:'row', alignItems:'stretch', width:'100%' }}>
              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', width:56 }}>
                <StepIcon status={st} />
                {idx < STEPS.length - 1 && (
                  <div style={{
                    width:2, flexGrow:1, minHeight:16,
                    background: st === 'done' ? C.blueLight : C.gray,
                    margin:'4px 0',
                  }}/>
                )}
              </div>
              <div style={{ paddingLeft:20, paddingBottom: idx < STEPS.length-1 ? 24 : 0, flex:1 }}>
                <div style={{ fontWeight:700, fontSize:14, color: st === 'pending' ? C.grayMid : '#0F172A' }}>
                  {step.label}
                </div>
                <div style={{ fontSize:12, color:C.grayText, marginTop:4 }}>{step.sub}</div>
                {showHats && st !== 'pending' && (
                  <div style={{ display:'flex', gap:8, marginTop:10 }}>
                    {HATS.map(h => (
                      <HatDot key={h.id} hat={h.id} status={hatStatus(step.id, h.id)} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {errorMsg && (
          <div style={{ marginTop:20, padding:'12px 16px', borderRadius:8, background:'#FEE', color:'#B00', fontSize:13 }}>
            오류: {errorMsg}
          </div>
        )}
      </div>

      {/* Right: live discussion stream */}
      <div style={{ flex:1, padding:'48px 48px 24px', overflowY:'auto', borderLeft:'1px solid #eee', background:'#fff' }}>
        <div style={{ fontWeight:700, fontSize:12, color:C.grayText, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:16 }}>
          토론 실시간 스트림
        </div>
        {discussionMsgs.length === 0 ? (
          <div style={{ color:C.grayText, fontSize:13 }}>3단계(Discussion) 도달 시 토론이 표시됩니다.</div>
        ) : (
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            {discussionMsgs.filter(m => m.role !== 'prep').map((m, i) => {
              const h = ALL_HATS.find(x => x.id === m.hat) || { color:'#94a3b8', emoji:'🔵', label: m.hat };
              const roleLabel = { present:'발표', react:'반응', rebuttal:'재반박', synthesis:'종합' }[m.role] || '';
              const isSynthesis = m.role === 'synthesis';
              return (
                <div key={i} style={{ animation:'fadeIn 0.3s ease', background: isSynthesis ? '#F0F4FF' : 'transparent', borderRadius: isSynthesis ? 8 : 0, padding: isSynthesis ? '10px 12px' : 0 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:4 }}>
                    <div style={{ width:22, height:22, borderRadius:11, background:h.color, display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, border:'1.5px solid rgba(0,0,0,0.08)' }}>{h.emoji}</div>
                    <span style={{ fontSize:11, color:C.grayText, fontWeight:600 }}>{h.label}</span>
                    {roleLabel && <span style={{ fontSize:10, color:'#fff', background: h.color, borderRadius:4, padding:'1px 6px', fontWeight:600 }}>{roleLabel}</span>}
                  </div>
                  <div style={{ fontSize:13, lineHeight:1.6, color:'#333', paddingLeft:28 }}>{typeof m.text === 'string' ? m.text : JSON.stringify(m.text)}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

window.Screen2 = Screen2;
