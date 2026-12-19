// Heirloom dashboard. Vanilla JS on top of the vendored SEED Design CSS, in native ES modules
// with no build step. This one sets the theme, joins the modules and keeps the screen live.

import { setPanels } from './judge.js';
import { renderOverview } from './overview.js';
import { currentTask, setLoadTask, showBanner, showError, state } from './page.js';
import { PANELS } from './panels.js';
import { loadTask } from './task.js';
import { reloadKeepingInput, unsaved } from './unsaved.js';

// ------------------------------------------------------------------ theme

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const applyScheme = () => document.documentElement.setAttribute('data-seed-user-color-scheme', darkQuery.matches ? 'dark' : 'light');
applyScheme();
darkQuery.addEventListener('change', applyScheme);

// The sticky banner sits right under the top bar, whose height depends on
// the font and zoom: measure it instead of hard-coding it in the CSS.
const topbar = document.querySelector('.hl-topbar');
if (topbar) {
  const setTopbarHeight = () => document.documentElement.style.setProperty('--hl-topbar-h', `${topbar.getBoundingClientRect().height}px`);
  setTopbarHeight();
  new ResizeObserver(setTopbarHeight).observe(topbar);
}

// The judgment screen's panels and the screens task.js draws call back up into judge.js and
// task.js: they are handed over here, so no module imports one that imports it.
setPanels(PANELS);
setLoadTask(loadTask);

// ------------------------------------------------------------------ routing and live updates

/** @type {number | undefined} */
let refreshTimer;
function scheduleRefresh() {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    const work = currentTask ? loadTask(currentTask) : renderOverview();
    work.catch((err) => {
      if (currentTask && state.latest) showBanner('critical', '갱신 실패', /** @type {Error} */ (err).message);
      else showError(err);
    });
  }, 200);
}

const events = new EventSource('/api/events');
events.addEventListener('task-updated', (ev) => {
  const { taskId } = JSON.parse(/** @type {MessageEvent} */ (ev).data);
  if (!currentTask || taskId === currentTask) scheduleRefresh();
});
let disconnected = false;
events.addEventListener('error', () => {
  if (disconnected) return;
  disconnected = true;
  showBanner('critical', '서버 연결 끊김', '대시보드 서버가 종료되었을 수 있습니다. 에이전트에게 open-dashboard 실행을 요청하면 다시 열립니다.');
});
events.addEventListener('open', () => {
  if (!disconnected) return;
  disconnected = false;
  // A restarted server has a new session token: reload, but not under a person who is typing.
  if (!unsaved()) {
    window.location.reload();
    return;
  }
  showBanner('informative', '서버에 다시 연결됨', '서버가 다시 시작됐을 수 있습니다. 화면을 새로 고쳐도 작성 중인 내용은 남습니다.', {
    label: '새로 고침',
    onclick: reloadKeepingInput,
  });
});

(currentTask ? loadTask(currentTask) : renderOverview()).catch(showError);
