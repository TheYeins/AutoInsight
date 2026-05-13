// Shared constants — all exposed on window so subsequent scripts can read them.

const API_BASE = (window.QUAL_API_BASE) || 'http://127.0.0.1:8000';

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "model": "OpenAI GPT-4o",
  "accentColor": "#007AFF",
  "showRawData": true
}/*EDITMODE-END*/;

const C = {
  blue: '#007AFF',
  blueLight: '#BDE1FF',
  green: '#D2E48E',
  red: '#FF8183',
  yellow: '#FFE884',
  gray: '#D9D9D9',
  grayMid: '#8E8E8E',
  grayText: '#7E7E7E',
  dark: '#484848',
  border: '#B8B8B8',
  shadow: '0 0 10px rgba(0,0,0,0.18)',
};

const MODEL_CATALOG = [
  { label: 'OpenAI GPT-4o-mini',  provider: 'openai',    keyHint: 'sk-...' },
  { label: 'OpenAI GPT-4o',       provider: 'openai',    keyHint: 'sk-...' },
  { label: 'OpenAI GPT-4.1',      provider: 'openai',    keyHint: 'sk-...' },
  { label: 'Claude 3.7 Sonnet',   provider: 'anthropic', keyHint: 'sk-ant-...' },
  { label: 'Gemini 2.5 Flash',    provider: 'gemini',    keyHint: 'AIza...' },
  { label: 'Gemini 2.5 Pro',      provider: 'gemini',    keyHint: 'AIza...' },
  { label: 'Ollama Qwen3.6 27B MLX',   provider: 'ollama', keyHint: '' },
  { label: 'Ollama Qwen3.6 27B Q4',    provider: 'ollama', keyHint: '' },
];
const MODELS = MODEL_CATALOG.map(m => m.label);

const HATS = [
  { id: 'red',    label: '빨간 모자', color: '#FF8183', desc: '감정/직관',     emoji: '🎩' },
  { id: 'yellow', label: '노란 모자', color: '#FFE884', desc: '낙관/이점',     emoji: '🎩' },
  { id: 'green',  label: '초록 모자', color: '#D2E48E', desc: '창의/가능성',   emoji: '🎩' },
  { id: 'black',  label: '검은 모자', color: '#363636', desc: '비판/위험',     emoji: '🎩' },
  { id: 'white',  label: '흰 모자',   color: '#EFEFEF', desc: '사실/데이터',   emoji: '🎩' },
];
const ALL_HATS = [
  ...HATS,
  { id: 'blue',   label: '파란 모자', color: '#BDE1FF', desc: '진행/조율',     emoji: '🟦' },
];

const STEPS = [
  { id: 1, label: '1 Neutral Coding',      sub: '전체 데이터를 중립 코딩합니다 (모자 없음).', showHats: false },
  { id: 2, label: '2 Hat Theme Building',  sub: '5개 모자가 코드를 해석해 주제를 구축합니다.', showHats: true },
  { id: 3, label: '3 Discussion',          sub: '준비 → 순차 발표·반응·재반박 → Blue 종합.', showHats: false },
  { id: 4, label: '4 Orchestration',       sub: '결과를 통합합니다.', showHats: false },
];

