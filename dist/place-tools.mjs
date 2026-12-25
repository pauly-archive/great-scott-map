// 장소 목록 검색에 쓰는 순수 함수입니다. 화면 없이 테스트합니다.

// 한글 호환 자모(ㄱ-ㆎ)와 조합용 자모(U+1100-U+11FF): 조합이 끝나지 않은 낱자입니다.
const TRAILING_JAMO = /[\u3131-\u318E\u1100-\u11FF]+$/u;

/**
 * 검색어를 비교하기 좋게 바꿉니다(NFC, 앞뒤 빈칸 없앰, 소문자).
 * 한글 조합 중(composing)이면 아직 끝나지 않은 끝 낱자를 빼서 "카ㅍ" 같은 중간 상태 때문에 결과가 잠깐 비지 않게 합니다.
 */
export function searchText(value, composing = false) {
  let text = String(value ?? '').normalize('NFC').toLocaleLowerCase('ko-KR').trim();
  if (composing) text = text.replace(TRAILING_JAMO, '').trimEnd();
  return text;
}

/** needle 은 searchText 로 바꾼 값입니다. 비어 있으면 모두 맞습니다. */
export const matchText = (haystack, needle) =>
  !needle || String(haystack ?? '').normalize('NFC').toLocaleLowerCase('ko-KR').includes(needle);

/** 내 장소 기록의 메모와 장소 이름에서 찾습니다. 검색어가 있으면 내 기록이 없는 장소는 빠집니다. */
export function memoMatch(place, record, needle) {
  if (!needle) return true;
  if (!record) return false;
  return matchText(place.name, needle) || matchText(record.memo, needle);
}
