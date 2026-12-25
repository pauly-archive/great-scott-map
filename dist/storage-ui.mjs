// 저장 상태 펼침 영역: 기록 파일 내보내기와 가져오기와 충돌 사본 내려받기.
// 확인은 창을 띄우지 않고 이 영역 안의 안내 칸에서 받습니다(모달과 토스트를 쓰지 않는 규칙).
import { exportBackup, readBackup, applyImport, conflictBackupFile, subscribeCloud, getCloud } from './account.mjs';
import { REPLACE, owner } from './record-scope.mjs';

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
  const fail = (message) => { say('가져오지 못했습니다. ' + message); };
  let importButton;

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

  const refresh = () => renderFiles();
  panel.addEventListener('toggle', refresh);
  subscribeCloud(refresh);
  window.addEventListener(REPLACE, refresh);
  window.addEventListener('storage', refresh);
  renderFiles();
}