// Demo data for previewing the results UI without running a real analysis.
const DEMO_RAW = [
  { idx:1, speaker:'참여자 A', text:'AI가 연구 속도를 엄청 높여줬어요. 문헌 검색이 몇 시간에서 몇 분으로 줄었거든요.' },
  { idx:2, speaker:'참여자 B', text:'그런데 AI가 생성한 내용을 그대로 믿기엔 좀 불안해요. 가끔 틀린 정보를 그럴듯하게 말하더라고요.' },
  { idx:3, speaker:'참여자 A', text:'맞아요, 할루시네이션 문제가 있죠. 저는 항상 원본 논문을 직접 확인해요.' },
  { idx:4, speaker:'참여자 C', text:'학생 입장에서는 AI가 작문 도우미로 정말 편리해요. 초안 잡는 게 훨씬 빨라졌어요.' },
  { idx:5, speaker:'참여자 B', text:'하지만 학생들이 AI에 너무 의존하면 스스로 생각하는 능력이 떨어질 수 있지 않을까요?' },
  { idx:6, speaker:'참여자 D', text:'교육적 관점에서 AI를 도구로 어떻게 활용하느냐가 중요한 것 같아요. 맹목적인 수용은 위험해요.' },
  { idx:7, speaker:'참여자 A', text:'AI 덕분에 더 많은 시간을 창의적인 작업에 투자할 수 있게 됐어요. 반복적인 일을 AI에게 맡기면 되니까요.' },
  { idx:8, speaker:'참여자 C', text:'개인화된 학습 경험도 AI의 큰 장점이에요. 제 수준에 맞는 설명을 바로 받을 수 있거든요.' },
  { idx:9, speaker:'참여자 D', text:'반면에 AI 사용에 따른 데이터 프라이버시 문제도 생각해야 해요. 어디까지 공유해야 할지 모르겠어요.' },
  { idx:10, speaker:'참여자 B', text:'결국 AI는 우리를 대체하는 게 아니라 능력을 확장해주는 도구라고 봐요. 그게 핵심인 것 같아요.' },
];

