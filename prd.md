좋습니다. **Tauri v2 (Rust) + React/TypeScript + Canvas/SVG** 조합으로, **Excalidraw 특유의 손그림/화이트보드 감성**을 살리면서 **극단적으로 미니멀한 UI/UX**와 **한글 글씨(타이핑·필기) 가독성**에 집중한 바탕화면 판서 프로그램의 **PRD(Product Requirements Document)** 초안입니다.

---

# PRD: DeskDraw (가칭) — Excalidraw 감성의 미니멀 바탕화면 판서 앱

## 1. 제품 개요 (Overview)

* **한 줄 정의:** Windows 바탕화면 및 실행 중인 모든 창 위에서 **즉시 글씨를 쓰고, Excalidraw 감성의 도형·화살표를 그리는** 초경량 투명 오버레이 판서 도구.
* **핵심 가치:**
1. **Zero Friction:** 전역 단축키 한 번으로 0.1초 만에 판서/텍스트 모드 진입, 다시 누르면 즉시 클릭 투과(작업 복귀).
2. **Text-First:** 복잡한 그리기 툴 대신 **한글 IME가 깨지지 않는 깔끔한 텍스트 입력**과 **읽기 편한 손글씨/형광펜 보정**에 집중.
3. **Minimal UI:** 평소에는 화면을 가리지 않고, 판서 모드에서도 **얇은 플로팅 도크(Dock) 하나**만 노출.


* **타깃 사용자:** 개발자, 강사, 유튜버, 온라인/오프라인 발표자 (화면 위에서 코드·아키텍처·문서에 즉시 주석과 설명을 다는 사용자).

---

## 2. 기술 스택 (Tech Stack)

| 계층 | 선택 기술 | 선정 이유 |
| --- | --- | --- |
| **Desktop Shell** | Tauri v2 (Rust) | Electron 대비 훨씬 가벼운 메모리·설치 용량, 빠른 콜드 스타트 |
| **OS Integration** | `windows-rs` (Win32 API) | 투명 최상단 오버레이, 클릭 투과(`WS_EX_TRANSPARENT`), 전역 단축키, Per-Monitor DPI |
| **Frontend UI** | React + TypeScript + Tailwind CSS | Excalidraw 스타일의 미니멀 플로팅 툴바, 빠른 상태 관리 |
| **Rendering Engine** | HTML5 Canvas / SVG (`perfect-freehand` + `rough.js` 계열) | 손그림 감성의 펜 획(`perfect-freehand`)과 스케치풍 사각형·화살표(`rough.js`) 구현 |
| **State & History** | Zustand + Command Pattern (Undo/Redo) | 가벼운 객체 상태 관리, JSON 직렬화/역직렬화 용이 |
| **Font / Typography** | Pretendard (기본 고딕) + 손글씨 폰트 1종(예: Nanum Pen Script 등) | 바탕화면 위에서도 뭉개지지 않는 한글 가독성 확보 |

---

## 3. 핵심 UX 원칙 및 모드 설계

### 3.1. 2가지 동작 모드 (상태 머신)

| 모드 | 상태 | 마우스/키보드 이벤트 | 시각적 표시 |
| --- | --- | --- | --- |
| **Pass-Through (보기/투과)** | 기본 상태 | 아래 창/바탕화면으로 **100% 통과** (`WS_EX_TRANSPARENT` ON) | 플로팅 도크 숨김 또는 반투명 미니 아이콘 1개, 기존 판서는 선택적으로 유지/숨김 |
| **Annotate (판서/편집)** | 활성 상태 | 오버레이가 입력 캡처 (`WS_EX_TRANSPARENT` OFF) | 화면 테두리에 얇은 1~2px 컬러 보더(예: 슬레이트 블루) + 중앙 하단 미니멀 도크 노출 |

### 3.2. UI/UX 미니멀리즘 원칙

* **단일 플로팅 도크 (중앙 하단, 드래그 이동 가능):** `[선택/이동] [텍스트] [펜] [형광펜] [화살표/박스] [지우개] | [색상 4개] [전체 지우기] [투과 모드 복귀]`
* **속성 패널 숨김:** 도구를 선택했을 때만 해당 도구의 최소 옵션(굵기 3단계, 글씨 크기 3단계, 배경 배지 On/Off)을 도크 바로 위에 팝오버로 노출.
* **Smart Contrast (글씨 가독성 핵심):** 바탕화면/코드/영상 위에서도 글씨가 잘 보이도록 텍스트 객체에 **반투명 알약/카드 배경(Pill Background) 또는 얇은 외곽선(Halo)** 토글을 기본 제공.

---

## 4. 기능 요구사항 (Functional Requirements)

### P0: MVP 필수 기능

