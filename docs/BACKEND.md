# 서버 연동

공개 지도와 글 자료는 정적 파일이고 서버를 쓰지 않습니다. 공통 서버 pauly-api 는 로그인한 사람의 내 장소 기록을 저장할 때만 씁니다.

## 저장하는 것

| 상태 | 브라우저 저장 키 | 서버 |
| --- | --- | --- |
| 로그인하지 않음 | `great-scott-map:personal` | 보내지 않음 |
| 로그인함 | `great-scott-map:account:<내부 ID>:personal` | `/api/v1/projects/great-scott-map/records/data` |

```json
{ "app": "great-scott-map", "savedAt": "2026-12-23T00:00:00.000Z", "data": { "personal": { "<장소 ID>": { "favorite": true, "visited": true, "visitedAt": "2026-12-01" } } } }
```

- 장소마다 즐겨찾기와 방문 여부와 방문 날짜만 둡니다. 방문 날짜는 YYYY-MM-DD 모양만 받습니다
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

## 테스트

`tests/account.test.mjs` 가 가짜 서버로 계정 격리와 새 탭과 동시 첫 저장과 충돌과 로그아웃을 검사합니다. 배포 자료에는 시험 자료를 넣지 않습니다.
