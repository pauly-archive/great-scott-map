# 서버 연동

공개 지도와 글 자료는 정적 파일이고 서버를 쓰지 않습니다. 공통 서버 pauly-api 는 로그인한 사람의 내 장소 기록을 저장할 때만 씁니다.

## 저장하는 것

| 상태 | 브라우저 저장 키 | 서버 |
| --- | --- | --- |
| 로그인하지 않음 | `great-scott-map:personal` | 보내지 않음 |
| 로그인함 | `great-scott-map:account:<내부 ID>:personal` | `/api/v1/projects/great-scott-map/records/data` |

```json
{ "app": "great-scott-map", "savedAt": "2026-12-23T00:00:00.000Z", "data": { "personal": { "<장소 ID>": { "favorite": true, "visited": true, "visitedAt": "2026-12-01", "memo": "창가 자리가 조용합니다" } } } }
```

- 장소마다 즐겨찾기와 방문 여부와 방문 날짜와 내 메모만 둡니다. 방문 날짜는 YYYY-MM-DD 모양만 받습니다
- 내 메모(`memo`)는 사용자가 쓴 200자 안의 한 줄 글이고 없어도 됩니다. 빈칸 여러 개와 줄바꿈은 빈칸 하나로 줄이고 NFC 로 맞춰 저장합니다. 즐겨찾기와 방문 기록이 없어도 메모가 있으면 장소 기록을 남깁니다
- 2026-12-25 메모를 더하기 전의 화면이 열려 있으면 메모가 든 기록을 형식 오류로 보고 덮어쓰지 않은 채 멈춥니다. 새로 고치면 새 화면이 읽습니다
- 공개 RSS 와 글 내용과 주소 원문은 서버에 올리지 않습니다
- 내려받은 기록은 `personal` 말고 다른 항목이 있거나 모양이 틀리면 쓰지 않습니다

## 쓰는 API

| 메서드 | 경로 | 쓰는 때 |
| --- | --- | --- |
| GET | `/api/v1/me` | 로그인 직후 내부 사용자 ID 를 확인할 때 |
| GET | `/api/v1/projects/great-scott-map/records/data` | 서버 기록과 버전을 읽을 때 |
| PUT | `/api/v1/projects/great-scott-map/records/data` | 기록을 처음 만들거나 고칠 때 |
| DELETE | `/api/v1/projects/great-scott-map/records/data` | 이 앱의 서버 기록 삭제 |

- 모든 요청은 `Authorization: Bearer <Google ID 토큰>` 머리글을 씁니다
- 처음 만들 때는 `If-None-Match: *` 를 보내고 고칠 때는 `If-Match` 에 서버 버전을 보냅니다
- 서버 명세는 pauly-api 저장소의 docs/API.md 에 있습니다

## 흐름

- 내 장소 계정 펼침 영역에서 Google 로 로그인하면 `/api/v1/me` 로 내부 ID 를 받아 계정 공간으로 바꿉니다. ID 토큰은 탭 저장소에만 둡니다
- 로그인 전 기록은 사용자가 복사를 고를 때만 계정 공간에 합칩니다
- 기록이 바뀌면 자동으로 맞추고 양쪽이 다르게 바뀌면 덮어쓰지 않고 어느 쪽을 쓸지 고르게 합니다
- 기록 삭제는 이 앱의 서버 기록만 지웁니다. 다른 앱 기록은 그대로입니다
- 서버에 연결하지 못해도 지도와 목록과 브라우저 기록은 그대로 동작합니다

## 기기에만 두는 것

| 키 | 내용 |
| --- | --- |
| `great-scott-map:status-log` | 최근 문제 20개. 앱 전체에 하나이고 계정 공간에 나누지 않습니다 |
| `great-scott-map:conflict-backup`, `great-scott-map:account:<내부 ID>:conflict-backup` | 충돌 사본 |
| `great-scott-map:account:<내부 ID>:cloud` | 동기화 상태 |
| `great-scott-theme` | 테마 |

