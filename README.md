# Great Scott 지도

Great Scott 블로그의 실제 장소를 분류해 지도에서 검색하는 개인 프로젝트입니다. 블로그 운영자와 제휴 관계는 없습니다.

- 지도: OpenStreetMap, 직접 등록 또는 검증한 JSON
- 장르: 맛집, 카페, 영화, 여행, 문화, 기타
- 검색, 지역 및 장르 필터, 지도 이동과 확대, 테마 설정
- 영화는 영화관이나 촬영지처럼 실제 장소를 확인할 수 있을 때만 지도에 등록합니다.
- 원문을 복제하지 않고 글 링크로 연결합니다.

## GitHub Pages 배포

1. Settings > Pages > Source에서 **GitHub Actions**를 선택합니다.
2. Actions > Deploy GitHub Pages > Run workflow를 실행합니다.
3. 배포 예상 주소: https://pauly-archive.github.io/great-scott-map/

main의 `dist/`를 수정하면 자동으로 검증하고 배포합니다.

## 일일 자동 수집

네이버 클라우드 NAVER API HUB의 블로그 검색 API를 사용합니다. HTML 크롤링, 자동화 차단 우회, 비공개 글 수집은 하지 않습니다. 검색 결과가 블로그 전체 목록을 보장하지 않으며 API 인증과 이용조건 확인이 필요합니다.

1. [NAVER API HUB 안내](https://guide.ncloud-docs.com/docs/apihub-overview)에서 API를 등록합니다.
2. Settings > Secrets and variables > Actions > Secrets에서 `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET`을 등록합니다. 키를 커밋하지 않습니다.
3. 약관 및 사용 조건을 확인한 뒤 Variables에 `COLLECTION_ENABLED=true`를 등록합니다.
4. GitHub Actions에서 Daily blog candidate collection을 수동으로 실행하거나 매일 09:00 KST에 실행되도록 둡니다. GitHub 예약 실행은 지연될 수 있습니다.
5. 실행 결과의 1일 보관 `blog-candidates` 아티팩트를 내려받아 원문, 실제 장소명, 주소, 위도와 경도를 검증합니다. 원문 본문이나 사진을 저장하지 않습니다.

검색 후보는 실제 장소를 보증하지 않으므로 자동 게시하지 않습니다. 영화 감상기처럼 위치가 없는 글은 지도에 추가하지 않습니다. API 인증이나 허용 여부가 확인되지 않은 상태에서는 워크플로가 호출 없이 종료됩니다. API 데이터의 보관 및 재사용 제한도 준수합니다.

검증된 장소를 홈페이지에서 등록하고 JSON 내보내기로 파일을 저장한 후 `dist/places.json`에 반영하여 커밋합니다. 브라우저에 등록한 장소는 해당 브라우저에서만 유지됩니다. **현재 실제 블로그 게시글 및 장소를 확인하지 못했기 때문에 초기 공개 목록은 빈 상태입니다.**

## 검증된 장소 데이터

`dist/places.json`은 `places` 배열과 `updated_at` 날짜를 가집니다. 각 레코드는 name, region, kind, category(선택), address, lat, lng, url, date(선택), work(선택) 필드입니다. 모든 장소는 실제 원본 게시글 링크와 정확한 위치를 확인한 후 등록합니다.

## 로컬 실행 및 검사

```bash
python3 -m http.server 8000 --directory dist
python3 -m unittest discover -s tests
python3 scripts/validate_places.py
node --check dist/app.js
```

브라우저에서 http://localhost:8000을 엽니다. 지도 타일은 OpenStreetMap 정책에 따라 화면 표시용으로만 불러옵니다. 외부 타일 서비스가 차단된 환경에서 지도 배경이 로드되지 않을 수 있습니다.
