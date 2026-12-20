# Great Scott 지도

Great Scott 블로그의 공개 RSS에서 최근 글을 자동으로 확인하는 개인 지도입니다. 블로그와 공식 제휴 관계가 아닙니다. API 키와 장소 직접 등록 기능은 없습니다.

- 장르별 검색과 필터, 일반 도로지도, 원문 링크
- RSS에 명시된 GeoRSS 좌표나 구조화된 장소 정보와 별도 주소 출처로 확인한 상호명 기반 위치 후보를 구분하여 표시
- 위치 정보가 없는 글은 게시글 목록으로 표시
- 시스템, 라이트, 다크 테마
- 지도에 표시된 기존 장소의 즐겨찾기와 방문 기록을 개인별로 저장합니다. 구글 로그인으로 공통 서버 pauly-api에 동기화합니다. 장소 직접 등록 기능은 추가하지 않았습니다.
- 게시글별 상세 페이지: `/posts/{게시글번호}/`. 공개 RSS의 일부 발췌, 명시된 별점과 금액, 스포일러 안내, 작성일, 장르, 관련 장소를 표시합니다. 목록과 상세페이지에서 원본 페이지 가기를 제공합니다.
- 지도 오른쪽 장소 목록에도 글에 명시된 작성자 별점을 별 다섯 개와 숫자로 표시합니다. 별점이 없는 글은 표시하지 않습니다.
- 하루 한 번 자동 갱신, 한국 시간 오전 9시 (예약 실행 지연 가능)

## 이용

배포 주소: https://pauly-archive.github.io/great-scott-map/

지도 배경은 기본적으로 OpenStreetMap 도로지도 색을 저채도로 표시합니다. 카카오맵 공식 SDK를 이용하려면 카카오 개발자 콘솔에서 지도 사용 설정을 활성화하고 JavaScript 키의 도메인에 `https://pauly-archive.github.io`를 등록합니다. GitHub Settings > Secrets and variables > Actions > Variables에 `KAKAO_MAP_JS_KEY`라는 브라우저용 JavaScript 키를 등록한 뒤 배포하면 홈페이지 내부 카카오맵으로 전환됩니다. JavaScript 키는 공개 웹 브라우저에 노출되는 플랫폼 키이므로 REST API 키나 비밀 키는 등록하지 않습니다. 키가 없거나 인증이 실패하면 일반지도로 자동 전환합니다. 별도의 외부 지도 링크는 제공하지 않습니다.

## 로컬 검증

```bash
python3 -m unittest discover -s tests
python3 scripts/validate_places.py
node --input-type=module --check < dist/app.js
node --test tests/account.test.mjs
python3 -m http.server 8000 --directory dist
```

테스트에는 합성 데이터만 사용하며 배포 데이터에 추가하지 않습니다.

공통 서버에는 원본 RSS와 공개 장소의 전체 자료를 적재하지 않습니다. 개인 기록은 장소를 참조하는 식별자와 즐겨찾기, 방문 여부, 방문 날짜만 저장합니다. 로그인 전 기록은 브라우저에 남으며 사용자가 복사를 선택한 경우에만 계정에 복사합니다. 다른 탭에서 계정을 바꾸거나 동시에 기록을 고칠 때 기존 데이터를 자동으로 덮어쓰지 않습니다.