1. **전역 단축키 토글**
* `Alt + D` (또는 사용자 지정): `Pass-Through` ↔ `Annotate` 즉시 전환.
* `Esc`: 텍스트 편집 종료 → 도크 도구 초기화 → 한 번 더 누르면 `Pass-Through` 복귀.


2. **글씨(Text) 중심 기능 (최우선)**
* 캔버스 클릭 시 즉시 텍스트 입력 상자 생성 (한글 IME 조합 중 포커스/커서 튐 방지).
* 크기 3단계 프리셋 (`S / M / L`, 예: 20px / 32px / 48px) 및 폰트 전환(깔끔한 고딕 vs 손글씨).
* **가독성 배경 토글:** 투명 / 반투명 화이트 카드 / 반투명 다크 카드.
* `Enter` 줄바꿈, `Ctrl + Enter` (또는 바깥 클릭) 확정, 더블클릭으로 재편집.


3. **Excalidraw 감성 드로잉**
* **펜 (`perfect-freehand`):** 필압/속도에 따른 자연스러운 굵기 변화와 부드러운 곡선 보정.
* **형광펜:** 반투명 곱하기(Multiply) 또는 알파 블렌딩 효과로 아래 글씨를 가리지 않음.
* **스케치 도형 (`rough.js`):** 사각형, 타원, 직선/화살표 (Shift 드래그 시 수평·수직·정사각형 스냅).


4. **편집 및 관리**
* 객체 선택/이동/삭제 (Delete 키).
* 획/객체 단위 지우개 및 `Ctrl + Z` / `Ctrl + Shift + Z` (Undo/Redo).
* `Ctrl + Shift + C` (또는 버튼): 전체 화면 판서 일괄 지우기 (Undo 가능하게 처리).


5. **멀티 모니터 & DPI 대응**
* 활성 모니터(커서가 있는 모니터) 기준 오버레이 표시 및 Per-Monitor DPI 배율 보정.



### P1: 완성도 향상 기능 (v1.1)

* **스냅샷 내보내기:** 현재 판서 + 배경 화면 캡처 저장 또는 **투명 배경 PNG** 복사(`Ctrl + Shift + S`).
* **임시 보드 저장:** 최근 작업 내역을 로컬 JSON으로 자동 저장해 앱 재시작 시 복구.
* **레이저 포인터:** 1.5초 후 서서히 사라지는 강조 궤적 도구.
* **시스템 트레이 상주:** 작업표시줄 트레이 아이콘에서 단축키 설정, 시작 시 자동 실행, 종료.

---

## 5. 비기능 요구사항 (Non-Functional Requirements)

* **성능:**
* 펜 입력부터 화면 렌더링까지 체감 지연 최소화 (60fps 이상, 드로잉 중 불필요한 React 리렌더링 차단 — Ref/Canvas 직접 업데이트).
* 유휴 상태(Pass-Through) CPU 점유율 0~1% 수준, 메모리 목표 ~80MB 이하.


* **안정성:**
* 오버레이가 포커스를 잃었을 때(Alt+Tab) 입력 잠김 현상이 발생하지 않도록 자동 `Pass-Through` 안전장치 고려.


* **보안/프라이버시:**
* 100% 오프라인 로컬 동작 (외부 네트워크 전송 없음).



---

## 6. 데이터 모델 (Core Schema)

```ts
type ElementType = 'pen' | 'highlighter' | 'text' | 'rect' | 'ellipse' | 'arrow';

interface BaseElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  color: string;
  opacity: number;
  strokeWidth: number;
  seed: number; // rough.js 스케치 모양 고정용 시드
  createdAt: number;
}

interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontSize: number;      // 20 | 32 | 48
  fontFamily: 'sans' | 'hand';
  backgroundStyle: 'none' | 'light-card' | 'dark-card';
  width: number;
  height: number;
}

interface StrokeElement extends BaseElement {
  type: 'pen' | 'highlighter';
  points: [number, number, number?][]; // [x, y, pressure]
}

```

---

## 7. 개발 마일스톤 (Roadmap)

* **Phase 1 (Core Window & Click-through):** Tauri v2 프로젝트 생성 + Rust `windows-rs`로 투명·최상단·클릭 투과 토글 창 및 전역 단축키(`Alt+D`) 연동.
* **Phase 2 (Text-First Engine):** 오버레이 위 한글 IME 텍스트 상자, 배경 카드 토글, 폰트/크기 프리셋, Undo/Redo 구현.
* **Phase 3 (Excalidraw Canvas):** `perfect-freehand` 펜/형광펜 + `rough.js` 화살표·박스 + 플로팅 도크 UI 완성.
* **Phase 4 (Polish & Packaging):** 멀티 모니터/DPI 테스트, 트레이 아이콘, 투명 PNG 내보내기, NSIS/MSI 인스톨러 빌드.

---
