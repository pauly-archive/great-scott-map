// 저장 상태 펼침 영역: 브라우저 저장 공간, 동기화, 최근 문제, 기록 파일.
// 확인은 창을 띄우지 않고 이 영역 안의 안내 칸에서 받습니다(모달과 토스트를 쓰지 않는 규칙).
import { exportBackup, readBackup, applyImport, conflictBackupFile, subscribeCloud, getCloud, syncNow, loginExpiry, STATUS_LABELS } from './account.mjs';
import { APP, REPLACE, owner, statusLog, onLocalChange } from './record-scope.mjs';
import { storageUsage, totalBytes, formatBytes, STORAGE_LIMIT_BYTES, STATUS_KIND_NAMES, minutesLeft } from './pauly-common.mjs';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

function download(file) {
  const url = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountStorage() {
  const panel = document.getElementById('storage');
  const files = document.getElementById('storageFiles'), confirmBox = document.getElementById('importConfirm');
  const note = document.getElementById('storageFileNote'), input = document.getElementById('importFile');
  let pending = null;
  const button = (title, run) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = title; b.onclick = run; return b; };
  const say = (text) => { note.textContent = text; };
  const fail = (message) => { statusLog.add('import', message); say('가져오지 못했습니다. ' + message); };
  let importButton, syncBusy = false, timer = null;
  const el = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
  const time = (ms, opts) => { const t = el('time', new Date(ms).toLocaleString('ko-KR', opts)); t.dateTime = new Date(ms).toISOString(); return t; };

  function renderUsage() {
    const host = document.getElementById('storageUsage');
    let rows;
    try { rows = storageUsage(localStorage); }
    catch { host.replaceChildren(el('p', '브라우저 저장 공간을 읽지 못했습니다. 저장 공간 사용이 막혀 있을 수 있습니다.')); return; }
    const total = totalBytes(rows), table = el('table', undefined, 'usage-table');
    const caption = el('caption', '앱별 브라우저 저장 공간 사용량', 'sr-only');
    const head = el('thead'), headRow = el('tr');
    for (const title of ['앱', '키', '크기']) { const th = el('th', title); th.scope = 'col'; headRow.append(th); }
    head.append(headRow);
    const body = el('tbody');
    for (const row of rows) {
      const tr = el('tr', undefined, row.app === APP ? 'current' : ''), th = el('th', row.app);
      th.scope = 'row';
      if (row.app === APP) th.append(el('span', ' (이 앱)'));
      tr.append(th, el('td', String(row.keys)), el('td', formatBytes(row.bytes)));
      body.append(tr);
    }
    const foot = el('tfoot'), footRow = el('tr'), sum = el('th', '합계');
    sum.scope = 'row';
    footRow.append(sum, el('td', String(rows.reduce((n, r) => n + r.keys, 0))), el('td', formatBytes(total)));
    foot.append(footRow);
    table.append(caption, head, body, foot);
    const share = total / STORAGE_LIMIT_BYTES * 100;
    host.replaceChildren(table, el('p', `합계 ${formatBytes(total)}로 약 5 MiB 의 ${share < 0.1 && total > 0 ? '0.1% 미만' : share.toFixed(1) + '%'}입니다.`));
  }

  function renderSync() {
    const state = getCloud(), exp = state.enabled ? loginExpiry() : null, left = minutesLeft(exp);
    const now = getCloud();
    const list = document.getElementById('storageSync'), actions = document.getElementById('storageSyncActions');
    const items = [
      ['상태', STATUS_LABELS[now.status] ?? now.status],
      ['연결된 계정', now.enabled ? (now.email || '이메일 없는 계정') : '없음. 이 브라우저의 로그인 전 기록을 씁니다.'],
      ['마지막 동기화', now.lastSyncedAt ? time(now.lastSyncedAt) : '아직 없음'],
      ['로그인 남은 시간', !now.enabled ? '로그인하지 않음' : left ? `약 ${left}분` : '끝남. 내 장소 계정에서 다시 연결해야 합니다.'],
    ];
    list.replaceChildren(...items.map(([k, v]) => { const row = el('div'); const dd = el('dd'); dd.append(v); row.append(el('dt', k), dd); return row; }));
    actions.replaceChildren();
    if (now.enabled && left) {
      const b = el('button', syncBusy || now.status === 'syncing' ? '동기화 중' : '지금 동기화');
      b.type = 'button'; b.disabled = syncBusy || now.status === 'syncing';
      b.onclick = async () => { syncBusy = true; renderSync(); try { await syncNow(); } finally { syncBusy = false; renderSync(); } };
      actions.append(b);
    }
  }

  function renderLog() {
    const events = statusLog.list(), host = document.getElementById('storageLog'), actions = document.getElementById('storageLogActions');
    document.getElementById('storageSummary').textContent = events.length ? `최근 문제 ${events.length}개` : '';
    host.replaceChildren(...events.map((e) => {
      const li = el('li');
      li.append(time(e.at, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }), el('span', STATUS_KIND_NAMES[e.kind], 'log-kind'), el('span', e.message));
      return li;
    }));
    host.hidden = !events.length;
    document.getElementById('storageLogEmpty').hidden = events.length > 0;
    actions.replaceChildren();
    if (events.length) {
      const b = el('button', '비우기'); b.type = 'button';
      b.onclick = () => { statusLog.clear(); document.getElementById('storageLogTitle').focus(); };
      actions.append(b);
    }
  }

  function renderFiles() {
    importButton = button('가져오기', () => { input.value = ''; input.click(); });
    const exportButton = button('내보내기', () => {
      try { const file = exportBackup(); download(file); say(file.name + ' 파일로 내보냈습니다.'); }
      catch (e) { say(e instanceof Error ? e.message : '내보내지 못했습니다.'); }
    });
    const items = [exportButton, importButton];
    if (conflictBackupFile()) items.push(button('충돌 사본 내려받기', () => {
      const file = conflictBackupFile();
      if (!file) { say('남아 있는 충돌 사본이 없습니다.'); renderFiles(); return; }
      download(file); say(file.name + ' 파일로 내려받았습니다.');
    }));
    files.replaceChildren(...items);
  }

  function cancel(message) {
    pending = null; renderConfirm(); say(message); importButton?.focus();
  }

  function renderConfirm() {
    confirmBox.hidden = !pending;
    confirmBox.replaceChildren();
    if (!pending) return;
    const text = document.createElement('p');
    text.id = 'importConfirmText';
    text.textContent = `${pending.name} 파일에서 장소 기록 ${pending.count}곳을 가져옵니다.` +
      (pending.dropped ? ` 모양이 맞지 않는 항목 ${pending.dropped}개는 버립니다.` : '') +
      (pending.legacy ? ' 예전 백업 형식입니다.' : '') +
      ' 같은 장소 기록은 파일 내용으로 바뀌고, 지금 기록은 충돌 사본으로 남깁니다.';
    const ok = button('가져오기 확인', () => {
      const job = pending;
      if (!job) return;
      if (job.owner !== owner()) { cancel('계정이 바뀌어 가져오기를 멈췄습니다. 파일을 다시 골라 주세요.'); return; }
      try {
        const { total, preserved } = applyImport(job.personal);
        const cloud = getCloud();
        pending = null; renderConfirm(); renderFiles();
        say(`장소 기록 ${job.count}곳을 가져왔습니다. 지금 장소 기록은 ${total}곳입니다.` +
          (preserved ? ' 가져오기 전 기록은 충돌 사본으로 남겼습니다.' : '') +
          (cloud.enabled ? (cloud.status === 'reconnect' ? ' 다시 연결하면 서버와 맞춥니다.' : ' 자동 동기화가 서버에 올립니다.') : ''));
        importButton?.focus();
      } catch (e) {
        pending = null; renderConfirm();
        fail(e instanceof Error ? e.message : '기록을 합치지 못했습니다.');
      }
    });
    ok.setAttribute('aria-describedby', text.id);
    const actions = document.createElement('div');
    actions.className = 'personal-actions';
    actions.append(ok, button('취소', () => cancel('가져오기를 취소했습니다.')));
    confirmBox.append(text, actions);
    ok.focus();
  }

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    pending = null; renderConfirm();
    if (file.size > MAX_FILE_BYTES) { fail('파일이 너무 큽니다. 2 MB 보다 작은 백업 파일만 가져옵니다.'); return; }
    let text;
    try { text = await file.text(); } catch { fail('파일을 읽지 못했습니다.'); return; }
    const result = readBackup(text);
    if (!result.ok) { fail(result.error); return; }
    pending = { ...result, name: file.name, owner: owner() };
    say('');
    renderConfirm();
  });
  confirmBox.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pending) { e.preventDefault(); cancel('가져오기를 취소했습니다.'); } });

  const renderAll = () => { if (!panel.open) return; renderUsage(); renderSync(); renderLog(); renderFiles(); };
  panel.addEventListener('toggle', () => {
    clearInterval(timer); timer = null;
    if (!panel.open) return;
    renderAll();
    timer = setInterval(renderSync, 30_000);
  });
  subscribeCloud(() => { if (panel.open) { renderSync(); renderFiles(); } });
  statusLog.subscribe(renderLog);
  onLocalChange(() => { if (panel.open) renderUsage(); });
  window.addEventListener(APP + ':storage-error', () => { if (panel.open) renderUsage(); });
  window.addEventListener(REPLACE, () => { if (panel.open) { renderUsage(); renderFiles(); } });
  window.addEventListener('storage', renderAll);
  // 머리글의 저장 상태 링크나 #storage 주소로 오면 펼치고 초점을 옮깁니다.
  const openFromLink = () => { if (location.hash !== '#storage') return; panel.open = true; panel.querySelector('summary').focus(); };
  window.addEventListener('hashchange', openFromLink);
  document.querySelectorAll('a[href="#storage"]').forEach((a) => a.addEventListener('click', () => { panel.open = true; setTimeout(() => panel.querySelector('summary').focus(), 0); }));
  renderLog();
  openFromLink();
}
