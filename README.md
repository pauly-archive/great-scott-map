# Great Scott 지도

Great Scott 블로그의 공개 RSS에서 최근 글을 자동으로 확인하는 개인 지도입니다. 블로그와 공식 제휴 관계가 아닙니다. API 키와 장소 직접 등록 기능은 없습니다.

- 장르별 검색과 필터, 일반 도로지도, 원문 링크
- RSS에 명시된 GeoRSS 좌표나 구조화된 장소 정보와 별도 주소 출처로 확인한 상호명 기반 위치 후보를 구분하여 표시
- 위치 정보가 없는 글은 게시글 목록으로 표시하고 외부 지도 검색으로 연결
- 시스템, 라이트, 다크 테마
- 하루 한 번 자동 갱신, 한국 시간 오전 9시 (예약 실행 지연 가능)

## 이용

[GitHub Pages](https://pauly-archive.github.io/great-scott-map/)를 엽니다. GitHub Actions의 Sync RSS and deploy GitHub Pages를 수동으로 실행할 수도 있습니다.

네이버 공식 RSS 주소는 https://rss.blog.naver.com/zazenna0113.xml 입니다. 블로그가 공개 RSS를 제공하지 않거나 피드에 좌표가 없으면 해당 장소를 표시할 수 없습니다. RSS는 과거 전체 글 목록이 아닙니다. 초기 위치 후보는 외부 업체 주소 및 건물 좌표 자료를 대조한 것으로, 블로그에 나온 정확한 지점은 아직 확인하지 못했습니다. 자동 갱신은 RSS에 제공되는 명시된 좌표만 추가하며 새 글의 상호명 지점 매칭은 별도 위치 정보가 필요합니다. 정기 조회가 실패하면 기존 배포를 유지합니다. 새 버전을 수동으로 또는 코드 변경으로 배포할 때 조회가 실패하면 화면에 오류 상태를 표시합니다. 자동 수집은 공식 RSS 피드만 요청하며 개별 블로그 페이지, 비공개 글, 인증 우회, HTML 자동 수집은 하지 않습니다. 원문이나 사진은 저장하지 않습니다.

지도 배경은 OpenStreetMap 일반지도이며 API 키 없이 동작합니다. 카카오맵, 네이버 지도는 외부 링크로 연결합니다. 공식 지도 SDK를 페이지 안에 표시하려면 별도 앱 키와 도메인 설정이 필요합니다.

## 로컬 검증

```bash
python3 -m unittest discover -s tests
python3 scripts/validate_places.py
node --check dist/app.js
python3 -m http.server 8000 --directory dist
```

테스트에는 합성 데이터만 사용하며 배포 데이터에 추가하지 않습니다.
