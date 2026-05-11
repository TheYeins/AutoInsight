# AutoInsight — Six Hats × LangGraph 질적 분석 시스템

Braun & Clarke 주제 분석 절차를 따라 **5개의 thinking-hat 페르소나(red/yellow/green/black/white)** 가
각자 데이터를 해석 → **Blue Hat** 진행 하의 구조화된 토론 → 오케스트레이터 최종 통합까지 수행하는
멀티 페르소나 LLM 파이프라인입니다. LangGraph 위에 구축됐고, FastAPI + SSE로 진행 상황을 실시간 스트리밍합니다.

## 디렉토리 구조

```
AutoInsight/
├── ai/                  # LangGraph 파이프라인 (Python 패키지)
│   ├── graph.py         # StateGraph (4단계 워크플로우)
│   ├── prompts.py       # 모든 LLM 프롬프트
│   ├── llm.py           # OpenAI / Anthropic / Gemini / Ollama 통합 클라이언트
│   └── __init__.py
├── back/                # FastAPI 서버 (Python 패키지)
│   ├── main.py          # API 엔드포인트 + SSE + 파일 파싱
│   ├── storage.py       # SQLite (qual.db) — 세션·결과 영속화
│   ├── run.sh           # 로컬 개발 서버 시작 스크립트
│   └── __init__.py
├── front/               # 프론트엔드 (정적 HTML + Vanilla React via Babel)
│   ├── index.html
│   ├── constants.jsx    # 모델 카탈로그·색상·데모 데이터
│   ├── screen1.jsx      # 업로드 / 모델 선택 / 세션 재개
│   ├── screen2.jsx      # 진행 상황 + 라이브 토론 스트림
│   ├── screen3.jsx      # 결과 대시보드 + Q&A
│   └── tweaks-panel.jsx # 디자인 트윅 패널
├── data/                # 인터뷰 데이터 (gitignore)
├── requirements.txt
└── README.md
```

## 파이프라인 (4단계)

```
Step 1: Neutral Coding   — hat-neutral 오픈 코딩 (청크 단위, 모든 발화 보존)
Step 2: Hat Theme Build  — 5 hats가 공유 코드를 각자 관점으로 해석 → 주제 도출
Step 3: Discussion       — Prep → Sequential Floor → Blue 종합
  ├ Prep      : 각 모자가 다른 모자들의 분석을 보고 주장·반박 포인트 준비 (5콜 병렬)
  ├ Floor turn: 한 모자 발표 → 나머지 4개 반응(병렬) → 발표 모자 재반박 (모자당 6콜, 5회 반복)
  └ Synthesis : Blue가 합의·불일치·새 뉘앙스 정리 (1콜)
Step 4: Orchestration    — 최종 통합 (1콜)
```

토론에서 모자들은 자기 렌즈를 유지한 채로 상대 주장을 자기 관점에서 재해석합니다. 입장 자체는 바꾸지 않고,
**오케스트레이터가 토론 전체를 보고 통합**합니다.

대략적인 LLM 호출 수 (scientists 데이터셋 ~1160 발화, CHUNK_SIZE=50 기준):
- Step 1: ~23 (청크 수)
- Step 2: 5
- Step 3: 36 (5 prep + 5×6 floor + 1 synthesis)
- Step 4: 1
- **합계: ~65콜**

## 설치 & 실행

Python 3.10+ 권장.

```bash
cd /path/to/AutoInsight
bash back/run.sh
```

`run.sh`이 자동으로 `.venv` 생성 → 의존성 설치 → `http://127.0.0.1:8000` 서빙.

수동 실행:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn back.main:app --host 127.0.0.1 --port 8000 --reload
```

## 데이터 형식

| 형식 | 지원 컬럼/구조 | 비고 |
|------|--------------|------|
| **CSV** | `transcript_id`, `text` | 인터뷰 전문. `User:` 발화만 추출, 10단어 미만 제외 |
| **CSV** | `speaker`, `text` | 발화 단위 형식 |
| **JSONL** | `{"transcript_id", "turns": [{"role", "content"}]}` | 줄당 1대화. `user` 턴만 추출, 10단어 미만 제외 |
| **TXT** | — | 줄당 1발화. `P01: 내용` 형식 시 speaker 분리 |

## 지원 모델

| UI 라벨 | provider | model id |
|---------|----------|----------|
| OpenAI GPT-4o-mini | openai | `gpt-4o-mini` |
| OpenAI GPT-4o | openai | `gpt-4o` |
| OpenAI GPT-4.1 | openai | `gpt-4.1` |
| Claude 3.7 Sonnet | anthropic | `claude-3-7-sonnet-latest` |
| Gemini 2.5 Flash | gemini | `gemini-2.5-flash` |
| Gemini 2.5 Pro | gemini | `gemini-2.5-pro` |
| Ollama Qwen3.6 27B MLX | ollama | `qwen3.6:27b-mlx-bf16` |
| Ollama Qwen3.6 27B Q4 | ollama | `qwen3.6:27b-q4_K_M` |

**API 키는 DB에 저장되지 않고 서버 메모리에만 보관됩니다.** 서버 재시작 시 재입력 필요.

**Ollama 사용 시:** API 키 불필요. 로컬에 `ollama serve` 실행 중이어야 하며, 모델이 미리 받아져 있어야 합니다
(`ollama pull qwen3.6:27b-q4_K_M`). Mac Studio에서 bf16 모델은 메모리 대역폭 한계로 매우 느릴 수 있으니
Q4 양자화 버전 권장.

## API

| Method | Path | 설명 |
|--------|------|------|
| POST | `/api/sessions` | 세션 생성 + 파일 파싱 |
| POST | `/api/sessions/{id}/run` | LangGraph 워크플로우 시작 (백그라운드) |
| POST | `/api/sessions/{id}/resume` | 중단된 세션을 DB에 저장된 단계부터 재개 (다른 모델로도 가능) |
| GET  | `/api/sessions/{id}/events` | SSE 스트림 (진행 상황 + 토론 메시지) |
| GET  | `/api/sessions/{id}` | 세션 메타데이터 |
| GET  | `/api/sessions/{id}/raw` | raw 데이터 |
| GET  | `/api/sessions/{id}/results` | 에이전트 결과 + 토론 + 최종 + Q&A |
| POST | `/api/sessions/{id}/qa` | 오케스트레이터에게 자유 질문 |

## 데이터 보존

SQLite DB (`back/qual.db`)에 영속화되는 것:
- 세션 메타데이터 (provider, model_id, file_name, status)
- raw 데이터 (idx, speaker, text)
- 단계별 에이전트 결과 (`agent_results`)
- 토론 발화 (`discussion`) — 단, **prep 단계는 in-memory만 유지**
- 최종 결과 (`final_result`)
- Q&A 히스토리 (`qa`)

저장 안 되는 것: API 키, prep 결과(중간 산출물).

## 토론 메시지 역할 (role)

| role | 의미 |
|------|------|
| `prep` | 토론 전 입장 준비 (UI/orchestrator에 노출 안 됨) |
| `present` | 한 모자가 자기 주장 발표 |
| `react` | 다른 모자들의 반응 (자기 렌즈 유지) |
| `rebuttal` | 발표한 모자의 짧은 재반박/수정 |
| `synthesis` | Blue의 최종 토론 종합 |
