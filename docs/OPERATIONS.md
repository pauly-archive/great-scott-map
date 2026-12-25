지도 배경은 기본적으로 OpenStreetMap 도로지도 색을 저채도로 표시합니다. 카카오맵 공식 SDK를 이용하려면 카카오 개발자 콘솔에서 지도 사용 설정을 활성화하고 JavaScript 키의 도메인에 `https://pauly-archive.github.io`를 등록합니다. GitHub Settings > Secrets and variables > Actions > Variables에 `KAKAO_MAP_JS_KEY`라는 브라우저용 JavaScript 키를 등록한 뒤 배포하면 홈페이지 내부 카카오맵으로 전환됩니다. JavaScript 키는 공개 웹 브라우저에 노출되는 플랫폼 키이므로 REST API 키나 비밀 키는 등록하지 않습니다. 키가 없거나 인증이 실패하면 일반지도로 자동 전환합니다. 별도의 외부 지도 링크는 제공하지 않습니다.

## 로컬 검증

```bash
python3 -m unittest discover -s tests
python3 scripts/validate_places.py
node --input-type=module --check < dist/app.js
for f in dist/*.mjs; do node --check "$f"; done
node --test tests/*.test.mjs
python3 -m http.server 8000 --directory dist
```

테스트에는 합성 데이터만 사용하며 배포 데이터에 추가하지 않습니다.

공통 서버에는 원본 RSS와 공개 장소의 전체 자료를 적재하지 않습니다. 개인 기록은 장소를 참조하는 식별자와 즐겨찾기, 방문 여부, 방문 날짜만 저장합니다. 로그인 전 기록은 브라우저에 남으며 사용자가 복사를 선택한 경우에만 계정에 복사합니다. 다른 탭에서 계정을 바꾸거나 동시에 기록을 고칠 때 기존 데이터를 자동으로 덮어쓰지 않습니다.

## 경로 목록 파일

배포할 때 `scripts/post_pages.py` 가 글 페이지와 함께 `dist/routes.json` 을 만듭니다. 모양은 `{ "app": "great-scott-map", "routes": ["", "posts/<글 번호>/", ...] }` 이고 첫 화면과 만든 글 페이지를 모두 넣습니다. 생성 시각처럼 바뀌는 값은 넣지 않습니다. pauly-api 의 주간 링크 점검이 https://pauly-archive.github.io/great-scott-map/routes.json 을 읽어 각 주소가 200 인지 봅니다. 저장소의 `dist/places.json` 은 빈 틀이라 로컬에서 그냥 만들면 `[""]` 만 들어갑니다.

## 검색과 수집 안정성

장소 이름뿐 아니라 관련 게시글 제목과 주소로 검색합니다. 장소는 최신순, 작성자 별점순, 이름순, 방문 최근순, 방문 오래된순으로 정렬하며 게시글은 지도 관련 장소가 있는 글과 위치 미확인 글로 나누어 조회합니다. 지도 결과 보기 버튼은 현재 필터에 맞춰 지도 범위를 조정합니다.

공개 주소를 확인한 대표 좌표는 매장 내부 좌표로 단정하지 않습니다. 국립국악원 공연과 용산 아이파크몰 등 명시된 장소의 주소 출처를 추가합니다. 빈 RSS 응답으로 기존 공개 글을 지우지 않습니다. 공개 지도 조회가 일시 실패하면 현재 RSS에 남은 동일 이름과 분류의 기존 매칭만 유지합니다.
