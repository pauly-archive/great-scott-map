# 아키텍처

빌드 도구 없이 손으로 쓴 정적 파일과 Python 수집 스크립트로 이루어집니다. 매일 GitHub Actions 가 공개 RSS 를 읽어 자료 파일을 만들고 GitHub Pages 에 배포합니다.

## 전체 구성

```mermaid
flowchart LR
  W[매일 배포 워크플로] -->|공개 RSS| R[블로그 RSS]
  W -->|장소 이름 정확 조회| O[OpenStreetMap Overpass]
  W -->|자료 파일과 글 페이지| P[GitHub Pages great-scott-map]
  U[브라우저] --> P
  U -->|지도 타일| T[OpenStreetMap 타일]
  U -->|키가 있을 때만| K[카카오맵 SDK]
  U -->|로그인한 경우만 내 장소 기록| A[pauly-api]
```

## 파일 구성

| 파일 | 맡는 일 |
| --- | --- |
| `dist/index.html` | 화면 틀 |
| `dist/app.js` | 지도 타일 그리기와 점과 목록과 검색과 거르기와 정렬과 내 메모 편집 |
| `dist/place-tools.mjs` | 한글 조합 중 검색어 정리와 메모 검색과 방문 날짜 정렬 같은 목록용 순수 함수 |
| `dist/account.mjs` | Google 로그인과 pauly-api 동기화와 충돌 처리와 기록 삭제와 백업 파일 읽고 쓰기 |
| `dist/pauly-common.mjs` | pauly-archive 앱 공통 백업 형식과 저장 공간 계산과 최근 문제 기록 |
| `dist/storage-ui.mjs` | 저장 상태 펼침 영역. 브라우저 저장 공간과 동기화와 최근 문제와 기록 파일 |
| `dist/record-scope.mjs` | 계정별 저장 공간과 내 장소 기록 형식 검사와 앱 전체 최근 문제 기록 |
| `dist/account-ui.mjs` | 내 장소 계정 펼침 영역 |
| `dist/theme.js` | 테마 |
| `dist/style.css` | 스타일과 색 변수 |
| `dist/places.json` | 장소와 글 자료. 배포 때 만들어집니다 |
| `dist/matched-places.json` | 공개 지도와 맞춘 장소 결과 |
| `dist/map-config.json` | 선택한 지도 공급자 설정 |
| `scripts/rss_sync.py` | 공개 RSS 읽기와 장소 정리 |
| `scripts/place_lookup.py` | 글에 적힌 공개 장소 이름을 OpenStreetMap 에서 정확 이름으로 조회 |
| `scripts/validate_places.py` | 자료 형식 검사 |
| `scripts/post_pages.py` | 글마다 짧은 정적 미리보기 페이지와 주간 링크 점검용 `routes.json` 만들기 |
| `scripts/map_config.py` | 카카오맵 키가 있으면 지도 설정에 넣기 |
| `scripts/stamp_assets.py` | 정적 파일 주소에 판 번호를 붙여 캐시 문제 막기. 모듈은 가져오는 쪽보다 먼저 붙여 모든 파일이 같은 주소로 부릅니다 |
| `scripts/collect.py` | 블로그 ID 와 글 종류 추정과 글 식별자 도구 |
| `tests/` | Python 수집 테스트와 계정 동기화 테스트 |

- 저장소의 `dist/places.json` 은 비어 있는 틀입니다. 실제 자료는 배포할 때 마지막 배포본을 이어받아 다시 만듭니다
- 지도는 라이브러리 없이 `app.js` 가 OpenStreetMap 타일을 직접 배치합니다. 카카오맵 키가 설정되면 카카오맵 공식 SDK 로 바꾸고 인증이 실패하면 다시 일반 지도로 돌아갑니다

## 배포 흐름

1. 매일 UTC 0시와 수동 실행과 main push 때 Sync RSS and deploy GitHub Pages 워크플로가 돕니다. push 는 dist 와 scripts 와 tests 와 워크플로 파일이 바뀐 때만 배포합니다
2. 코드 검사와 Python 테스트와 계정 테스트를 먼저 통과해야 합니다
3. 마지막으로 배포된 공개 자료를 내려받아 이어받습니다
4. 공개 RSS 를 읽고 자료를 검사합니다. 매일 실행에서 RSS 동기화가 성공하지 못하면 배포하지 않고 이전 사이트를 그대로 둡니다
5. 지도 공급자 설정과 글 페이지와 `routes.json` 과 판 번호를 만든 뒤 공식 Pages 액션으로 배포합니다
