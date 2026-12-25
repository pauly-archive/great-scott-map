import assert from 'node:assert/strict';
import { test } from 'node:test';
const { searchText, matchText, memoMatch } = await import('../dist/place-tools.mjs');

test('한글 조합 중에는 끝나지 않은 낱자를 빼고 찾습니다', () => {
  assert.equal(searchText('  카페 '), '카페');
  assert.equal(searchText('카ㅍ', true), '카');
  assert.equal(searchText('카ㅍ', false), '카ㅍ');
  assert.equal(searchText('ㅋ', true), '');
  assert.equal(searchText('양꼬치 ㄱ', true), '양꼬치');
  assert.equal(searchText('한글', true), '한글');
  assert.equal(searchText('Cafe'), 'cafe');
});
test('NFD 로 들어온 한글도 같은 글자로 찾습니다', () => {
  const nfd = '카페'.normalize('NFD');
  assert.notEqual(nfd, '카페');
  assert.equal(searchText(nfd), '카페');
  assert.ok(matchText('동네 ' + nfd + ' 골목', searchText('카페')));
  assert.ok(matchText('아무 글', ''));
  assert.ok(!matchText('', '카페'));
});
test('메모 검색은 내 기록이 있는 장소의 이름과 메모만 봅니다', () => {
  const place = { name: '합성 카페', address: '합성 주소' };
  assert.equal(memoMatch(place, undefined, ''), true);
  assert.equal(memoMatch(place, undefined, '카페'), false);
  assert.equal(memoMatch(place, { favorite: true, visited: false }, '카페'), true);
  assert.equal(memoMatch(place, { favorite: false, visited: false, memo: '창가 자리가 좋음' }, '창가'), true);
  assert.equal(memoMatch(place, { favorite: true, visited: false }, '창가'), false);
  assert.equal(memoMatch(place, { favorite: true, visited: false }, '주소'), false);
});
test('방문 날짜로 정렬하고 날짜가 없는 기록은 원래 순서대로 끝에 둡니다', async () => {
  const { sortPlaces } = await import('../dist/place-tools.mjs');
  const list = ['라', '가', '다', '나', '마'].map((name) => ({ name }));
  const visits = { 가: '2026-12-01', 나: '2026-11-20', 다: '2026-12-01', 마: '2026-12-10' };
  const personalOf = (x) => x.name in visits ? { favorite: false, visited: true, visitedAt: visits[x.name] } : x.name === '라' ? { favorite: true, visited: false } : undefined;
  const names = (sort) => sortPlaces(list, sort, { personalOf }).map((x) => x.name).join('');
  assert.equal(names('visited-desc'), '마가다나라');
  assert.equal(names('visited-asc'), '나가다마라');
  assert.equal(names('name'), '가나다라마');
  assert.equal(names('date'), '라가다나마');
  const noDates = [{ name: '나' }, { name: '가' }];
  assert.deepEqual(sortPlaces(noDates, 'visited-desc', { personalOf: () => ({ visitedAt: 'bad' }) }).map((x) => x.name), ['나', '가']);
  const rated = sortPlaces(list, 'rating', { ratingOf: (x) => ({ 가: 3, 나: 5 })[x.name] ?? -1 }).map((x) => x.name);
  assert.deepEqual(rated.slice(0, 2), ['나', '가']);
  assert.equal(list.map((x) => x.name).join(''), '라가다나마');
});
