# DeskDraw

모든 창 위에 바로 글씨를 쓰고 그리는 Windows 오버레이 판서 도구. (Tauri v2 + React)

## 주요 기능

- **화면 위 오버레이 판서**: 전역 단축키(`Alt+D`)로 판서 모드와 클릭 투과 모드를 즉시 전환합니다.
- **독립 화이트보드**: 투명 오버레이와 분리된 화이트보드를 여러 개 생성·전환·이름 변경·삭제할 수 있습니다.
  - 배경 테마: **라이트 / 다크**
  - 패턴: **무지 / 도트 / 모눈**
  - 투과 모드로 전환하면 바탕화면을 가리지 않도록 화이트보드는 자동으로 숨겨집니다.
- **텍스트 중심 입력**: 한글 IME 조합이 끊기지 않는 비제어 입력 상자, 고딕/손글씨 폰트, 크기 3단계(S/M/L), 배경 스타일(없음/밝은 카드/어두운 카드).
- **드로잉 도구**:
  - `perfect-freehand` 펜·형광펜 (굵기 3단계)
  - `rough.js` 스케치 화살표·직선·사각형·타원 (`Shift` 드래그로 각도·비율 고정)
  - 선택/이동, 마퀴 다중 선택, 지우개, Undo/Redo
  - **레이저 포인터**: 1.5초 후 사라지는 강조 궤적, **굵기(3단계) 및 색상 선택** 지원
- **색상 패널 & 스포이드**: 15계열 × 5색조, 키보드 색 선택, Hex 코드 입력, 화면 스포이드, 빠른 선택 칸 드래그 고정.
- **내보내기 & 자동 저장**:
  - 투명 PNG 클립보드 복사 (`Ctrl+Shift+S`)
  - 오버레이: 화면과 함께 PNG 저장 + 클립보드 복사
  - 화이트보드: 배경·패턴을 합성한 PNG 저장 + 클립보드 복사
  - 판서 내용 및 화이트보드 목록 자동 저장 (`boards.json` v2, 기존 v1 호환)
- **설정창**: 도크의 톱니바퀴 버튼 또는 트레이 메뉴 `설정…`에서 아래 항목을 변경할 수 있습니다.
  - 판서 전역 단축키 변경
  - 사진 저장 폴더 변경 / 열기 / 기본 폴더 복원 (기본값: `사진\DeskDraw`)

## 단축키

| 키 | 동작 |
| --- | --- |
| `Alt+D` | 판서 시작 / 종료 (설정에서 변경 가능) |
| `Esc` | 패널 닫기 → 글 확정 → 선택 해제 → 선택 도구 → 투과 모드 |
| `V` `T` `P` `H` `S` `E` `K` | 선택, 텍스트, 펜, 형광펜, 도형, 지우개, 레이저 |
| `A` `L` `R` `O` | 화살표, 직선, 사각형, 타원 (`Shift` 드래그로 각도·비율 고정) |
| `W` | 오버레이 ↔ 최근 화이트보드 전환 |
| `C` | 색상 패널 열기 (열린 동안 글자 키는 색, `Shift+1`~`5`는 색조) |
| `Ctrl+Enter` | 글 확정 (`Enter`는 줄바꿈) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 되돌리기 / 다시 실행 |
| `Ctrl+Shift+C` | 현재 보드 전체 지우기 |
| `Ctrl+Shift+S` | 판서를 투명 PNG로 복사 |

## 데이터 저장 위치

| 항목 | 경로 |
| --- | --- |
| 판서 및 화이트보드 | `%APPDATA%\app.deskdraw.overlay\boards.json` |
| 앱 설정 (단축키, 저장 폴더 등) | `%APPDATA%\app.deskdraw.overlay\settings.json` |
| PNG 저장 기본 폴더 | `사진\DeskDraw` (설정에서 변경 가능) |

## 빌드

Node.js가 필요합니다. Rust가 없다면 `setup-toolchain.ps1`이 `.toolchain` 폴더에만 설치합니다.

```powershell
npm install
powershell -ExecutionPolicy Bypass -File setup-toolchain.ps1   # 처음 한 번
powershell -ExecutionPolicy Bypass -File build.ps1             # 결과: release\
```

빌드 산출물:
- 설치 파일: `release\DeskDraw_0.1.0_x64-setup.exe`
- 포터블 실행 파일: `release\DeskDraw-portable\DeskDraw.exe` (+ `WebView2Loader.dll`)
