/* ============================================================
   个人简历 · Resume
   纯前端 / 零依赖 / 本地优先 + GitHub 云同步
   数据保存在 localStorage：resume_site_data_v1
   编辑密码的加盐哈希保存在 localStorage：resume_site_lock_v1，
   并随 data.json 的 lock 字段同步到云端（仅前端校验，不保存明文）
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------------------------------------------
     常量与默认数据（全部留空，等你来填）
     ------------------------------------------------------------ */
  const DATA_KEY = 'resume_site_data_v1';
  const LOCK_KEY = 'resume_site_lock_v1';
  const SYNC_META_KEY = 'resume_site_sync_meta_v1';
  const SYNC_TOKEN_KEY = 'resume_site_gh_token_v1';
  const CLOUD = {
    owner: '070627',
    repo: 'resume-data',
    branch: 'main',
    path: 'data.json'
  };
  const MAX_IMAGE_DIM = 1400;
  const IMAGE_QUALITY = 0.82;
  const MAX_IMAGE_FILE = 25 * 1024 * 1024;

  const DEFAULT_DATA = {
    profile: {
      name: '',
      avatar: '',
      tagline: '',
      school: '',
      college: '',
      major: '',
      grade: '',
      city: '',
      email: '',
      phone: '',
      motto: ''
    },
    academics: {
      gpa: '',
      gpaScale: '',
      rank: '',
      summary: '',
      courses: [],
      honors: []
    },
    evaluation: {
      text: '',
      tags: ''
    },
    strengths: {
      intro: '',
      tags: '',
      skills: []
    },
    life: {
      intro: '',
      entries: []
    }
  };

  /* ------------------------------------------------------------
     小工具
     ------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const clone = (value) => JSON.parse(JSON.stringify(value));

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }
  const escAttr = esc;

  function splitTags(str) {
    return String(str || '')
      .split(/[,，、;；\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function getByPath(obj, path) {
    return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
  }

  function setByPath(obj, path, value) {
    const keys = path.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (cur[k] == null) cur[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
      cur = cur[k];
    }
    cur[keys[keys.length - 1]] = value;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ------------------------------------------------------------
     图标
     ------------------------------------------------------------ */
  const svgWrap = (body) =>
    `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

  const ICONS = {
    cap: svgWrap('<path d="M3 9l9-5 9 5-9 5-9-5Z"/><path d="M7 11.5V16c1.6 1.4 8.4 1.4 10 0v-4.5"/><path d="M21 9v5"/>'),
    book: svgWrap('<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v16H7.5A2.5 2.5 0 0 0 5 20.5v-16Z"/><path d="M5 20.5A2.5 2.5 0 0 1 7.5 18H20v4H7.5A2.5 2.5 0 0 1 5 20.5Z"/>'),
    calendar: svgWrap('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>'),
    pin: svgWrap('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>'),
    mail: svgWrap('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/>'),
    phone: svgWrap('<path d="M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A15 15 0 0 1 4 5a2 2 0 0 1 2-2Z"/>'),
    person: svgWrap('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/>'),
    image: svgWrap('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 17l5-5 4 4 3-3 4 4"/>'),
    medal: svgWrap('<circle cx="12" cy="9" r="5"/><path d="M9 13.5 7.5 21l4.5-2.5L16.5 21 15 13.5"/>'),
    trash: svgWrap('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
    upload: svgWrap('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'),
    sparkle: svgWrap('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/>'),
    lock: svgWrap('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')
  };

  /* ------------------------------------------------------------
     数据读写 & 结构合并
     ------------------------------------------------------------ */
  function mergeShape(template, incoming) {
    if (Array.isArray(template)) {
      if (!Array.isArray(incoming)) return clone(template);
      if (template.length === 0) {
        return incoming
          .filter((item) => item && typeof item === 'object')
          .map((item) => clone(item));
      }
      return incoming.map((item) => mergeShape(template[0], item));
    }
    if (template && typeof template === 'object') {
      const src = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {};
      const out = {};
      Object.keys(template).forEach((key) => {
        out[key] = key in src ? mergeShape(template[key], src[key]) : clone(template[key]);
      });
      return out;
    }
    if (typeof template === 'string') {
      if (typeof incoming === 'string') return incoming;
      if (typeof incoming === 'number') return String(incoming);
      return '';
    }
    if (typeof template === 'number') {
      const n = Number(incoming);
      return Number.isFinite(n) ? n : template;
    }
    return incoming === undefined ? template : incoming;
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(DATA_KEY);
      if (!raw) return clone(DEFAULT_DATA);
      return mergeShape(DEFAULT_DATA, JSON.parse(raw));
    } catch (err) {
      return clone(DEFAULT_DATA);
    }
  }

  let data = loadData();

  let saveTimer = null;
  let lastQuotaToast = 0;
  function saveSoon() {
    markLocalChange();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveData, 250);
  }
  function saveData() {
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(data));
    } catch (err) {
      const now = Date.now();
      if (now - lastQuotaToast > 4000) {
        lastQuotaToast = now;
        toast('保存失败：浏览器本地存储空间不足，请删除或压缩部分图片');
      }
    }
    if (syncMeta.dirty) scheduleCloudPush();
  }

  /* ------------------------------------------------------------
     云同步（GitHub 数据仓库，公开读取 / 令牌写入）
     ------------------------------------------------------------ */
  function isDefaultData(value) {
    return JSON.stringify(value) === JSON.stringify(DEFAULT_DATA);
  }

  function loadSyncMeta() {
    let raw = null;
    try {
      raw = localStorage.getItem(SYNC_META_KEY);
    } catch (err) {
      raw = null;
    }
    if (raw) {
      try {
        const meta = JSON.parse(raw);
        if (meta && typeof meta === 'object') {
          return {
            updatedAt: Number(meta.updatedAt) || 0,
            dirty: !!meta.dirty,
            sha: typeof meta.sha === 'string' ? meta.sha : '',
            syncedAt: Number(meta.syncedAt) || 0
          };
        }
      } catch (err) {
        // 元数据损坏时按“有本地内容”重新迁移
      }
    }
    const hasLocalData = !isDefaultData(data);
    return {
      // 旧版本地数据的修改时间未知，视为最旧：云端有数据时以云端为准，
      // 云端还没有数据时首次连接会把本机内容推上去。
      updatedAt: 0,
      dirty: hasLocalData,
      sha: '',
      syncedAt: 0
    };
  }

  let syncMeta = loadSyncMeta();
  let pushTimer = null;
  let pushing = false;
  let pushAgain = false;
  let cloudBusy = false;
  let lastSyncError = '';
  let lastCloudCheck = 0;
  const cloudSnapshot = { checked: false, hasData: false, hasLock: false };

  function sanitizeLock(lock) {
    if (!lock || typeof lock !== 'object' || Array.isArray(lock)) return null;
    const salt = typeof lock.salt === 'string' ? lock.salt.trim() : '';
    const hash = typeof lock.hash === 'string' ? lock.hash.trim() : '';
    if (!salt || !hash) return null;
    return { salt, hash };
  }

  function sameLock(a, b) {
    return !!(a && b && a.salt === b.salt && a.hash === b.hash);
  }

  function recordCloudSnapshot(parsed) {
    cloudSnapshot.checked = true;
    cloudSnapshot.hasData = !!(parsed && parsed.hasData);
    cloudSnapshot.hasLock = !!(parsed && parsed.hasLock);
  }

  /* 云端有密码时，云端永远优先：自动覆盖本机缓存，保证所有设备统一 */
  function adoptCloudLock(parsed) {
    if (!parsed || !parsed.hasLock) return false;
    if (sameLock(parsed.lock, getLock())) return false;
    return setLock(parsed.lock);
  }

  function saveSyncMeta() {
    try {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify(syncMeta));
    } catch (err) {
      // 忽略存储异常，页面数据本身仍会尝试保存
    }
  }
  saveSyncMeta();

  function getCloudToken() {
    try {
      return (localStorage.getItem(SYNC_TOKEN_KEY) || '').trim();
    } catch (err) {
      return '';
    }
  }
  function setCloudToken(token) {
    try {
      if (token) localStorage.setItem(SYNC_TOKEN_KEY, token);
      else localStorage.removeItem(SYNC_TOKEN_KEY);
      return true;
    } catch (err) {
      return false;
    }
  }

  function markLocalChange() {
    syncMeta.updatedAt = Date.now();
    syncMeta.dirty = true;
    saveSyncMeta();
    updateSyncUI();
  }

  function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  function decodeBase64Utf8(b64) {
    const binary = atob(String(b64 || '').replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function parseEnvelope(env) {
    if (!env || typeof env !== 'object' || Array.isArray(env)) {
      return { hasData: false, updatedAt: 0, data: null, lock: null, hasLock: false };
    }
    const lock = sanitizeLock(env.lock);
    if (env.data && typeof env.data === 'object' && !Array.isArray(env.data)) {
      return {
        hasData: true,
        updatedAt: Number(env.updatedAt) || 0,
        data: mergeShape(DEFAULT_DATA, env.data),
        lock,
        hasLock: !!lock
      };
    }
    if (env.version != null && env.data == null) {
      return { hasData: false, updatedAt: Number(env.updatedAt) || 0, data: null, lock, hasLock: !!lock };
    }
    // 兼容直接导出的简历 JSON（没有外层信封）
    if ('profile' in env || 'academics' in env || 'evaluation' in env || 'strengths' in env || 'life' in env) {
      return {
        hasData: true,
        updatedAt: Number(env.updatedAt) || 0,
        data: mergeShape(DEFAULT_DATA, env),
        lock: null,
        hasLock: false
      };
    }
    return { hasData: false, updatedAt: 0, data: null, lock: null, hasLock: false };
  }

  function syncErrorText(err) {
    const msg = String((err && err.message) || '');
    if (msg === 'network') return '网络不可用，请检查网络后重试';
    if (msg === 'http-401' || msg === 'http-403') return 'GitHub 令牌无效，或没有该数据仓库的读写权限';
    if (msg === 'http-404') return '找不到数据仓库，或令牌无权访问';
    if (msg === 'http-409') return '云端刚被其他设备修改，请再试一次';
    if (msg === 'http-422') return '数据未被 GitHub 接受，请稍后重试';
    if (msg === 'http-429') return 'GitHub 请求太频繁，请稍后再试';
    if (msg.indexOf('http-5') === 0) return 'GitHub 服务暂时不可用，请稍后再试';
    return '同步失败，请检查网络后重试';
  }

  function cloudContentsApi() {
    return `https://api.github.com/repos/${CLOUD.owner}/${CLOUD.repo}/contents/${CLOUD.path}`;
  }

  async function fetchCloudRaw() {
    const url = `https://raw.githubusercontent.com/${CLOUD.owner}/${CLOUD.repo}/${CLOUD.branch}/${CLOUD.path}`;
    let res;
    try {
      res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    } catch (err) {
      throw new Error('network');
    }
    if (res.status === 404) return { exists: false, sha: '', envelope: null, text: '' };
    if (!res.ok) throw new Error('http-' + res.status);
    const text = await res.text();
    let envelope = null;
    try {
      envelope = JSON.parse(text);
    } catch (err) {
      envelope = null;
    }
    return { exists: true, sha: '', envelope, text };
  }

  async function fetchCloud(token) {
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetch(`${cloudContentsApi()}?ref=${encodeURIComponent(CLOUD.branch)}&t=${Date.now()}`, {
        headers,
        cache: 'no-store'
      });
    } catch (err) {
      throw new Error('network');
    }
    if (res.status === 404) return { exists: false, sha: '', envelope: null, text: '' };
    if (!res.ok) {
      // 匿名读取被限流时退回 raw.githubusercontent.com
      if (!token && (res.status === 403 || res.status === 429)) return fetchCloudRaw();
      throw new Error('http-' + res.status);
    }
    let info;
    try {
      info = await res.json();
    } catch (err) {
      throw new Error('bad-json');
    }
    let text = '';
    if (typeof info.content === 'string' && info.encoding === 'base64') {
      text = decodeBase64Utf8(info.content);
    } else {
      // 超过 1 MB 时 Contents API 不返回内容，改读 raw
      const raw = await fetchCloudRaw();
      if (!raw.exists) return { exists: false, sha: info.sha || '', envelope: null, text: '' };
      text = raw.text;
    }
    let envelope = null;
    try {
      envelope = JSON.parse(text);
    } catch (err) {
      envelope = null;
    }
    return { exists: true, sha: info.sha || '', envelope, text };
  }

  function applyRemote(result) {
    const parsed = parseEnvelope(result && result.envelope);
    recordCloudSnapshot(parsed);
    adoptCloudLock(parsed);
    if (!parsed.hasData) {
      updateSyncUI();
      return false;
    }
    const same = JSON.stringify(parsed.data) === JSON.stringify(data);
    data = parsed.data;
    syncMeta.updatedAt = parsed.updatedAt || Date.now();
    syncMeta.dirty = false;
    if (result.sha) syncMeta.sha = result.sha;
    syncMeta.syncedAt = Date.now();
    saveSyncMeta();
    saveData();
    if (!same) {
      renderAll();
      if (editorOpen) reopenEditorBody();
    }
    updateSyncUI();
    return true;
  }

  async function pushCloud(token) {
    if (!token) return false;
    if (pushing) {
      pushAgain = true;
      return false;
    }
    pushing = true;
    lastSyncError = '';
    updateSyncUI();
    try {
      const remote = await fetchCloud(token);
      let parsed = null;
      if (remote.exists) {
        parsed = parseEnvelope(remote.envelope);
        recordCloudSnapshot(parsed);
        if (parsed.hasLock) adoptCloudLock(parsed);
        if (parsed.hasData && parsed.updatedAt > syncMeta.updatedAt) {
          applyRemote(remote);
          toast('云端有更新的内容，已更新到本机');
          // 云端还没有密码而本机有密码时，继续把本机密码补传上云
          if (!parsed.hasLock && getLock()) {
            // 不提前返回，落到底部继续上传（数据已是云端最新）
          } else {
            return true;
          }
        }
      }
      // 云端已有密码就沿用云端密码（绝不用旧设备的本机密码覆盖云端）；
      // 云端还没有密码而本机有，则把本机密码作为初始密码补传上去。
      const remoteLock = parsed && parsed.hasLock ? parsed.lock : null;
      const localLock = getLock();
      if (remoteLock) adoptCloudLock({ hasLock: true, lock: remoteLock });
      const uploadLock = remoteLock || localLock || null;
      const beforeSent = syncMeta.updatedAt;
      const sentAt = beforeSent || Date.now();
      const payload = { version: 2, updatedAt: sentAt, data };
      if (uploadLock) payload.lock = uploadLock;
      const body = {
        message: uploadLock && !remoteLock ? 'Sync edit password' : 'Update resume data',
        content: encodeBase64Utf8(JSON.stringify(payload)),
        branch: CLOUD.branch
      };
      if (remote.exists && remote.sha) body.sha = remote.sha;
      let res;
      try {
        res = await fetch(cloudContentsApi(), {
          method: 'PUT',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body),
          cache: 'no-store'
        });
      } catch (err) {
        throw new Error('network');
      }
      if (!res.ok) throw new Error('http-' + res.status);
      let info = null;
      try {
        info = await res.json();
      } catch (err) {
        info = null;
      }
      if (info && info.content && info.content.sha) syncMeta.sha = info.content.sha;
      if (syncMeta.updatedAt === beforeSent) {
        syncMeta.updatedAt = sentAt;
        syncMeta.dirty = false;
      } else {
        // 上传期间本机又有新修改，保留 dirty 让下一轮继续上传
        syncMeta.dirty = true;
      }
      syncMeta.syncedAt = Date.now();
      saveSyncMeta();
      recordCloudSnapshot({ hasData: true, hasLock: !!uploadLock });
      lastSyncError = '';
      toast('已同步到云端，手机刷新即可看到');
      return true;
    } catch (err) {
      lastSyncError = syncErrorText(err);
      return false;
    } finally {
      pushing = false;
      updateSyncUI();
      if (pushAgain) {
        pushAgain = false;
        if (syncMeta.dirty && getCloudToken()) {
          clearTimeout(pushTimer);
          pushTimer = setTimeout(() => {
            pushTimer = null;
            if (syncMeta.dirty && getCloudToken()) pushCloud(getCloudToken());
          }, 700);
        }
      }
    }
  }

  /* 修改密码专用：先在云端校验旧密码没有被别的设备改走，再写入新密码哈希 */
  async function changeCloudLock(token, newLock, oldLock) {
    if (!token) throw new Error('no-token');
    clearTimeout(pushTimer);
    pushTimer = null;
    let waited = 0;
    while (pushing && waited < 8000) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      waited += 150;
    }
    if (pushing) throw new Error('busy');
    pushing = true;
    try {
      const remote = await fetchCloud(token);
      let parsed = null;
      if (remote.exists) {
        parsed = parseEnvelope(remote.envelope);
        recordCloudSnapshot(parsed);
        if (parsed.hasLock && !sameLock(parsed.lock, oldLock)) throw new Error('lock-conflict');
        if (parsed.hasData && parsed.updatedAt > syncMeta.updatedAt) throw new Error('cloud-newer');
      } else {
        recordCloudSnapshot({ hasData: false, hasLock: false });
      }
      const beforeSent = syncMeta.updatedAt;
      const sentAt = beforeSent || Date.now();
      const payload = { version: 2, updatedAt: sentAt, data, lock: newLock };
      const body = {
        message: 'Update edit password',
        content: encodeBase64Utf8(JSON.stringify(payload)),
        branch: CLOUD.branch
      };
      if (remote.exists && remote.sha) body.sha = remote.sha;
      let res;
      try {
        res = await fetch(cloudContentsApi(), {
          method: 'PUT',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body),
          cache: 'no-store'
        });
      } catch (err) {
        throw new Error('network');
      }
      if (!res.ok) throw new Error('http-' + res.status);
      let info = null;
      try {
        info = await res.json();
      } catch (err) {
        info = null;
      }
      if (info && info.content && info.content.sha) syncMeta.sha = info.content.sha;
      if (syncMeta.updatedAt === beforeSent) {
        syncMeta.updatedAt = sentAt;
        syncMeta.dirty = false;
      } else {
        syncMeta.dirty = true;
      }
      syncMeta.syncedAt = Date.now();
      saveSyncMeta();
      recordCloudSnapshot({ hasData: true, hasLock: true });
      lastSyncError = '';
      return true;
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (msg !== 'lock-conflict' && msg !== 'cloud-newer' && msg !== 'busy') {
        lastSyncError = syncErrorText(err);
      }
      throw err;
    } finally {
      pushing = false;
      updateSyncUI();
      if (pushAgain) {
        pushAgain = false;
        if (syncMeta.dirty && getCloudToken()) {
          clearTimeout(pushTimer);
          pushTimer = setTimeout(() => {
            pushTimer = null;
            if (syncMeta.dirty && getCloudToken()) pushCloud(getCloudToken());
          }, 700);
        }
      }
    }
  }

  function scheduleCloudPush() {
    if (!syncMeta.dirty || !getCloudToken()) {
      updateSyncUI();
      return;
    }
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (syncMeta.dirty && getCloudToken()) pushCloud(getCloudToken());
    }, 1800);
  }

  function syncState() {
    const token = getCloudToken();
    if (cloudBusy || pushing) return { cls: '', text: '正在与 GitHub 同步…' };
    if (!token) {
      if (syncMeta.dirty) {
        return {
          cls: 'warn',
          text: '未连接云同步：修改只保存在这台设备的浏览器里。请粘贴 GitHub 令牌并点「连接并同步」，手机才能看到。'
        };
      }
      return {
        cls: '',
        text: '未连接云同步：手机上无需令牌即可查看云端最新内容；编辑设备连接一次后即可自动同步。'
      };
    }
    if (lastSyncError) return { cls: 'error', text: '同步失败：' + lastSyncError };
    if (syncMeta.dirty) return { cls: 'warn', text: '已连接 GitHub · 有修改等待同步' };
    const when = syncMeta.syncedAt
      ? new Date(syncMeta.syncedAt).toLocaleString('zh-CN', { hour12: false })
      : '';
    return { cls: 'ok', text: '已连接 GitHub · 已同步' + (when ? '（' + when + '）' : '') };
  }

  function cloudHintText() {
    if (!getCloudToken()) {
      return '当前内容只保存在这台设备的浏览器里。在底部点「云同步」连接一次后，电脑和手机即可自动同步。';
    }
    if (lastSyncError) {
      return '云同步失败：' + lastSyncError + '。网络恢复后可点「云同步」里的「立即同步」重试。';
    }
    return '云同步已连接：修改会自动上传到你的 GitHub 数据仓库，手机刷新或切回页面即可看到。';
  }

  function updateSyncUI() {
    const statusEl = $('#syncStatus');
    if (statusEl) {
      const state = syncState();
      statusEl.className = 'sync-status' + (state.cls ? ' ' + state.cls : '');
      statusEl.textContent = state.text;
    }
    const hintEl = $('#cloudHint');
    if (hintEl) hintEl.textContent = cloudHintText();
    const connectBtn = $('#syncConnect');
    if (connectBtn) connectBtn.disabled = cloudBusy;
    const nowBtn = $('#syncNow');
    if (nowBtn) nowBtn.disabled = cloudBusy || pushing;
    const disconnectBtn = $('#syncDisconnect');
    if (disconnectBtn) disconnectBtn.style.display = getCloudToken() ? '' : 'none';
  }

  function setSyncError(msg) {
    const el = $('#syncError');
    if (el) el.textContent = msg || '';
  }

  function openSyncModal() {
    const modal = $('#syncModal');
    if (!modal) return;
    lastSyncError = '';
    const input = $('#syncToken');
    if (input) {
      input.value = '';
      input.placeholder = getCloudToken()
        ? '已保存令牌（留空表示保持不变）'
        : '粘贴 GitHub Token（ghp_ 或 github_pat_ 开头）';
    }
    setSyncError('');
    updateSyncUI();
    modal.classList.add('open');
    if (!getCloudToken() && input) input.focus();
  }

  function closeSyncModal() {
    const modal = $('#syncModal');
    if (modal) modal.classList.remove('open');
  }

  async function connectCloud() {
    if (cloudBusy) return;
    const input = $('#syncToken');
    const token = ((input && input.value) || '').trim() || getCloudToken();
    if (!token) {
      setSyncError('请先粘贴 GitHub 访问令牌。');
      if (input) input.focus();
      return;
    }
    cloudBusy = true;
    lastSyncError = '';
    setSyncError('');
    updateSyncUI();
    try {
      const res = await fetchCloud(token);
      if (!setCloudToken(token)) {
        setSyncError('令牌保存失败：浏览器本地存储不可用。');
        return;
      }
      if (input) input.value = '';
      const parsed = res.exists
        ? parseEnvelope(res.envelope)
        : { hasData: false, updatedAt: 0, data: null, lock: null, hasLock: false };
      recordCloudSnapshot(parsed);
      adoptCloudLock(parsed);
      let shouldPush = false;
      let applied = false;
      if (!parsed.hasData) {
        if (!isDefaultData(data) || syncMeta.dirty || getLock()) {
          syncMeta.updatedAt = syncMeta.updatedAt || Date.now();
          syncMeta.dirty = true;
          saveSyncMeta();
          shouldPush = true;
        } else {
          toast('已连接云同步');
        }
      } else {
        const localUpd = syncMeta.updatedAt || 0;
        const remoteUpd = parsed.updatedAt || 0;
        if (localUpd > remoteUpd) {
          syncMeta.dirty = true;
          saveSyncMeta();
          shouldPush = true;
        } else {
          applyRemote(res);
          applied = true;
          if (getLock() && !parsed.hasLock) {
            // 云端还没有密码：把本机密码补传上去，让所有设备统一
            syncMeta.dirty = true;
            saveSyncMeta();
            shouldPush = true;
          } else {
            toast('已连接，并载入云端最新内容');
          }
        }
      }
      if (shouldPush) {
        await pushCloud(token);
        if (lastSyncError) setSyncError(lastSyncError);
        else if (!applied) toast('已连接云同步');
      }
    } catch (err) {
      setSyncError(syncErrorText(err));
    } finally {
      cloudBusy = false;
      updateSyncUI();
    }
  }

  async function syncNow() {
    if (cloudBusy || pushing) return;
    const token = getCloudToken();
    if (!token) {
      setSyncError('尚未连接云同步：请先粘贴 GitHub 访问令牌并点「连接并同步」。');
      return;
    }
    cloudBusy = true;
    lastSyncError = '';
    setSyncError('');
    updateSyncUI();
    try {
      if (syncMeta.dirty) {
        await pushCloud(token);
        if (lastSyncError) setSyncError(lastSyncError);
      } else {
        const res = await fetchCloud(token);
        const parsed = res.exists ? parseEnvelope(res.envelope) : null;
        if (parsed) {
          recordCloudSnapshot(parsed);
          adoptCloudLock(parsed);
        }
        if (parsed && parsed.hasData) {
          if (parsed.updatedAt > syncMeta.updatedAt) {
            applyRemote(res);
            toast('已同步云端最新内容');
          } else {
            if (res.sha) syncMeta.sha = res.sha;
            syncMeta.syncedAt = Date.now();
            saveSyncMeta();
            toast('已是最新');
          }
        } else {
          toast('云端还没有简历数据');
        }
        // 云端没有密码、而本机有密码时，用「立即同步」把密码补传上云
        if (getLock() && !(parsed && parsed.hasLock)) {
          syncMeta.dirty = true;
          saveSyncMeta();
          const ok = await pushCloud(token);
          if (!ok && lastSyncError) setSyncError(lastSyncError);
          else if (ok) toast('已同步到云端，手机刷新即可看到');
        }
      }
    } catch (err) {
      lastSyncError = syncErrorText(err);
      setSyncError(lastSyncError);
    } finally {
      cloudBusy = false;
      updateSyncUI();
    }
  }

  function disconnectCloud() {
    setCloudToken('');
    clearTimeout(pushTimer);
    pushTimer = null;
    lastSyncError = '';
    setSyncError('');
    toast('已断开云同步（云端数据仍然保留）');
    updateSyncUI();
  }

  async function initCloudSync() {
    const token = getCloudToken();
    try {
      if (token && syncMeta.dirty) {
        await pushCloud(token);
        return;
      }
      const res = await fetchCloud(token || null);
      if (!res.exists) {
        recordCloudSnapshot({ hasData: false, hasLock: false });
        // 云端文件不存在但有令牌和本机密码：创建文件并把密码带上去
        if (token && getLock()) {
          await pushCloud(token);
          return;
        }
        updateSyncUI();
        return;
      }
      const parsed = parseEnvelope(res.envelope);
      recordCloudSnapshot(parsed);
      adoptCloudLock(parsed);
      if (parsed.hasData) {
        const remoteUpd = parsed.updatedAt || 0;
        if (!editorOpen && isDefaultData(data) && !syncMeta.dirty) {
          applyRemote(res);
        } else if (!editorOpen && remoteUpd > syncMeta.updatedAt) {
          applyRemote(res);
        } else {
          if (res.sha) syncMeta.sha = res.sha;
          if (token && !syncMeta.dirty) syncMeta.syncedAt = Date.now();
          saveSyncMeta();
        }
      }
      // 关键：电脑上已有旧版本地密码、云端还没有密码时，自动把本机密码补传到云端
      if (token && getLock() && !parsed.hasLock) {
        await pushCloud(token);
        return;
      }
      if (syncMeta.dirty && token) scheduleCloudPush();
    } catch (err) {
      if (token) lastSyncError = syncErrorText(err);
    } finally {
      updateSyncUI();
    }
  }

  async function refreshCloudFromServer(force) {
    if (document.hidden || editorOpen) return;
    // 已连接且有本机未上传的修改时，先不覆盖本机，由自动上传处理
    if (syncMeta.dirty && getCloudToken()) return;
    const modal = $('#syncModal');
    if (modal && modal.classList.contains('open')) return;
    const now = Date.now();
    if (!force && now - lastCloudCheck < 15000) return;
    lastCloudCheck = now;
    try {
      const res = await fetchCloud(getCloudToken() || null);
      if (!res.exists) {
        recordCloudSnapshot({ hasData: false, hasLock: false });
        return;
      }
      const parsed = parseEnvelope(res.envelope);
      recordCloudSnapshot(parsed);
      adoptCloudLock(parsed);
      if (editorOpen) return;
      if (!parsed.hasData) return;
      if (syncMeta.dirty && getCloudToken()) return;
      if ((parsed.updatedAt || 0) > syncMeta.updatedAt) {
        applyRemote(res);
        toast('已同步云端最新内容');
      }
    } catch (err) {
      // 后台刷新失败不打扰阅读
    }
  }

  /* ------------------------------------------------------------
     编辑锁（仅前端校验，不是加密）
     ------------------------------------------------------------ */
  function cyrb53(str, seed) {
    let h1 = 0xdeadbeef ^ (seed || 0);
    let h2 = 0x41c6ce57 ^ (seed || 0);
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }

  function hashPassword(password, salt) {
    let acc = salt + '|' + password;
    let out = '';
    for (let i = 0; i < 6; i++) {
      acc = String(cyrb53(acc, i + 1));
      out += acc;
    }
    return out;
  }

  function randomSalt() {
    const arr = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function getLock() {
    try {
      const raw = localStorage.getItem(LOCK_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function setLock(lock) {
    try {
      localStorage.setItem(LOCK_KEY, JSON.stringify(lock));
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ------------------------------------------------------------
     状态
     ------------------------------------------------------------ */
  let unlocked = false;
  let editorOpen = false;
  let modalMode = null;

  const lockModal = $('#lockModal');
  const editorEl = $('#editor');
  const editorBackdrop = $('#editorBackdrop');
  const editorBody = $('#editorBody');

  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------------------
     观察器：滚动渐显 & 数字滚动
     ------------------------------------------------------------ */
  const revealObserver = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        obs.unobserve(entry.target);
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -5% 0px' }
  );

  function observeReveals() {
    $$('.reveal').forEach((el) => {
      if (el.classList.contains('in')) return;
      revealObserver.observe(el);
    });
  }

  const counterObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        counterObserver.unobserve(entry.target);
        animateCount(entry.target);
      });
    },
    { threshold: 0.35 }
  );

  function animateCount(el) {
    const target = parseFloat(el.dataset.count);
    const decimals = parseInt(el.dataset.decimals || '0', 10);
    const finalText = el.dataset.final;
    if (!Number.isFinite(target)) return;
    if (reduceMotion) {
      el.textContent = finalText || target.toFixed(decimals);
      return;
    }
    const duration = 1100;
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(decimals);
      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        el.textContent = finalText || target.toFixed(decimals);
      }
    }
    requestAnimationFrame(tick);
  }

  function activateCounters() {
    $$('.stat__num[data-count]').forEach((el) => {
      if (el.dataset.counted) return;
      el.dataset.counted = '1';
      counterObserver.observe(el);
    });
  }

  /* ------------------------------------------------------------
     渲染：首屏 & 基本信息
     ------------------------------------------------------------ */
  function renderHero() {
    const p = data.profile;
    const name = p.name.trim();

    const nameEl = $('#heroName');
    if (name) {
      nameEl.textContent = name;
      nameEl.classList.remove('ghost');
    } else {
      nameEl.textContent = '你的名字';
      nameEl.classList.add('ghost');
    }

    const taglineEl = $('#heroTagline');
    if (p.tagline.trim()) {
      taglineEl.textContent = p.tagline.trim();
      taglineEl.classList.remove('ph');
    } else {
      taglineEl.innerHTML = '<span class="ph">在这里写一句关于你的介绍 —— 一句话，让人一眼记住你。</span>';
    }

    const chipDefs = [
      ['school', ICONS.cap],
      ['major', ICONS.book],
      ['grade', ICONS.calendar],
      ['city', ICONS.pin]
    ];
    const chips = chipDefs
      .filter(([key]) => p[key].trim())
      .map(([key, icon]) => `<span class="chip">${icon}${esc(p[key].trim())}</span>`)
      .join('');
    $('#heroChips').innerHTML =
      chips || `<span class="chip chip--ghost">${ICONS.cap}学校 · 专业 · 年级 · 城市 待填写</span>`;

    const contacts = [];
    if (p.email.trim()) {
      contacts.push(
        `<a href="mailto:${escAttr(p.email.trim())}">${ICONS.mail}<span>${esc(p.email.trim())}</span></a>`
      );
    }
    if (p.phone.trim()) {
      contacts.push(
        `<a href="tel:${escAttr(p.phone.trim().replace(/\s+/g, ''))}">${ICONS.phone}<span>${esc(p.phone.trim())}</span></a>`
      );
    }
    $('#heroContacts').innerHTML =
      contacts.join('') || '<span class="ghost-text">邮箱 / 电话 待填写</span>';

    const mottoEl = $('#heroMotto');
    if (p.motto.trim()) {
      mottoEl.hidden = false;
      mottoEl.textContent = `“${p.motto.trim()}”`;
    } else {
      mottoEl.hidden = true;
      mottoEl.textContent = '';
    }

    const avatarCore = $('#avatarCore');
    if (p.avatar) {
      avatarCore.innerHTML = `<img src="${escAttr(p.avatar)}" alt="${escAttr(name || '头像')}">`;
    } else {
      avatarCore.innerHTML = `<div class="avatar__placeholder">${ICONS.person}<span>待添加头像</span></div>`;
    }

    $('#floatGpa').textContent = data.academics.gpa.trim() || '--';
    $('#floatRank').textContent = data.academics.rank.trim() || '--';

    $('#navName').textContent = name || '个人简历';
    $('#footerName').textContent = name || '你的名字';
    document.title = name ? `${name} · 个人简历` : '个人简历 · Resume';
  }

  /* ------------------------------------------------------------
     渲染：数据概览
     ------------------------------------------------------------ */
  function renderStats() {
    const a = data.academics;
    const gpaRaw = a.gpa.trim();
    const gpaNum = parseFloat(gpaRaw);
    const hasGpa = Number.isFinite(gpaNum);
    const gpaDecimals = hasGpa ? Math.min(2, (gpaRaw.split('.')[1] || '').length) : 0;
    const editing = document.body.classList.contains('editing');

    const courseCount = a.courses.filter((c) => (c.name || '').trim() || (c.score || '').trim()).length;
    const honorCount = a.honors.filter((h) => (h.title || '').trim() || (h.date || '').trim() || (h.desc || '').trim()).length;
    const lifeCount = data.life.entries.filter((e) => (e.title || '').trim() || (e.desc || '').trim() || e.image).length;

    const stats = [
      {
        label: '平均绩点',
        num: hasGpa ? gpaNum : null,
        decimals: gpaDecimals,
        final: gpaRaw,
        suffix: hasGpa && a.gpaScale.trim() ? `/ ${esc(a.gpaScale.trim())}` : ''
      },
      { label: '修读课程', num: courseCount, decimals: 0, final: String(courseCount), suffix: '门' },
      { label: '荣誉奖项', num: honorCount, decimals: 0, final: String(honorCount), suffix: '项' },
      { label: '生活记录', num: lifeCount, decimals: 0, final: String(lifeCount), suffix: '条' }
    ];

    $('#stats').innerHTML = stats
      .map((s) => {
        let numHTML;
        if (s.num === null) {
          numHTML = `<span class="stat__num">${esc(s.final || '--')}</span>`;
        } else if (editing || reduceMotion) {
          numHTML = `<span class="stat__num">${esc(s.final)}</span>`;
        } else {
          numHTML = `<span class="stat__num" data-count="${s.num}" data-decimals="${s.decimals}" data-final="${escAttr(s.final)}">${(0).toFixed(s.decimals)}</span>`;
        }
        return `<div class="stat"><div class="stat__value">${numHTML}${
          s.suffix ? `<small>${s.suffix}</small>` : ''
        }</div><div class="stat__label">${s.label}</div></div>`;
      })
      .join('');

    activateCounters();
  }

  /* ------------------------------------------------------------
     通用：空状态
     ------------------------------------------------------------ */
  function emptyBlock(icon, title, desc, ctaText, ctaAction) {
    return `<div class="empty">${icon}<strong>${esc(title)}</strong><span>${esc(desc)}</span>${
      ctaText
        ? `<button class="btn btn--ghost btn--sm" type="button" data-action="${ctaAction || 'request-edit'}">${esc(ctaText)}</button>`
        : ''
    }</div>`;
  }

  /* ------------------------------------------------------------
     渲染：学习成绩
     ------------------------------------------------------------ */
  function renderAcademics() {
    const a = data.academics;

    /* GPA 圆环 */
    const gpaRaw = a.gpa.trim();
    const gpaNum = parseFloat(gpaRaw);
    const hasGpa = Number.isFinite(gpaNum);
    const scaleNum = parseFloat(a.gpaScale.trim()) || 4;
    const ratio = hasGpa ? Math.min(1, Math.max(0, gpaNum / scaleNum)) : 0;
    const C = 2 * Math.PI * 86;

    $('#gpaRing').innerHTML = `
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#8b6cff"/>
            <stop offset="0.55" stop-color="#4fd1ff"/>
            <stop offset="1" stop-color="#ff7ab6"/>
          </linearGradient>
        </defs>
        <circle class="ring__track" cx="100" cy="100" r="86"/>
        <circle class="ring__value" cx="100" cy="100" r="86" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${C.toFixed(2)}"/>
      </svg>
      <div class="ring__center">
        <span id="gpaValue">${hasGpa ? esc(gpaRaw) : '--'}</span>
        <small>${hasGpa ? (a.gpaScale.trim() ? '/ ' + esc(a.gpaScale.trim()) : 'GPA') : 'GPA 待填写'}</small>
        <em>平均绩点</em>
      </div>`;
    const circle = $('#gpaRing .ring__value');
    if (circle) {
      if (document.body.classList.contains('editing')) {
        circle.style.strokeDashoffset = String(C * (1 - ratio));
      } else {
        requestAnimationFrame(() => {
          circle.style.strokeDashoffset = String(C * (1 - ratio));
        });
      }
    }

    /* 排名徽章 */
    const rankEl = $('#acadRank');
    if (a.rank.trim()) {
      rankEl.hidden = false;
      rankEl.innerHTML = `${ICONS.medal}<span>排名 <b>${esc(a.rank.trim())}</b></span>`;
    } else {
      rankEl.hidden = true;
      rankEl.innerHTML = '';
    }

    /* 概述 */
    const summaryEl = $('#acadSummary');
    if (a.summary.trim()) {
      summaryEl.textContent = a.summary.trim();
      summaryEl.classList.remove('ghost');
    } else {
      summaryEl.textContent = '在这里写下你的学习情况概述，例如绩点趋势、专业排名、擅长的方向，以及你独特的学习方法。';
      summaryEl.classList.add('ghost');
    }

    /* 课程 */
    const courses = a.courses.filter((c) => (c.name || '').trim() || (c.score || '').trim());
    const coursesEl = $('#coursesList');
    if (!courses.length) {
      coursesEl.innerHTML = emptyBlock(
        ICONS.book,
        '暂未填写课程成绩',
        '点击右上角「编辑」，添加你修读的课程与成绩。',
        '去填写课程',
        'request-edit'
      );
    } else {
      coursesEl.innerHTML = courses
        .map((c, i) => {
          const scoreNum = parseFloat(c.score);
          const pct = Number.isFinite(scoreNum) ? Math.min(100, Math.max(0, scoreNum)) : 0;
          return `<div class="course" style="--i:${i}">
            <div class="course__top">
              <span class="course__name">${esc((c.name || '').trim() || '未命名课程')}</span>
              <span class="course__score">${esc((c.score || '').trim() || '—')}</span>
            </div>
            <div class="course__bar"><span style="--w:${pct}%"></span></div>
            ${(c.note || '').trim() ? `<span class="course__note">${esc(c.note.trim())}</span>` : ''}
          </div>`;
        })
        .join('');
    }

    /* 荣誉 */
    const honors = a.honors.filter(
      (h) => (h.title || '').trim() || (h.date || '').trim() || (h.desc || '').trim()
    );
    const honorsEl = $('#honorsList');
    if (!honors.length) {
      honorsEl.innerHTML = emptyBlock(
        ICONS.medal,
        '暂未填写荣誉与奖项',
        '奖学金、竞赛获奖、荣誉称号…… 都值得被记录。',
        '去添加奖项',
        'request-edit'
      );
    } else {
      honorsEl.innerHTML = `<div class="honors">${honors
        .map(
          (h) => `<article class="honor">
            ${(h.date || '').trim() ? `<span class="honor__date">${esc(h.date.trim())}</span>` : ''}
            <h4 class="honor__title">${esc((h.title || '').trim() || '荣誉名称')}</h4>
            ${(h.desc || '').trim() ? `<p class="honor__desc">${esc(h.desc.trim())}</p>` : ''}
          </article>`
        )
        .join('')}</div>`;
    }
  }

  /* ------------------------------------------------------------
     渲染：综合评价
     ------------------------------------------------------------ */
  function renderEvaluation() {
    const ev = data.evaluation;
    const textEl = $('#evalText');
    if (ev.text.trim()) {
      textEl.textContent = ev.text.trim();
      textEl.classList.remove('ghost');
    } else {
      textEl.textContent =
        '这里的评价可以来自老师、同学，也可以是你对自己的总结 —— 写下你的性格、处事方式、团队角色，以及别人眼中的你。';
      textEl.classList.add('ghost');
    }

    const tags = splitTags(ev.tags);
    $('#evalTags').innerHTML = tags.length
      ? tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')
      : '<span class="tag tag--ghost">关键词待添加</span>';
  }

  /* ------------------------------------------------------------
     渲染：兴趣特长
     ------------------------------------------------------------ */
  function renderStrengths() {
    const s = data.strengths;

    const introEl = $('#strengthIntro');
    if (s.intro.trim()) {
      introEl.textContent = s.intro.trim();
      introEl.classList.remove('ghost');
    } else {
      introEl.textContent = '写写你的兴趣与特长：运动、音乐、摄影、编程、写作…… 以及你在这些事上投入的热爱。';
      introEl.classList.add('ghost');
    }

    const tags = splitTags(s.tags);
    $('#strengthTags').innerHTML = tags.length
      ? tags.map((t) => `<span class="tag tag--lg">${esc(t)}</span>`).join('')
      : '<span class="tag tag--ghost">兴趣标签待添加</span>';

    const skills = s.skills.filter((k) => (k.name || '').trim());
    const skillsEl = $('#skillsList');
    if (!skills.length) {
      skillsEl.innerHTML = emptyBlock(
        ICONS.sparkle,
        '暂未添加技能',
        '用进度条直观展示你的技能熟练度。',
        '去添加技能',
        'request-edit'
      );
    } else {
      skillsEl.innerHTML = skills
        .map((k, i) => {
          const level = Math.min(100, Math.max(0, Math.round(Number(k.level) || 0)));
          return `<div class="skill" style="--i:${i}">
            <div class="skill__top">
              <span class="skill__name">${esc(k.name.trim())}</span>
              <span class="skill__val">${level}%</span>
            </div>
            <div class="skill__bar"><span style="--w:${level}%"></span></div>
          </div>`;
        })
        .join('');
    }
  }

  /* ------------------------------------------------------------
     渲染：生活记录
     ------------------------------------------------------------ */
  function renderLife() {
    const life = data.life;

    const introEl = $('#lifeIntro');
    if (life.intro.trim()) {
      introEl.hidden = false;
      introEl.textContent = life.intro.trim();
    } else {
      introEl.hidden = true;
      introEl.textContent = '';
    }

    const entries = life.entries.filter(
      (e) => (e.title || '').trim() || (e.desc || '').trim() || (e.date || '').trim() || e.image
    );
    const grid = $('#lifeGrid');

    if (!entries.length) {
      grid.classList.add('is-empty');
      grid.innerHTML = `<div class="life-empty">${emptyBlock(
        ICONS.image,
        '这里还没有生活记录',
        '记录日常、旅行、摄影与那些闪闪发光的瞬间。这些内容只有输入编辑密码后你才能添加和修改。',
        '添加第一条记录',
        'request-edit'
      )}</div>`;
    } else {
      grid.classList.remove('is-empty');
      grid.innerHTML = entries
        .map(
          (e, i) => `<article class="life-card reveal" style="--d:${Math.min(i, 6) * 70}ms">
            <div class="life-card__media">${
              e.image
                ? `<img src="${escAttr(e.image)}" alt="${escAttr((e.title || '生活记录').trim())}" loading="lazy">`
                : `<div class="life-card__media--empty">${ICONS.image}<span>待添加图片</span></div>`
            }</div>
            <div class="life-card__body">
              ${(e.date || '').trim() ? `<span class="life-card__date">${esc(e.date.trim())}</span>` : ''}
              ${(e.title || '').trim() ? `<h3 class="life-card__title">${esc(e.title.trim())}</h3>` : ''}
              ${(e.desc || '').trim() ? `<p class="life-card__desc">${esc(e.desc.trim())}</p>` : ''}
            </div>
          </article>`
        )
        .join('');
    }
  }

  /* ------------------------------------------------------------
     渲染全部
     ------------------------------------------------------------ */
  function renderAll() {
    renderHero();
    renderStats();
    renderAcademics();
    renderEvaluation();
    renderStrengths();
    renderLife();
    observeReveals();
  }

  /* ------------------------------------------------------------
     编辑器表单
     ------------------------------------------------------------ */
  function inputField(label, path, placeholder, type) {
    return `<div class="field">
      <label>${label}</label>
      <input type="${type || 'text'}" data-path="${path}" value="${escAttr(getByPath(data, path))}" placeholder="${escAttr(placeholder || '')}">
    </div>`;
  }

  function textareaField(label, path, placeholder, rows) {
    return `<div class="field">
      <label>${label}</label>
      <textarea data-path="${path}" rows="${rows || 3}" placeholder="${escAttr(placeholder || '')}">${esc(getByPath(data, path))}</textarea>
    </div>`;
  }

  function rangeField(label, path) {
    const value = Math.min(100, Math.max(0, Math.round(Number(getByPath(data, path)) || 0)));
    return `<div class="field">
      <label>${label}</label>
      <div class="range-row">
        <input type="range" min="0" max="100" step="1" data-path="${path}" value="${value}">
        <span class="range-val">${value}%</span>
      </div>
    </div>`;
  }

  function imageField(label, path, note) {
    const value = getByPath(data, path);
    return `<div class="field">
      <label>${label}</label>
      <div class="img-edit">
        <div class="img-edit__preview">${value ? `<img src="${escAttr(value)}" alt="">` : '<span>无图片</span>'}</div>
        <div class="img-edit__actions">
          <label class="mini-btn">${ICONS.upload}<span>选择图片</span><input type="file" accept="image/*" data-image-path="${path}" hidden></label>
          ${
            value
              ? `<button type="button" class="mini-btn mini-btn--danger" data-action="remove-image" data-image-path="${path}">移除</button>`
              : ''
          }
        </div>
      </div>
      ${note ? `<p class="hint">${note}</p>` : ''}
    </div>`;
  }

  function itemHead(name, listPath, index) {
    return `<div class="edit-item__head">
      <span>${esc(name)}</span>
      <button type="button" class="icon-btn icon-btn--sm" data-action="remove-item" data-list="${listPath}" data-index="${index}" aria-label="删除此项">${ICONS.trash}</button>
    </div>`;
  }

  function addButton(text, listPath) {
    return `<button type="button" class="add-btn" data-action="add-item" data-list="${listPath}">+ ${esc(text)}</button>`;
  }

  function renderEditor() {
    const d = data;

    const coursesHTML = d.academics.courses.length
      ? d.academics.courses
          .map(
            (c, i) => `<div class="edit-item">
              ${itemHead(`课程 ${pad2(i + 1)}`, 'academics.courses', i)}
              <div class="field-row">
                ${inputField('课程名称', `academics.courses.${i}.name`, '高等数学')}
                ${inputField('成绩 / 绩点', `academics.courses.${i}.score`, '96')}
              </div>
              ${inputField('备注（可选）', `academics.courses.${i}.note`, '专业必修 · 排名前 5%')}
            </div>`
          )
          .join('')
      : '<p class="hint">还没有课程，点击下方按钮添加第一条。</p>';

    const honorsHTML = d.academics.honors.length
      ? d.academics.honors
          .map(
            (h, i) => `<div class="edit-item">
              ${itemHead(`荣誉 ${pad2(i + 1)}`, 'academics.honors', i)}
              <div class="field-row">
                ${inputField('名称', `academics.honors.${i}.title`, '国家奖学金')}
                ${inputField('时间', `academics.honors.${i}.date`, '2025.10')}
              </div>
              ${textareaField('说明（可选）', `academics.honors.${i}.desc`, '获奖理由或补充说明', 2)}
            </div>`
          )
          .join('')
      : '<p class="hint">还没有荣誉与奖项，点击下方按钮添加。</p>';

    const skillsHTML = d.strengths.skills.length
      ? d.strengths.skills
          .map(
            (k, i) => `<div class="edit-item">
              ${itemHead(`技能 ${pad2(i + 1)}`, 'strengths.skills', i)}
              ${inputField('技能名称', `strengths.skills.${i}.name`, '编程 / 摄影 / 英语…')}
              ${rangeField('熟练度', `strengths.skills.${i}.level`)}
            </div>`
          )
          .join('')
      : '<p class="hint">还没有技能，点击下方按钮添加。</p>';

    const lifeHTML = d.life.entries.length
      ? d.life.entries
          .map(
            (e, i) => `<div class="edit-item">
              ${itemHead(`记录 ${pad2(i + 1)}`, 'life.entries', i)}
              <div class="field-row">
                ${inputField('日期', `life.entries.${i}.date`, '2026.05')}
                ${inputField('标题', `life.entries.${i}.title`, '海边日落')}
              </div>
              ${textareaField('内容', `life.entries.${i}.desc`, '写几句当时的心情与故事…', 3)}
              ${imageField('配图（可选）', `life.entries.${i}.image`, '图片会压缩后保存在本地，连接云同步后也会随数据上传。')}
            </div>`
          )
          .join('')
      : '<p class="hint">还没有生活记录，点击下方按钮添加第一条。</p>';

    editorBody.innerHTML = `
      <section class="edit-group">
        <div class="edit-group__head"><h4>基本信息</h4><span>Profile</span></div>
        ${imageField('头像', 'profile.avatar', '头像会显示在首屏的圆环中，建议使用正方形图片。')}
        ${inputField('姓名', 'profile.name', '你的名字')}
        ${textareaField('一句话简介', 'profile.tagline', '例如：热爱数据与设计的计算机系学生', 2)}
        <div class="field-row">
          ${inputField('学校', 'profile.school', '某某大学')}
          ${inputField('学院', 'profile.college', '计算机学院')}
        </div>
        <div class="field-row">
          ${inputField('专业', 'profile.major', '软件工程')}
          ${inputField('年级 / 学历', 'profile.grade', '2024 级 · 本科')}
        </div>
        ${inputField('城市', 'profile.city', '杭州')}
        <div class="field-row">
          ${inputField('邮箱', 'profile.email', 'you@example.com', 'email')}
          ${inputField('电话', 'profile.phone', '138 0000 0000', 'tel')}
        </div>
        ${textareaField('座右铭', 'profile.motto', '例如：把每一件小事做到极致', 2)}
      </section>

      <section class="edit-group">
        <div class="edit-group__head"><h4>学习成绩</h4><span>Academics</span></div>
        <div class="field-row">
          ${inputField('平均绩点', 'academics.gpa', '3.82')}
          ${inputField('绩点满分', 'academics.gpaScale', '4.0')}
        </div>
        ${inputField('专业排名', 'academics.rank', '前 5% / 12 / 180')}
        ${textareaField('学习概述', 'academics.summary', '例如：连续三年专业第一，擅长算法与系统设计…', 3)}
        <div class="list-block">
          <div class="list-block__title">课程成绩</div>
          ${coursesHTML}
          ${addButton('添加课程', 'academics.courses')}
        </div>
        <div class="list-block">
          <div class="list-block__title">荣誉与奖项</div>
          ${honorsHTML}
          ${addButton('添加荣誉 / 奖项', 'academics.honors')}
        </div>
      </section>

      <section class="edit-group">
        <div class="edit-group__head"><h4>综合评价</h4><span>Evaluation</span></div>
        ${textareaField('综合评价正文', 'evaluation.text', '老师、同学或你对自己的评价…', 5)}
        ${inputField('关键词（用逗号分隔）', 'evaluation.tags', '责任心强, 团队协作, 自驱力')}
      </section>

      <section class="edit-group">
        <div class="edit-group__head"><h4>兴趣特长</h4><span>Strengths</span></div>
        ${textareaField('兴趣与特长简介', 'strengths.intro', '写写你的兴趣与特长…', 3)}
        ${inputField('兴趣标签（用逗号分隔）', 'strengths.tags', '摄影, 长跑, 吉他, 开源')}
        <div class="list-block">
          <div class="list-block__title">技能熟练度</div>
          ${skillsHTML}
          ${addButton('添加技能', 'strengths.skills')}
        </div>
      </section>

      <section class="edit-group">
        <div class="edit-group__head"><h4>生活记录</h4><span>Life &amp; Moments</span></div>
        ${textareaField('生活记录简介（可选）', 'life.intro', '例如：用镜头和文字收集日常…', 2)}
        <div class="list-block">
          <div class="list-block__title">记录列表</div>
          ${lifeHTML}
          ${addButton('添加生活记录', 'life.entries')}
        </div>
      </section>

      <p class="hint" id="cloudHint">${esc(cloudHintText())}</p>
    `;
  }

  function reopenEditorBody() {
    const top = editorBody.scrollTop;
    renderEditor();
    editorBody.scrollTop = top;
  }

  /* ------------------------------------------------------------
     编辑器开关
     ------------------------------------------------------------ */
  function openEditor() {
    editorOpen = true;
    editorEl.classList.add('open');
    editorEl.setAttribute('aria-hidden', 'false');
    editorBackdrop.classList.add('open');
    editorBackdrop.setAttribute('aria-hidden', 'false');
    document.body.classList.add('editing');
    renderEditor();
    editorBody.scrollTop = 0;
    observeReveals();
  }

  function closeEditor() {
    if (!editorOpen) return;
    saveData();
    editorOpen = false;
    editorEl.classList.remove('open');
    editorEl.setAttribute('aria-hidden', 'true');
    editorBackdrop.classList.remove('open');
    editorBackdrop.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('editing');
    observeReveals();
    if (unlocked) {
      unlocked = false;
      toast('已保存并锁定 · 下次编辑需要输入密码');
    } else {
      toast('已保存');
    }
  }

  async function requestEdit() {
    if (editorOpen) return;
    if (unlocked) {
      openEditor();
      return;
    }
    const lock = getLock();
    if (lock) {
      openLockModal('verify');
      return;
    }
    // 本机还没有编辑密码：先确认云端是否已有密码，云端密码优先，绝不重新设置覆盖
    if (!cloudSnapshot.checked) {
      toast('正在读取云端编辑密码，请稍候再点一次…');
      await refreshCloudFromServer(true);
    }
    if (getLock()) {
      openLockModal('verify');
      return;
    }
    if (cloudSnapshot.hasLock) {
      toast('无法载入云端编辑密码，请刷新页面后重试');
      refreshCloudFromServer(true);
      return;
    }
    if (cloudSnapshot.hasData) {
      openLockModal(
        'notice',
        '编辑密码尚未同步',
        '云端已有简历内容，但还没有同步编辑密码。请先在你设置过密码的电脑上刷新本站，让电脑把密码同步到云端；之后所有设备都用同一个密码编辑。'
      );
      return;
    }
    openLockModal('setup');
  }

  /* ------------------------------------------------------------
     密码弹窗
     ------------------------------------------------------------ */
  function passwordInput(label, id, placeholder, autocomplete) {
    return `<div class="field">
      <label for="${id}">${label}</label>
      <input id="${id}" type="password" autocomplete="${autocomplete || 'off'}" placeholder="${escAttr(placeholder || '')}">
    </div>`;
  }

  function openLockModal(mode, customTitle, customDesc) {
    modalMode = mode;
    const fields = $('#lockFields');
    const errEl = $('#lockError');
    const submitBtn = $('#lockSubmit');
    const cancelBtn = $('#lockCancel');
    errEl.textContent = '';
    submitBtn.hidden = false;
    submitBtn.disabled = false;
    cancelBtn.textContent = '取消';
    let submitText = '';

    if (mode === 'notice') {
      $('#lockTitle').textContent = customTitle || '编辑密码尚未同步';
      $('#lockDesc').textContent =
        customDesc ||
        '请先在你设置过密码的设备上刷新本站，让密码同步到云端。';
      fields.innerHTML = '';
      submitBtn.hidden = true;
      cancelBtn.textContent = '知道了';
    } else if (mode === 'setup') {
      $('#lockTitle').textContent = '设置编辑密码';
      $('#lockDesc').textContent =
        '第一次编辑前，请设置一个至少 4 位的编辑密码。密码会随云同步保存（只保存加盐哈希，不保存明文），之后所有设备都必须输入它才能编辑，别人无法修改你的内容。';
      fields.innerHTML =
        passwordInput('设置密码', 'lockPw1', '至少 4 位', 'new-password') +
        passwordInput('确认密码', 'lockPw2', '再输入一次', 'new-password');
      submitText = '设置并解锁';
    } else if (mode === 'verify') {
      $('#lockTitle').textContent = '输入编辑密码';
      $('#lockDesc').textContent =
        '生活记录与简历内容仅本人可修改。请输入你在电脑上设置的编辑密码，所有设备统一使用这一个密码。';
      fields.innerHTML = passwordInput('编辑密码', 'lockPw1', '输入密码', 'current-password');
      submitText = '解锁';
    } else if (mode === 'change') {
      $('#lockTitle').textContent = '修改编辑密码';
      $('#lockDesc').textContent =
        '请输入当前密码，并设置新密码。修改会同步到云端，其他设备刷新后也会改用新密码。';
      fields.innerHTML =
        passwordInput('当前密码', 'lockPw0', '当前密码', 'current-password') +
        passwordInput('新密码', 'lockPw1', '至少 4 位', 'new-password') +
        passwordInput('确认新密码', 'lockPw2', '再输入一次', 'new-password');
      submitText = '保存新密码';
    }
    submitBtn.textContent = submitText;

    lockModal.classList.add('open');
    lockModal.setAttribute('aria-hidden', 'false');
    const first = fields.querySelector('input');
    if (first) setTimeout(() => first.focus(), 80);
  }

  function closeLockModal() {
    lockModal.classList.remove('open');
    lockModal.setAttribute('aria-hidden', 'true');
    modalMode = null;
    $('#lockFields').innerHTML = '';
    $('#lockError').textContent = '';
  }

  function lockError(msg) {
    $('#lockError').textContent = msg;
    const first = $('#lockFields input');
    if (first) first.focus();
  }

  function lockCloudErrorText(err) {
    const msg = String((err && err.message) || '');
    if (msg === 'cloud-newer') return '云端简历内容有更新，请刷新页面后再修改密码。';
    if (msg === 'lock-conflict') return '云端密码已被其他设备修改，请刷新页面后重试。';
    if (msg === 'busy') return '正在同步数据，请稍后再试。';
    if (msg === 'no-token') return '修改密码需要先连接云同步。';
    return syncErrorText(err);
  }

  async function handleLockSubmit() {
    const submitBtn = $('#lockSubmit');
    if (submitBtn && submitBtn.disabled) return;
    if (modalMode === 'setup') {
      const pw1 = $('#lockPw1').value;
      const pw2 = $('#lockPw2').value;
      if (pw1.length < 4) return lockError('密码至少需要 4 位字符。');
      if (pw1 !== pw2) return lockError('两次输入的密码不一致。');
      const salt = randomSalt();
      if (!setLock({ salt, hash: hashPassword(pw1, salt) })) {
        return lockError('浏览器本地存储不可用，无法保存密码。');
      }
      unlocked = true;
      closeLockModal();
      openEditor();
      toast('密码已设置 · 现在可以编辑了');
      // 云端还没有密码时，把刚设置的密码补传上去，让所有设备统一
      const token = getCloudToken();
      if (token && !cloudSnapshot.hasLock) {
        syncMeta.dirty = true;
        saveSyncMeta();
        clearTimeout(pushTimer);
        pushTimer = null;
        updateSyncUI();
        pushCloud(token).then(() => {
          if (lastSyncError) toast('密码已设置，但云同步失败：' + lastSyncError);
        });
      } else {
        updateSyncUI();
      }
      return;
    }

    if (modalMode === 'verify') {
      const lock = getLock();
      const pw = $('#lockPw1').value;
      if (!lock || hashPassword(pw, lock.salt) !== lock.hash) {
        return lockError('密码不正确，请再试一次。');
      }
      unlocked = true;
      closeLockModal();
      openEditor();
      toast('已解锁编辑');
      return;
    }

    if (modalMode === 'change') {
      const lock = getLock();
      const oldPw = $('#lockPw0').value;
      const pw1 = $('#lockPw1').value;
      const pw2 = $('#lockPw2').value;
      if (!lock || hashPassword(oldPw, lock.salt) !== lock.hash) {
        return lockError('当前密码不正确。');
      }
      if (pw1.length < 4) return lockError('新密码至少需要 4 位字符。');
      if (pw1 !== pw2) return lockError('两次输入的新密码不一致。');
      const token = getCloudToken();
      if (!token) {
        return lockError('修改密码需要先连接云同步：请关闭此窗口，在编辑抽屉底部点「云同步」连接令牌后再试。');
      }
      const salt = randomSalt();
      const newLock = { salt, hash: hashPassword(pw1, salt) };
      const submitBtn = $('#lockSubmit');
      submitBtn.disabled = true;
      submitBtn.textContent = '正在保存…';
      try {
        await changeCloudLock(token, newLock, lock);
        if (!setLock(newLock)) {
          return lockError('新密码已写入云端，但本机保存失败，请刷新页面后重新输入新密码。');
        }
        closeLockModal();
        updateSyncUI();
        toast('编辑密码已更新，所有设备将使用新密码');
      } catch (err) {
        lockError(lockCloudErrorText(err));
      } finally {
        submitBtn.disabled = false;
        if (modalMode === 'change') submitBtn.textContent = '保存新密码';
      }
    }
  }

  /* ------------------------------------------------------------
     图片处理（压缩为 dataURL）
     ------------------------------------------------------------ */
  const supportsWebp = (() => {
    try {
      const c = document.createElement('canvas');
      return c.toDataURL('image/webp').startsWith('data:image/webp');
    } catch (err) {
      return false;
    }
  })();

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file.type || !file.type.startsWith('image/')) {
        reject(new Error('not-image'));
        return;
      }
      if (file.size > MAX_IMAGE_FILE) {
        reject(new Error('too-large'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read-failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode-failed'));
        img.onload = () => {
          try {
            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;
            const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(width, height));
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!supportsWebp) {
              ctx.fillStyle = '#0b0d16';
              ctx.fillRect(0, 0, width, height);
            }
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL(supportsWebp ? 'image/webp' : 'image/jpeg', IMAGE_QUALITY);
            resolve(dataUrl);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ------------------------------------------------------------
     数据导出 / 导入 / 清空
     ------------------------------------------------------------ */
  function exportData() {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      a.href = url;
      a.download = `个人简历数据-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast('已导出 JSON 备份');
    } catch (err) {
      toast('导出失败，请换一个浏览器再试');
    }
  }

  function handleImportFile(file) {
    if (!file) return;
    file
      .text()
      .then((text) => {
        const incoming = JSON.parse(text);
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
          throw new Error('bad-format');
        }
        data = mergeShape(DEFAULT_DATA, incoming);
        markLocalChange();
        saveData();
        renderAll();
        if (editorOpen) reopenEditorBody();
        toast('数据已导入');
      })
      .catch(() => {
        toast('导入失败：请选择由「导出数据」生成的 JSON 文件');
      });
  }

  /* ------------------------------------------------------------
     编辑操作
     ------------------------------------------------------------ */
  const LIST_FACTORIES = {
    'academics.courses': () => ({ name: '', score: '', note: '' }),
    'academics.honors': () => ({ title: '', date: '', desc: '' }),
    'strengths.skills': () => ({ name: '', level: 70 }),
    'life.entries': () => ({ date: '', title: '', desc: '', image: '' })
  };

  function handleAddItem(btn) {
    const listPath = btn.dataset.list;
    const factory = LIST_FACTORIES[listPath];
    if (!factory) return;
    const arr = getByPath(data, listPath);
    if (!Array.isArray(arr)) return;
    arr.push(factory());
    saveSoon();
    renderAll();
    reopenEditorBody();
    const idx = arr.length - 1;
    setTimeout(() => {
      const target = editorBody.querySelector(
        `[data-path="${listPath}.${idx}.name"], [data-path="${listPath}.${idx}.title"], [data-path="${listPath}.${idx}.date"]`
      );
      if (target) {
        target.focus();
        target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }, 30);
  }

  function handleRemoveItem(btn) {
    const listPath = btn.dataset.list;
    const index = Number(btn.dataset.index);
    const arr = getByPath(data, listPath);
    if (!Array.isArray(arr) || !Number.isInteger(index)) return;
    arr.splice(index, 1);
    saveSoon();
    renderAll();
    reopenEditorBody();
    toast('已删除该项');
  }

  function handleRemoveImage(btn) {
    const path = btn.dataset.imagePath;
    if (!path) return;
    setByPath(data, path, '');
    saveSoon();
    renderAll();
    reopenEditorBody();
    toast('已移除图片');
  }

  function handleReset(btn) {
    if (btn.dataset.confirm !== '1') {
      const label = btn.dataset.label || btn.textContent;
      btn.dataset.label = label;
      btn.dataset.confirm = '1';
      btn.textContent = '再次点击确认清空';
      clearTimeout(btn._resetTimer);
      btn._resetTimer = setTimeout(() => {
        btn.dataset.confirm = '';
        btn.textContent = label;
      }, 3200);
      return;
    }
    clearTimeout(btn._resetTimer);
    btn.dataset.confirm = '';
    btn.textContent = btn.dataset.label || '清空所有';
    data = clone(DEFAULT_DATA);
    markLocalChange();
    saveData();
    renderAll();
    renderEditor();
    toast('已清空全部简历内容（编辑密码保持不变）');
  }

  /* ------------------------------------------------------------
     事件绑定
     ------------------------------------------------------------ */
  function bindEvents() {
    /* 全局点击委托 */
    document.addEventListener('click', (e) => {
      const target = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!target) return;
      const action = target.dataset.action;
      if (!action) return;

      switch (action) {
        case 'request-edit':
          e.preventDefault();
          requestEdit();
          break;
        case 'toggle-nav': {
          const navEl = $('#nav');
          const opened = navEl.classList.toggle('is-open');
          target.setAttribute('aria-expanded', opened ? 'true' : 'false');
          target.setAttribute('aria-label', opened ? '关闭导航菜单' : '打开导航菜单');
          break;
        }
        case 'close-editor':
          e.preventDefault();
          closeEditor();
          break;
        case 'open-sync':
          openSyncModal();
          break;
        case 'export':
          exportData();
          break;
        case 'import':
          $('#importFile').click();
          break;
        case 'change-password':
          openLockModal('change');
          break;
        case 'reset':
          handleReset(target);
          break;
        case 'add-item':
          handleAddItem(target);
          break;
        case 'remove-item':
          handleRemoveItem(target);
          break;
        case 'remove-image':
          handleRemoveImage(target);
          break;
        default:
          break;
      }
    });

    editorBackdrop.addEventListener('click', closeEditor);

    /* 编辑器输入实时同步 */
    editorBody.addEventListener('input', (e) => {
      const t = e.target;
      const path = t.dataset && t.dataset.path;
      if (!path) return;
      const value = t.type === 'range' ? Number(t.value) : t.value;
      setByPath(data, path, value);
      if (t.type === 'range') {
        const row = t.closest('.range-row');
        const val = row ? row.querySelector('.range-val') : null;
        if (val) val.textContent = `${value}%`;
      }
      renderAll();
      saveSoon();
    });

    /* 编辑器图片选择 */
    editorBody.addEventListener('change', (e) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement)) return;
      if (t.type !== 'file' || !t.dataset.imagePath) return;
      const file = t.files && t.files[0];
      if (!file) return;
      const path = t.dataset.imagePath;
      toast('正在处理图片…');
      compressImage(file)
        .then((dataUrl) => {
          setByPath(data, path, dataUrl);
          markLocalChange();
          saveData();
          renderAll();
          reopenEditorBody();
          toast('图片已更新');
        })
        .catch((err) => {
          const msg = err && err.message === 'too-large' ? '图片太大了（超过 25MB），请压缩后再上传' : '图片处理失败，请换一张 JPG / PNG 图片试试';
          toast(msg);
        });
    });

    /* 导入文件 */
    $('#importFile').addEventListener('change', (e) => {
      const input = e.target;
      const file = input.files && input.files[0];
      input.value = '';
      handleImportFile(file);
    });

    /* 密码弹窗 */
    $('#lockSubmit').addEventListener('click', handleLockSubmit);
    $('#lockCancel').addEventListener('click', closeLockModal);
    lockModal.addEventListener('click', (e) => {
      if (e.target === lockModal) closeLockModal();
    });
    $('#lockFields').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLockSubmit();
      }
    });
    $('#lockFields').addEventListener('input', () => {
      const errEl = $('#lockError');
      if (errEl.textContent) errEl.textContent = '';
    });

    /* 云同步弹窗 */
    const syncModal = $('#syncModal');
    $('#syncConnect').addEventListener('click', connectCloud);
    $('#syncCancel').addEventListener('click', closeSyncModal);
    $('#syncNow').addEventListener('click', syncNow);
    $('#syncDisconnect').addEventListener('click', disconnectCloud);
    syncModal.addEventListener('click', (e) => {
      if (e.target === syncModal) closeSyncModal();
    });
    $('#syncToken').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        connectCloud();
      }
    });
    $('#syncToken').addEventListener('input', () => {
      const errEl = $('#syncError');
      if (errEl.textContent) errEl.textContent = '';
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const navEl = $('#nav');
      const navMenuBtn = navEl ? navEl.querySelector('.nav__menu') : null;
      if (syncModal.classList.contains('open')) {
        closeSyncModal();
      } else if (lockModal.classList.contains('open')) {
        closeLockModal();
      } else if (editorOpen) {
        closeEditor();
      } else if (navEl && navEl.classList.contains('is-open')) {
        navEl.classList.remove('is-open');
        if (navMenuBtn) {
          navMenuBtn.setAttribute('aria-expanded', 'false');
          navMenuBtn.setAttribute('aria-label', '打开导航菜单');
        }
      }
    });

    /* 点击导航链接 / 窗口放大后收起移动端菜单 */
    $('#navLinks').addEventListener('click', (e) => {
      if (!e.target.closest('a')) return;
      const navEl = $('#nav');
      navEl.classList.remove('is-open');
      const navMenuBtn = navEl.querySelector('.nav__menu');
      if (navMenuBtn) {
        navMenuBtn.setAttribute('aria-expanded', 'false');
        navMenuBtn.setAttribute('aria-label', '打开导航菜单');
      }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1020) {
        const navEl = $('#nav');
        navEl.classList.remove('is-open');
        const navMenuBtn = navEl.querySelector('.nav__menu');
        if (navMenuBtn) {
          navMenuBtn.setAttribute('aria-expanded', 'false');
          navMenuBtn.setAttribute('aria-label', '打开导航菜单');
        }
      }
    });

    window.addEventListener('beforeunload', () => {
      saveData();
    });

    /* 手机切回页面 / 电脑切回标签页时拉取云端最新内容 */
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshCloudFromServer();
    });
    window.addEventListener('focus', () => {
      refreshCloudFromServer();
    });
    window.addEventListener('online', () => {
      lastCloudCheck = 0;
      if (getCloudToken() && syncMeta.dirty) scheduleCloudPush();
      else refreshCloudFromServer();
    });
  }

  /* ------------------------------------------------------------
     星空流动背景
     ------------------------------------------------------------ */
  function initStarfield() {
    const canvas = $('#starfield');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const TAU = Math.PI * 2;
    const rand = (min, max) => min + Math.random() * (max - min);
    const BAND_ANGLE = -0.34;
    const STAR_COLORS = [
      { rgb: '255, 255, 255', core: '255, 255, 255' },
      { rgb: '168, 226, 255', core: '224, 247, 255' },
      { rgb: '191, 176, 255', core: '236, 230, 255' },
      { rgb: '255, 205, 180', core: '255, 240, 230' },
      { rgb: '150, 244, 255', core: '214, 252, 255' }
    ];
    const SHOOT_COLORS = [
      { rgb: '255, 255, 255', core: '255, 255, 255' },
      { rgb: '168, 226, 255', core: '232, 249, 255' },
      { rgb: '191, 176, 255', core: '238, 232, 255' },
      { rgb: '255, 205, 180', core: '255, 242, 232' }
    ];
    const pickStarColor = () => (Math.random() < 0.6 ? STAR_COLORS[0] : STAR_COLORS[1 + Math.floor(Math.random() * (STAR_COLORS.length - 1))]);

    const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const finePointer = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)').matches : true;
    let reduceMotion = !!(motionQuery && motionQuery.matches);

    const glowCache = new Map();
    const flareCache = new Map();

    function makeGlow(spec) {
      const size = 64;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(' + spec.core + ', 1)');
      grad.addColorStop(0.16, 'rgba(' + spec.rgb + ', 0.86)');
      grad.addColorStop(0.42, 'rgba(' + spec.rgb + ', 0.26)');
      grad.addColorStop(1, 'rgba(' + spec.rgb + ', 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    }

    function makeFlare(spec) {
      const size = 128;
      const half = size / 2;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const halo = g.createRadialGradient(half, half, 0, half, half, half);
      halo.addColorStop(0, 'rgba(' + spec.core + ', 1)');
      halo.addColorStop(0.1, 'rgba(' + spec.rgb + ', 0.72)');
      halo.addColorStop(0.32, 'rgba(' + spec.rgb + ', 0.16)');
      halo.addColorStop(1, 'rgba(' + spec.rgb + ', 0)');
      g.fillStyle = halo;
      g.fillRect(0, 0, size, size);

      g.globalCompositeOperation = 'lighter';
      const streak = (x0, y0, x1, y1, w, a) => {
        const grad = g.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, 'rgba(' + spec.rgb + ', 0)');
        grad.addColorStop(0.5, 'rgba(' + spec.core + ', ' + a + ')');
        grad.addColorStop(1, 'rgba(' + spec.rgb + ', 0)');
        g.strokeStyle = grad;
        g.lineWidth = w;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      };
      streak(4, half, size - 4, half, 1.8, 0.95);
      streak(half, 4, half, size - 4, 1.8, 0.95);
      streak(half - 36, half - 36, half + 36, half + 36, 1, 0.32);
      streak(half - 36, half + 36, half + 36, half - 36, 1, 0.32);
      return c;
    }

    function glowSprite(spec) {
      if (!glowCache.has(spec.rgb)) glowCache.set(spec.rgb, makeGlow(spec));
      return glowCache.get(spec.rgb);
    }

    function flareSprite(spec) {
      if (!flareCache.has(spec.rgb)) flareCache.set(spec.rgb, makeFlare(spec));
      return flareCache.get(spec.rgb);
    }

    function makeBandSprite() {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 320;
      const g = c.getContext('2d');
      g.globalCompositeOperation = 'lighter';
      const blobs = [
        { x: 0.5, y: 0.5, rx: 0.46, ry: 0.2, rgb: '123, 92, 255', a: 0.26 },
        { x: 0.34, y: 0.52, rx: 0.3, ry: 0.15, rgb: '79, 209, 255', a: 0.2 },
        { x: 0.66, y: 0.47, rx: 0.32, ry: 0.14, rgb: '255, 122, 182', a: 0.16 },
        { x: 0.5, y: 0.5, rx: 0.36, ry: 0.08, rgb: '255, 255, 255', a: 0.09 }
      ];
      blobs.forEach((b) => {
        const cx = c.width * b.x;
        const cy = c.height * b.y;
        const rx = c.width * b.rx;
        const ry = c.height * b.ry;
        g.save();
        g.translate(cx, cy);
        g.scale(rx / ry, 1);
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, ry);
        grad.addColorStop(0, 'rgba(' + b.rgb + ', ' + b.a + ')');
        grad.addColorStop(0.45, 'rgba(' + b.rgb + ', ' + (b.a * 0.45) + ')');
        grad.addColorStop(1, 'rgba(' + b.rgb + ', 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(0, 0, ry, 0, TAU);
        g.fill();
        g.restore();
      });
      return c;
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let stars = [];
    let bandStars = [];
    let shooters = [];
    let shooterQueue = [];
    const bandSprite = makeBandSprite();
    let rafId = null;
    let lastFrame = 0;
    let elapsed = 0;
    let nextShooterAt = 1.1;
    let resizeTimer = null;
    const pointer = { x: 0.5, y: 0.5 };
    const pointerSmooth = { x: 0.5, y: 0.5 };
    let scrollPos = 0;
    let scrollSmooth = 0;

    function buildStars() {
      stars = [];
      bandStars = [];
      const area = width * height;
      const density = Math.max(0.3, Math.min(1.35, area / (1440 * 900)));
      const scale = Math.max(0.65, Math.min(1.25, width / 1440));

      const layers = [
        { count: 240, rMin: 0.5, rMax: 1.0, aMin: 0.28, aMax: 0.62, speed: 4, twMin: 0.5, twMax: 1.4, bob: 1.4, depth: 0.012, flare: 0, parallax: 0.35 },
        { count: 90, rMin: 0.9, rMax: 1.6, aMin: 0.45, aMax: 0.88, speed: 9, twMin: 0.45, twMax: 1.2, bob: 2.4, depth: 0.03, flare: 0.18, parallax: 0.7 },
        { count: 22, rMin: 1.4, rMax: 2.2, aMin: 0.7, aMax: 1, speed: 17, twMin: 0.35, twMax: 0.85, bob: 4, depth: 0.06, flare: 0.68, parallax: 1.2 }
      ];

      layers.forEach((L) => {
        const count = Math.max(4, Math.round(L.count * density));
        for (let i = 0; i < count; i++) {
          stars.push({
            x: rand(-20, width + 20),
            y: rand(-20, height + 20),
            r: rand(L.rMin, L.rMax),
            a: rand(L.aMin, L.aMax),
            vx: -rand(0.65, 1.3) * L.speed * scale,
            vy: rand(-0.22, 0.22) * L.speed * scale,
            tw: rand(L.twMin, L.twMax),
            phase: rand(0, TAU),
            bob: rand(0.35, 0.9),
            bobAmp: rand(0.4, 1) * L.bob,
            depth: L.depth,
            parallax: L.parallax,
            color: pickStarColor(),
            flare: Math.random() < L.flare,
            rot: rand(0, TAU)
          });
        }
      });

      const bandCount = Math.round(150 * Math.max(0.45, Math.min(1.35, area / (1440 * 900))));
      for (let i = 0; i < bandCount; i++) {
        const g = (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
        bandStars.push({
          u: rand(-1, 1),
          v: g * 52,
          r: rand(0.45, 1.25),
          a: rand(0.24, 0.72),
          tw: rand(0.5, 1.5),
          phase: rand(0, TAU),
          wobble: rand(0.25, 0.7),
          wobbleAmp: rand(1.5, 7),
          color: pickStarColor()
        });
      }
    }

    function applySize() {
      const w = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
      const h = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
      if (w === width && h === height) return;
      width = w;
      height = h;
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      buildStars();
    }

    function spawnShooter() {
      const leftward = Math.random() < 0.78;
      const theta = leftward ? rand(Math.PI * 0.82, Math.PI * 0.94) : rand(Math.PI * 0.06, Math.PI * 0.18);
      const scale = Math.max(0.7, Math.min(1.25, width / 1440));
      const speed = rand(520, 920) * scale;
      shooters.push({
        x: leftward ? rand(width * 0.3, width * 1.05) : rand(-width * 0.05, width * 0.75),
        y: leftward ? rand(-height * 0.12, height * 0.45) : rand(-height * 0.12, height * 0.55),
        vx: Math.cos(theta) * speed,
        vy: Math.sin(theta) * speed,
        len: rand(130, 280) * scale,
        width: rand(1.2, 2.4),
        ttl: rand(0.85, 1.5),
        age: 0,
        color: SHOOT_COLORS[Math.random() < 0.6 ? 0 : 1 + Math.floor(Math.random() * 3)]
      });
    }

    function drawBand(t, mx, my) {
      const diag = Math.hypot(width, height);
      const cx = width * 0.54 - mx * 10;
      const cy = height * 0.4 - my * 7 - scrollSmooth * 0.025;
      const angle = BAND_ANGLE + Math.sin(t * 0.05) * 0.045;

      const bw = diag * 1.02;
      const bh = bw * (bandSprite.height / bandSprite.width);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(t * 0.23);
      ctx.drawImage(bandSprite, -bw / 2, -bh / 2, bw, bh);
      ctx.restore();

      const L = diag * 0.62;
      const flowScale = Math.max(0.7, Math.min(1.25, width / 1440));
      const flow = t * 30 * flowScale;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let i = 0; i < bandStars.length; i++) {
        const bs = bandStars[i];
        const u = ((bs.u * L + flow + L) % (2 * L) + 2 * L) % (2 * L) - L;
        const edge = Math.min(1, (L - Math.abs(u)) / (L * 0.22));
        if (edge <= 0) continue;
        const v = bs.v + Math.sin(t * bs.wobble + bs.phase) * bs.wobbleAmp;
        const x = cx + u * cos - v * sin;
        const y = cy + u * sin + v * cos;
        if (x < -24 || x > width + 24 || y < -24 || y > height + 24) continue;
        const alpha = bs.a * edge * (0.55 + 0.45 * Math.sin(t * bs.tw + bs.phase));
        if (alpha <= 0.01) continue;
        const size = bs.r * 6.4;
        ctx.globalAlpha = alpha;
        ctx.drawImage(glowSprite(bs.color), x - size / 2, y - size / 2, size, size);
      }
    }

    function drawStars(t, dt, mx, my, animate) {
      const pad = 26;
      const spanX = width + pad * 2;
      const spanY = height + pad * 2;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (animate) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
        }
        const x = (((s.x + mx * 34 * s.parallax + pad) % spanX) + spanX) % spanX - pad;
        let y = (((s.y + my * 18 * s.parallax - scrollSmooth * s.depth + pad) % spanY) + spanY) % spanY - pad;
        y += Math.sin(t * s.bob + s.phase) * s.bobAmp;
        const alpha = s.a * (0.62 + 0.38 * Math.sin(t * s.tw + s.phase));
        if (alpha <= 0.01) continue;
        if (s.flare) {
          const sp = flareSprite(s.color);
          const size = s.r * 16;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(s.rot + t * 0.08 + Math.sin(t * 0.3 + s.phase) * 0.15);
          ctx.globalAlpha = Math.min(1, alpha * 0.92);
          ctx.drawImage(sp, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          const size = s.r * 7;
          ctx.globalAlpha = alpha;
          ctx.drawImage(glowSprite(s.color), x - size / 2, y - size / 2, size, size);
        }
      }
    }

    function drawShooters(t, dt) {
      if (t >= nextShooterAt) {
        spawnShooter();
        if (Math.random() < 0.35) shooterQueue.push(t + rand(0.18, 0.4));
        nextShooterAt = t + rand(1.25, 3.1);
      }
      while (shooterQueue.length && shooterQueue[0] <= t) {
        shooterQueue.shift();
        spawnShooter();
      }
      for (let i = shooters.length - 1; i >= 0; i--) {
        const s = shooters[i];
        s.age += dt;
        if (s.age >= s.ttl) {
          shooters.splice(i, 1);
          continue;
        }
        const p = s.age / s.ttl;
        const fade = Math.min(1, p / 0.14) * Math.min(1, (1 - p) / 0.4);
        if (fade <= 0.01) continue;
        const sp = Math.hypot(s.vx, s.vy) || 1;
        const dx = s.vx / sp;
        const dy = s.vy / sp;
        const hx = s.x + s.vx * s.age;
        const hy = s.y + s.vy * s.age;
        const tailLen = s.len * Math.min(1, 0.25 + p * 1.4);
        const tx = hx - dx * tailLen;
        const ty = hy - dy * tailLen;
        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, 'rgba(' + s.color.rgb + ', 0)');
        grad.addColorStop(0.55, 'rgba(' + s.color.rgb + ', ' + (0.32 * fade) + ')');
        grad.addColorStop(1, 'rgba(' + s.color.core + ', ' + (0.95 * fade) + ')');
        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineCap = 'round';
        ctx.lineWidth = s.width;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        ctx.globalAlpha = 0.18 * fade;
        ctx.lineWidth = s.width * 4.5;
        ctx.beginPath();
        ctx.moveTo(tx + dx * tailLen * 0.35, ty + dy * tailLen * 0.35);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        const gs = s.width * 14;
        ctx.globalAlpha = fade;
        ctx.drawImage(glowSprite(s.color), hx - gs / 2, hy - gs / 2, gs, gs);
      }
    }

    function drawFrame(t, dt, animate) {
      if (!width || !height) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      const mx = pointerSmooth.x - 0.5;
      const my = pointerSmooth.y - 0.5;
      drawBand(t, mx, my);
      drawStars(t, dt, mx, my, animate);
      if (animate) drawShooters(t, dt);

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    function loop(now) {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;
      elapsed += dt;
      const smooth = 1 - Math.exp(-dt * 4);
      pointerSmooth.x += (pointer.x - pointerSmooth.x) * smooth;
      pointerSmooth.y += (pointer.y - pointerSmooth.y) * smooth;
      scrollSmooth += (scrollPos - scrollSmooth) * Math.min(1, dt * 6);
      drawFrame(elapsed, dt, true);
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function startLoop() {
      if (reduceMotion || rafId !== null || document.hidden) return;
      lastFrame = performance.now();
      rafId = requestAnimationFrame(loop);
    }

    function drawStatic() {
      scrollSmooth = scrollPos;
      drawFrame(0, 0, false);
    }

    applySize();
    scrollPos = window.scrollY || document.documentElement.scrollTop || 0;
    scrollSmooth = scrollPos;

    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        applySize();
        if (reduceMotion) drawStatic();
      }, 120);
    }, { passive: true });

    window.addEventListener('scroll', () => {
      scrollPos = window.scrollY || document.documentElement.scrollTop || 0;
    }, { passive: true });

    if (finePointer) {
      window.addEventListener('pointermove', (e) => {
        pointer.x = Math.min(1, Math.max(0, e.clientX / Math.max(1, width)));
        pointer.y = Math.min(1, Math.max(0, e.clientY / Math.max(1, height)));
      }, { passive: true });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else if (!reduceMotion) {
        lastFrame = performance.now();
        startLoop();
      }
    });

    if (motionQuery) {
      const onMotionChange = (e) => {
        reduceMotion = e.matches;
        if (reduceMotion) {
          stopLoop();
          shooters = [];
          shooterQueue = [];
          pointerSmooth.x = 0.5;
          pointerSmooth.y = 0.5;
          drawStatic();
        } else {
          lastFrame = performance.now();
          startLoop();
        }
      };
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
      else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
    }

    if (reduceMotion) {
      drawStatic();
    } else {
      startLoop();
    }
  }

  /* ------------------------------------------------------------
     动效：导航滚动、进度条、光标、预加载
     ------------------------------------------------------------ */
  function initEffects() {
    const nav = $('#nav');
    const progress = $('#scrollProgress');

    function onScroll() {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      nav.classList.toggle('scrolled', y > 30);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = `${max > 0 ? Math.min(1, Math.max(0, y / max)) * 100 : 0}%`;
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    /* 导航高亮 */
    const sectionIds = ['home', 'academics', 'evaluation', 'strengths', 'life'];
    const linkObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          $$('#navLinks a').forEach((a) => {
            a.classList.toggle('active', a.dataset.nav === entry.target.id);
          });
        });
      },
      { rootMargin: '-42% 0px -52% 0px', threshold: 0 }
    );
    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) linkObserver.observe(el);
    });

    /* 自定义光标 */
    const cursor = $('#cursor');
    const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (cursor && finePointer) {
      let tx = -100;
      let ty = -100;
      let cx = -100;
      let cy = -100;
      let rafId = null;

      function follow() {
        cx += (tx - cx) * 0.22;
        cy += (ty - cy) * 0.22;
        cursor.style.transform = `translate(${cx}px, ${cy}px)`;
        if (Math.abs(tx - cx) > 0.3 || Math.abs(ty - cy) > 0.3) {
          rafId = requestAnimationFrame(follow);
        } else {
          rafId = null;
        }
      }

      window.addEventListener('mousemove', (e) => {
        tx = e.clientX;
        ty = e.clientY;
        cursor.classList.add('visible');
        if (!rafId) rafId = requestAnimationFrame(follow);
      });

      document.addEventListener('mouseover', (e) => {
        const t = e.target;
        const interactive =
          t.closest &&
          t.closest('a, button, input, textarea, select, label, .life-card, .honor, .skill, .course, [data-action]');
        cursor.classList.toggle('cursor--active', !!interactive);
      });

      document.addEventListener('mouseleave', () => {
        cursor.classList.remove('visible');
      });
    }

    /* 预加载 */
    const preloader = $('#preloader');
    let preloaderDone = false;
    function dismissPreloader() {
      if (preloaderDone || !preloader) return;
      preloaderDone = true;
      preloader.classList.add('done');
      setTimeout(() => {
        if (preloader.parentNode) preloader.parentNode.removeChild(preloader);
      }, 900);
    }
    window.addEventListener('load', () => setTimeout(dismissPreloader, 350));
    setTimeout(dismissPreloader, 1800);
  }

  /* ------------------------------------------------------------
     启动
     ------------------------------------------------------------ */
  renderAll();
  bindEvents();
  initEffects();
  initStarfield();
  initCloudSync();
})();