- 이 키들은 서버에 올리지 않고 백업 파일에도 넣지 않습니다(`LOCAL_ONLY`). 서버와 백업에는 `personal` 만 갑니다
- 저장 상태의 사용량 표는 같은 주소(https://pauly-archive.github.io)의 모든 localStorage 키를 앱 이름 접두사로 나누어 셉니다. 글자 하나를 2바이트(UTF-16)로 셉니다. Playwright Chromium 에서 재 보니 키와 값을 합쳐 5,242,880 글자까지 들어가므로 가득 차면 비율이 약 200% 로 보입니다. 공통 계산 방식이라 모든 앱에서 함께 고칠 때 맞춥니다
- 한도 안내의 출처: MDN Storage quotas and eviction criteria, Web Storage 구역(https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria#web_storage) 의 "Browsers can store up to 5 MiB of local storage, and 5 MiB of session storage per origin." (2026-12-25 확인)
- localStorage 에 쓰다가 가득 차면(QuotaExceededError) 기존 값은 그대로 두고 최근 문제에 저장 공간으로 남깁니다. 로그인 중이면 동기화 상태를 오류로 바꿉니다

## 백업 파일

```json
{ "format": "pauly-archive-backup", "version": 1, "app": "great-scott-map", "kind": "export", "exportedAt": "2026-12-25T00:00:00.000Z", "data": { "personal": { "<장소 ID>": { "favorite": true, "visited": true, "visitedAt": "2026-12-01" } } } }
```

- `kind` 는 내보낸 파일이면 `export`, 충돌이나 가져오기 때 지금 기록을 남긴 사본이면 `conflict-backup` 입니다
- `data` 는 서버에 올리는 기록과 같습니다. 키는 앱 접두사와 계정 접두사를 뺀 이름(`personal`)입니다
- 충돌 사본은 저장 공간마다 하나이고 브라우저 저장 키는 `great-scott-map:conflict-backup` (계정 공간은 `great-scott-map:account:<내부 ID>:conflict-backup`)입니다. 서버에 올리지 않습니다
- 2026-12-25 전에는 `{ app, exportedAt, data }` 모양으로 남겼습니다. 이 모양의 파일과 브라우저에 남은 사본도 읽습니다
- 가져오기는 `personal` 안의 장소 ID 단위로 합칩니다. 같은 장소는 파일이 이기고 나머지는 그대로 둡니다. 합치기 전에 지금 기록을 충돌 사본으로 남깁니다. 지금 기록이 비어 있으면 이전 사본을 지우지 않게 새 사본을 만들지 않습니다
- 로그인 중이면 가져온 기록을 평소 자동 동기화가 서버에 올립니다
- 공통 형식 코드는 `dist/pauly-common.mjs` 에 있고 다른 pauly-archive 앱과 같은 이름과 계산을 씁니다

## 로그인 유지

- Google ID 토큰은 탭 저장소(sessionStorage)에만 둡니다. 토큰이 끝나는 때(발급 뒤 1시간)나 탭을 닫으면 로그인이 풀립니다. 끝나기 30초 전부터는 토큰을 쓰지 않습니다
- 자동으로 다시 로그인하지 않습니다. One Tap 자동 선택(`auto_select`)과 `prompt()` 호출과 쿠키로 세션을 잇는 코드가 없습니다. 2026-12-25 에 코드와 저장소 기록에서 확인했고, 쓰이지 않던 자동 연결 분기와 로그아웃 때의 `disableAutoSelect()` 호출을 지웠습니다
- 화면 복귀나 포커스 때는 탭에 남은 토큰이 있을 때만 동기화하고 Google 로그인은 부르지 않습니다
- 로그인이 풀려도 계정 선택(`great-scott-map:active-owner`)은 브라우저에 남아 계정 공간 기록을 보여 줍니다. 서버와 맞추려면 내 장소 계정에서 Google 버튼을 눌러 다시 연결합니다
- Google 버튼을 누르면 Google 쪽 로그인 상태에 따라 계정 고르기 창이 뜹니다. 이 창은 사용자가 버튼을 누를 때만 열립니다
- 이 앱은 쿠키를 만들지 않습니다

## 테스트

`tests/account.test.mjs` 가 가짜 서버로 계정 격리와 새 탭과 동시 첫 저장과 충돌과 로그아웃을 검사합니다. 토큰이 없거나 끝난 때 포커스와 화면 복귀로 Google 로그인이나 서버 요청이 생기지 않는지, 소스에 자동 로그인 코드와 쿠키 쓰기가 없는지도 검사합니다. 백업 파일 왕복과 다른 앱 거절과 예전 형식 읽기와 원형 키 거르기와 가져오기 전 사본 남기기도 검사합니다. `tests/common.test.mjs` 는 공통 모듈 기준 테스트입니다. 배포 자료에는 시험 자료를 넣지 않습니다.