const DEMO_RESULTS = {
  agent_results: [
    { hat:'neutral', step:1, payload:{ codes:[
      { code:'speed gains from AI', raw_id:1, quote:'문헌 검색이 몇 시간에서 몇 분으로 줄었거든요', highlight:'몇 시간에서 몇 분으로', rationale:'concrete time reduction' },
      { code:'trust concerns', raw_id:2, quote:'AI가 생성한 내용을 그대로 믿기엔 좀 불안해요', highlight:'그대로 믿기엔 좀 불안해요', rationale:'credibility anxiety' },
      { code:'hallucination problem', raw_id:2, quote:'가끔 틀린 정보를 그럴듯하게 말하더라고요', highlight:'틀린 정보를 그럴듯하게', rationale:'misinformation risk' },
      { code:'verification practice', raw_id:3, quote:'항상 원본 논문을 직접 확인해요', highlight:'원본 논문을 직접 확인', rationale:'manual fact-checking habit' },
      { code:'dependency risk', raw_id:5, quote:'스스로 생각하는 능력이 떨어질 수 있지 않을까요', highlight:'생각하는 능력이 떨어질', rationale:'critical thinking erosion' },
      { code:'creative time freed', raw_id:7, quote:'더 많은 시간을 창의적인 작업에 투자할 수 있게 됐어요', highlight:'창의적인 작업에 투자', rationale:'creative capacity expansion' },
      { code:'AI as tool not replacement', raw_id:10, quote:'AI는 우리를 대체하는 게 아니라 능력을 확장해주는 도구라고 봐요', highlight:'능력을 확장해주는 도구', rationale:'augmentation framing' },
    ]}},
    { hat:'red',   step:2, payload:{ themes:[
      { label:'기대와 불안의 공존', description:'AI에 대한 흥분과 불신이 동시에 나타남', raw_ids:[1,2,3,5],
        evidence_quotes:[
          { raw_id:2, quote:'AI가 생성한 내용을 그대로 믿기엔 좀 불안해요', highlight:'그대로 믿기엔 좀 불안' },
          { raw_id:1, quote:'AI가 연구 속도를 엄청 높여줬어요', highlight:'연구 속도를 엄청 높여' },
        ], supporting_codes:['불안감','기대감','이중적 감정'] },
      { label:'편리함에 대한 감사', description:'학습과 연구에서 느끼는 실질적 편리함', raw_ids:[4,7,8],
        evidence_quotes:[
          { raw_id:4, quote:'작문 도우미로 정말 편리해요', highlight:'정말 편리해요' },
          { raw_id:8, quote:'개인화된 학습 경험도 AI의 큰 장점이에요', highlight:'개인화된 학습 경험' },
        ], supporting_codes:['편리함','만족감'] },
    ]}},
    { hat:'yellow',step:2, payload:{ themes:[
      { label:'생산성 및 효율성 향상', description:'AI가 연구·학습의 속도를 혁신적으로 높임', raw_ids:[1,4,7,8],
        evidence_quotes:[
          { raw_id:1, quote:'문헌 검색이 몇 시간에서 몇 분으로 줄었거든요', highlight:'몇 시간에서 몇 분으로' },
          { raw_id:7, quote:'더 많은 시간을 창의적인 작업에 투자할 수 있게 됐어요', highlight:'창의적인 작업에 투자' },
        ], supporting_codes:['효율성','시간 절약','생산성'] },
      { label:'능력 확장 도구로서의 AI', description:'AI는 인간을 대체하지 않고 역량을 넓혀줌', raw_ids:[7,10],
        evidence_quotes:[
          { raw_id:10, quote:'AI는 우리를 대체하는 게 아니라 능력을 확장해주는 도구라고 봐요', highlight:'능력을 확장해주는 도구' },
        ], supporting_codes:['확장','협력','보조 도구'] },
    ]}},
    { hat:'black', step:2, payload:{ themes:[
      { label:'AI 신뢰성 문제', description:'할루시네이션 등 AI 출력의 정확성에 대한 우려', raw_ids:[2,3],
        evidence_quotes:[
          { raw_id:2, quote:'가끔 틀린 정보를 그럴듯하게 말하더라고요', highlight:'틀린 정보를 그럴듯하게' },
          { raw_id:3, quote:'할루시네이션 문제가 있죠', highlight:'할루시네이션 문제' },
        ], supporting_codes:['할루시네이션','오정보','검증 필요'] },
      { label:'과도한 의존성 위험', description:'AI 의존이 자기주도적 사고를 위축시킬 수 있음', raw_ids:[5,6],
        evidence_quotes:[
          { raw_id:5, quote:'스스로 생각하는 능력이 떨어질 수 있지 않을까요', highlight:'생각하는 능력이 떨어질' },
        ], supporting_codes:['의존성','비판적 사고 저하','자율성'] },
    ]}},
    { hat:'green', step:2, payload:{ themes:[
      { label:'인간-AI 협력 모델', description:'AI를 파트너로 활용한 새로운 학습·연구 방식', raw_ids:[7,10],
        evidence_quotes:[
          { raw_id:10, quote:'능력을 확장해주는 도구라고 봐요', highlight:'능력을 확장해주는 도구' },
        ], supporting_codes:['협력','파트너십','새 패러다임'] },
      { label:'비판적 AI 리터러시', description:'AI를 무조건 수용하지 않고 비판적으로 활용하는 역량', raw_ids:[3,6],
        evidence_quotes:[
          { raw_id:6, quote:'맹목적인 수용은 위험해요', highlight:'맹목적인 수용' },
          { raw_id:3, quote:'항상 원본 논문을 직접 확인해요', highlight:'원본 논문을 직접 확인' },
        ], supporting_codes:['리터러시','비판적 사고','검증'] },
    ]}},
    { hat:'white', step:2, payload:{ themes:[
      { label:'측정 가능한 생산성 지표', description:'시간 절감 등 구체적이고 수치화 가능한 효과', raw_ids:[1,4],
        evidence_quotes:[
          { raw_id:1, quote:'문헌 검색이 몇 시간에서 몇 분으로 줄었거든요', highlight:'몇 시간에서 몇 분으로' },
        ], supporting_codes:['시간 절약','구체적 효과','정량화'] },
      { label:'검증 프로세스의 필요성', description:'AI 출력 검증을 위한 절차가 사실상 필수화됨', raw_ids:[2,3,9],
        evidence_quotes:[
          { raw_id:3, quote:'항상 원본 논문을 직접 확인해요', highlight:'원본 논문을 직접 확인' },
        ], supporting_codes:['검증','사실 확인','원본 대조'] },
    ]}},
  ],
  discussion: [
    { round:1, hat:'blue',   text:'세 가지 핵심 긴장이 보입니다: ① 효율성 vs 신뢰성, ② 편의성 vs 비판적 사고, ③ 개인 혜택 vs 공적 위험. 각 관점에서 가장 중요한 발견을 공유해 주세요.' },
    { round:1, hat:'red',    text:'참여자들의 감정 패턴이 흥미롭습니다. 처음엔 흥분하다 사용하면서 불안해지는 "기대→불안" 곡선이 보여요. 이 감정 흐름이 AI 도입 과정과 맞닿아 있습니다.' },
    { round:1, hat:'yellow', text:'생산성 향상은 부인할 수 없는 사실입니다. 반복 작업을 AI에 위임하고 창의적 작업에 집중하는 것이 핵심 가치입니다.' },
    { round:1, hat:'black',  text:'할루시네이션과 의존성은 단순 불편함이 아닙니다. 학문적 신뢰성을 위협하는 구조적 위험입니다. 검증 시스템 없이 AI를 쓰는 건 위험합니다.' },
    { round:1, hat:'green',  text:'인간-AI 협력 모델을 상상해봅시다. AI가 반복을 담당하고 인간은 판단과 창의성을 담당하는 분업 구조가 가장 이상적입니다.' },
    { round:1, hat:'white',  text:'확인된 사실: 모든 참여자가 AI를 실제로 사용 중이며, 모두 검증의 필요성을 언급했습니다. 사용은 보편화됐지만 검증 프로세스는 개인 역량에 의존합니다.' },
    { round:1, hat:'blue',   text:'핵심 과제는 "AI의 생산성 혜택을 취하면서 신뢰성과 비판적 사고를 보존하는 방법"입니다. 이 긴장을 해결하는 것이 교육 설계의 출발점입니다.' },
  ],
  final: {
    conclusion:'AI는 학습·연구의 생산성을 혁신적으로 높이지만, 신뢰성 검증과 비판적 사고 보존이 동시에 요구됩니다. 참여자들은 AI를 대체재가 아닌 능력 확장 도구로 인식하며, 이를 교육적으로 어떻게 구조화할지가 핵심 과제입니다.',
    themes:[
      { label:'AI 기반 생산성 혁신', definition:'연구·학습 속도의 혁신적 향상과 창의적 시간 확보', raw_ids:[1,4,7,8], hats_contributed:['yellow','white'],
        supporting_quotes:[
          { raw_id:1, quote:'문헌 검색이 몇 시간에서 몇 분으로 줄었거든요', highlight:'몇 시간에서 몇 분으로' },
          { raw_id:7, quote:'더 많은 시간을 창의적인 작업에 투자할 수 있게 됐어요', highlight:'창의적인 작업에 투자' },
        ], tensions:null },
      { label:'신뢰성 위기와 검증의 의무화', definition:'AI 출력의 불확실성으로 인해 검증이 새로운 필수 역량으로 부상', raw_ids:[2,3,6,9], hats_contributed:['black','white','green'],
        supporting_quotes:[
          { raw_id:2, quote:'가끔 틀린 정보를 그럴듯하게 말하더라고요', highlight:'틀린 정보를 그럴듯하게' },
          { raw_id:3, quote:'항상 원본 논문을 직접 확인해요', highlight:'원본 논문을 직접 확인' },
        ], tensions:'효율성 추구와 검증 비용의 트레이드오프' },
      { label:'비판적 AI 리터러시의 부상', definition:'AI를 맹목적으로 수용하지 않고 비판적으로 활용하는 역량이 핵심 교육 목표로 부상', raw_ids:[5,6,10], hats_contributed:['black','green','red'],
        supporting_quotes:[
          { raw_id:6, quote:'맹목적인 수용은 위험해요', highlight:'맹목적인 수용' },
          { raw_id:10, quote:'AI는 우리를 대체하는 게 아니라 능력을 확장해주는 도구라고 봐요', highlight:'능력을 확장해주는 도구' },
        ], tensions:'편의성 vs 비판적 사고 보존' },
    ],
  },
  qa:[],
};

Object.assign(window, {
  API_BASE, TWEAK_DEFAULTS, C,
  MODEL_CATALOG, MODELS,
  HATS, ALL_HATS, STEPS,
  DEMO_RAW, DEMO_RESULTS,
});
