// Screen 1 — file upload, model/key selection, session resume, demo preview.
const { useState, useRef, useCallback } = React;

function Screen1({ onCreated, onDemo, tweaks }) {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [fileText, setFileText] = useState('');
  const [modelLabel, setModelLabel] = useState(tweaks.model || MODELS[0]);
  const [modelOpen, setModelOpen] = useState(false);
  const [keys, setKeys] = useState({ openai: '', anthropic: '', gemini: '', ollama: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resumeId, setResumeId] = useState('');
  const fileRef = useRef();

  const provider = MODEL_CATALOG.find(m => m.label === modelLabel)?.provider || 'openai';

  const readFile = (f) => {
    const reader = new FileReader();
    reader.onload = e => setFileText(String(e.target.result || ''));
    reader.readAsText(f);
    setFile(f);
  };

  const handleDrop = useCallback(e => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) readFile(f);
  }, []);

  const handleFile = e => {
    if (e.target.files[0]) readFile(e.target.files[0]);
  };

  const isLocal = provider === 'ollama';
  const canSubmit = file && fileText && (isLocal || keys[provider]?.trim()) && !submitting;

  const submit = async () => {
    setError('');
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const body = {
        provider,
        model_label: modelLabel,
        api_key: isLocal ? 'ollama' : keys[provider].trim(),
        file_name: file.name,
        file_text: fileText,
      };
      const res = await fetch(`${API_BASE}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`서버 오류 (${res.status}): ${txt}`);
      }
      const data = await res.json();
      const runRes = await fetch(`${API_BASE}/api/sessions/${data.session_id}/run`, { method: 'POST' });
      if (!runRes.ok) throw new Error(`분석 시작 실패: ${await runRes.text()}`);
      onCreated({
        sessionId: data.session_id,
        raw: data.raw,
        provider,
        modelLabel,
      });
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setSubmitting(false);
    }
  };


  const resume = async () => {
    setError('');
    if (!resumeId.trim() || (!isLocal && !keys[provider]?.trim())) {
      setError('세션 ID와 선택한 provider의 API 키가 필요합니다.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/sessions/${resumeId.trim()}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, model_label: modelLabel, api_key: isLocal ? 'ollama' : keys[provider].trim() }),
      });
      if (!res.ok) throw new Error(`이어가기 실패 (${res.status}): ${await res.text()}`);
      const rawRes = await fetch(`${API_BASE}/api/sessions/${resumeId.trim()}/raw`);
      const raw = rawRes.ok ? await rawRes.json() : [];
      onCreated({ sessionId: resumeId.trim(), raw, provider, modelLabel });
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ width:'100%', height:'100%', display:'flex', alignItems:'center', justifyContent:'center', background:'#fafafa', overflowY:'auto' }}>
      <div style={{ display:'flex', flexDirection:'column', gap:24, alignItems:'center', width:560, padding:'40px 0' }}>
        <div style={{ textAlign:'center' }}>
          <div style={{ fontSize:13, color:C.grayText, letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:8 }}>Qualitative Analysis</div>
          <h1 style={{ fontSize:28, fontWeight:800, color:'#0F172A', letterSpacing:'-0.5px' }}>질적 데이터 분석 시스템</h1>
          <p style={{ fontSize:13, color:C.grayText, marginTop:8 }}>Six Thinking Hats × Thematic Analysis (LangGraph)</p>
        </div>

        {/* Upload box */}
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current.click()}
          style={{
            width:'100%', padding:'40px 32px', borderRadius:16,
            background: file ? '#f0f9ff' : dragging ? '#EBF5FF' : '#fff',
            border: `2px dashed ${dragging ? tweaks.accentColor : file ? tweaks.accentColor : C.gray}`,
            boxShadow: '0 0 5px rgba(0,0,0,0.1)',
            display:'flex', flexDirection:'column', alignItems:'center', gap:16,
            cursor:'pointer', transition:'all 0.2s',
          }}
        >
          <input ref={fileRef} type="file" style={{ display:'none' }} onChange={handleFile} />
          {file ? (
            <>
              <div style={{ width:48, height:48, borderRadius:12, background:tweaks.accentColor+'22', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                  <path d="M9 12l2 2 4-4" stroke={tweaks.accentColor} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx={12} cy={12} r={9} stroke={tweaks.accentColor} strokeWidth={2}/>
                </svg>
              </div>
              <div style={{ textAlign:'center' }}>
                <div style={{ fontWeight:700, fontSize:14, color:'#0F172A' }}>{file.name}</div>
                <div style={{ fontSize:12, color:C.grayText, marginTop:4 }}>{(file.size/1024).toFixed(1)} KB · 파일 준비 완료</div>
              </div>
            </>
          ) : (
            <>
              <div style={{ width:48, height:48, borderRadius:12, background:'#F0F4FF', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                  <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M8 12l4-4 4 4M12 3v9" stroke="#555" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div style={{ textAlign:'center' }}>
                <div style={{ fontWeight:600, fontSize:14, color:'#0F172A' }}>데이터 업로드 (.csv, .txt)</div>
                <div style={{ fontSize:12, color:C.grayText, marginTop:4 }}>파일을 드래그하거나 클릭하여 선택</div>
              </div>
            </>
          )}
        </div>

        {/* Model select */}
        <div style={{ width:'100%' }}>
          <div style={{ fontSize:14, fontWeight:600, color:'#0F172A', marginBottom:10 }}>모델 선택</div>
          <div style={{ position:'relative' }}>
            <div
              onClick={() => setModelOpen(o => !o)}
              style={{
                width:'100%', height:44, borderRadius:8, background:'#fff',
                border:`1px solid ${modelOpen ? tweaks.accentColor : '#CBD5E1'}`,
                display:'flex', alignItems:'center', justifyContent:'space-between',
                padding:'0 14px', cursor:'pointer', fontSize:14, color:'#0F172A',
                boxShadow: modelOpen ? `0 0 0 3px ${tweaks.accentColor}22` : 'none',
                transition:'all 0.15s',
              }}
            >
              {modelLabel}
              <svg width={16} height={16} viewBox="0 0 16 16" fill="none" style={{ transform: modelOpen ? 'rotate(180deg)' : 'none', transition:'transform 0.2s' }}>
                <path d="M4 6l4 4 4-4" stroke="#888" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            {modelOpen && (
              <div style={{
                position:'absolute', top:48, left:0, width:'100%', background:'#fff',
                borderRadius:10, boxShadow:'0 8px 24px rgba(0,0,0,0.15)', zIndex:50,
                overflow:'hidden', animation:'fadeIn 0.15s ease',
              }}>
                {MODELS.map(m => (
                  <div
                    key={m}
                    onClick={() => { setModelLabel(m); setModelOpen(false); }}
                    style={{
                      padding:'12px 16px', fontSize:14, cursor:'pointer',
                      background: modelLabel===m ? tweaks.accentColor+'11' : '#fff',
                      color: modelLabel===m ? tweaks.accentColor : '#0F172A',
                      fontWeight: modelLabel===m ? 600 : 400,
                    }}
                  >
                    {m}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* API key inputs (one per provider) */}
        <div style={{ width:'100%' }}>
          <div style={{ fontSize:14, fontWeight:600, color:'#0F172A', marginBottom:10 }}>
            API 키 입력 <span style={{ fontWeight:400, color:C.grayText, fontSize:12 }}>(선택한 모델의 키만 필수, 세션 메모리에만 저장)</span>
          </div>
          {isLocal ? (
            <div style={{ padding:'12px 14px', borderRadius:8, background:'#F0FDF4', border:'1px solid #86EFAC', fontSize:13, color:'#166534' }}>
              로컬 모델 — API 키 불필요. Ollama가 실행 중이어야 합니다 (<code>ollama serve</code>).
            </div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              {MODEL_CATALOG.filter((m, i, a) => a.findIndex(x => x.provider === m.provider) === i && m.provider !== 'ollama').map(m => (
                <div key={m.provider} style={{ display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{
                    width:80, fontSize:12, fontWeight:600,
                    color: m.provider === provider ? tweaks.accentColor : C.grayText,
                  }}>
                    {m.provider === 'openai' ? 'OpenAI' : m.provider === 'anthropic' ? 'Anthropic' : 'Gemini'}
                  </div>
                  <input
                    type="password"
                    value={keys[m.provider]}
                    onChange={e => setKeys(k => ({ ...k, [m.provider]: e.target.value }))}
                    placeholder={m.keyHint}
                    style={{
                      flex:1, height:36, borderRadius:6,
                      border: `1px solid ${m.provider === provider ? tweaks.accentColor : '#CBD5E1'}`,
                      padding:'0 12px', fontFamily:'Inter', fontSize:13, outline:'none',
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div style={{ width:'100%', padding:'10px 14px', borderRadius:8, background:'#FEE', color:'#B00', fontSize:13 }}>
            {error}
          </div>
        )}

        <button
          onClick={submit}
          disabled={!canSubmit}
          style={{
            width:272, height:56, borderRadius:8, border:'none',
            background: canSubmit ? C.dark : C.gray,
            color:'#fff', fontFamily:'Inter', fontWeight:700, fontSize:15,
            cursor: canSubmit ? 'pointer' : 'not-allowed',
            transition:'all 0.2s',
            boxShadow: canSubmit ? '0 4px 16px rgba(0,0,0,0.2)' : 'none',
          }}
        >
          {submitting ? '세션 생성 중…' : '분석 시작'}
        </button>

        {/* Resume existing session */}
        <div style={{ width:'100%', borderTop:'1px solid #eee', paddingTop:20 }}>
          <div style={{ fontSize:13, fontWeight:600, color:'#0F172A', marginBottom:8 }}>
            기존 세션 이어가기 <span style={{ fontWeight:400, color:C.grayText, fontSize:11 }}>(중단된 분석을 저장된 결과부터 재개)</span>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <input
              value={resumeId}
              onChange={e => setResumeId(e.target.value)}
              placeholder="세션 ID (예: 6d5ccec9dbc9)"
              style={{
                flex:1, height:36, borderRadius:6, border:'1px solid #CBD5E1',
                padding:'0 12px', fontFamily:'Inter', fontSize:13, outline:'none',
              }}
            />
            <button
              onClick={resume}
              disabled={submitting || !resumeId.trim() || (!isLocal && !keys[provider]?.trim())}
              style={{
                height:36, padding:'0 18px', borderRadius:6, border:'none',
                background: (resumeId.trim() && keys[provider]?.trim() && !submitting) ? '#0F172A' : C.gray,
                color:'#fff', fontWeight:700, fontSize:13,
                cursor: (resumeId.trim() && keys[provider]?.trim() && !submitting) ? 'pointer' : 'not-allowed',
              }}
            >
              {submitting ? '…' : '이어가기'}
            </button>
          </div>
          <div style={{ fontSize:11, color:C.grayText, marginTop:6 }}>
            저장된 단계는 LLM을 다시 호출하지 않고 건너뜁니다. 모델/키를 더 싼 것으로 바꿔 토론·통합만 진행할 수 있어요.
          </div>
        </div>

        {/* Demo preview */}
        <div style={{ width:'100%', borderTop:'1px solid #eee', paddingTop:20 }}>
          <div style={{ fontSize:13, fontWeight:600, color:'#0F172A', marginBottom:4 }}>결과 화면 미리보기</div>
          <div style={{ fontSize:11, color:C.grayText, marginBottom:10 }}>샘플 데이터로 분석 결과 UI를 바로 확인합니다. API 키 불필요.</div>
          <button
            onClick={onDemo}
            style={{
              width:'100%', height:40, borderRadius:8, border:'1.5px dashed #CBD5E1',
              background:'#F8FAFF', color:'#0F172A', fontFamily:'Inter', fontWeight:600, fontSize:13,
              cursor:'pointer', transition:'all 0.15s',
            }}
          >
            데모 데이터로 결과 화면 보기 →
          </button>
        </div>
      </div>
    </div>
  );
}

window.Screen1 = Screen1;
