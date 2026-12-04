/* Account progress is stored under auth.uid() and protected by Supabase RLS.
   The browser key is public; never put a service-role key here. */
(() => {
  const config = window.AI_PM_SYNC_CONFIG || {};
  if (!config.url && !config.publishableKey) return;
  const overlay = document.getElementById("authOverlay");
  const error = document.getElementById("authError");
  const loading = document.getElementById("authLoading");
  const form = document.getElementById("authForm");
  const submit = document.getElementById("authSubmit");
  const fields = ["checks", "quiz", "mcq", "cloze", "clozeInput", "clozeTried", "videos", "videoNotes", "notes", "blockers"];
  const empty = () => Object.fromEntries(fields.map(name => [name, {}]));
  const initial = () => ({ ...empty(), active: 1 });
  const validName = /^[\p{L}\p{N}_]{2,24}$/u;
  let client, user = null, mode = "login", known = {}, dirty = {}, timer = null;
  let flushing = false, epoch = 0, serverVersion = 0, status = "连接中", ready = false;

  function showError(message) { error.textContent = message; }
  function setStatus(message) { status = message; window.appSync.renderAccount(); }
  function setMode(next) {
    mode = next;
    document.getElementById("loginTab").classList.toggle("active", mode === "login");
    document.getElementById("registerTab").classList.toggle("active", mode === "register");
    document.getElementById("confirmWrap").hidden = mode !== "register";
    document.getElementById("authConfirm").required = mode === "register";
    document.getElementById("authPassword").autocomplete = mode === "register" ? "new-password" : "current-password";
    document.getElementById("recoveryWarning").hidden = mode !== "register";
    submit.textContent = mode === "register" ? "注册并开始学习" : "登录并同步";
    showError("");
  }
  function gate(message = "") {
    overlay.hidden = false;
    form.hidden = false;
    loading.hidden = true;
    showError(message);
    document.getElementById("accountBtn").hidden = true;
  }
  function currentMap() {
    const out = { active: state.active };
    for (const field of fields) {
      for (const [key, value] of Object.entries(state[field] || {})) {
        out[field + ":" + key] = value;
      }
    }
    return out;
  }
  function applyMap(map) {
    const next = initial();
    for (const [key, value] of Object.entries(map)) {
      if (key === "active") {
        if (Number.isInteger(value) && value >= 1 && value <= 15) next.active = value;
        continue;
      }
      const colon = key.indexOf(":");
      const field = key.slice(0, colon);
      if (colon > 0 && fields.includes(field)) next[field][key.slice(colon + 1)] = value;
    }
    state = next;
    render();
  }
  function cacheKey() { return "ai-pm-sync-v1:" + user.id; }
  function pendingKey() { return "ai-pm-pending-v1:" + user.id; }
  function readJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (_) { return fallback; }
  }
  function persist() {
    if (!user) return;
    try {
      localStorage.setItem(cacheKey(), JSON.stringify(currentMap()));
      localStorage.setItem(pendingKey(), JSON.stringify(dirty));
    } catch (_) { setStatus("本机存储不可用，请保持联网"); }
  }
  function clearUser() {
    if (timer) clearTimeout(timer);
    timer = null;
    epoch++;
    serverVersion++;
    user = null;
    known = {};
    dirty = {};
    ready = false;
    state = initial();
    render();
    gate();
  }
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void flush(); }, 450);
  }
  async function flush() {
    if (!user || !ready || flushing || !Object.keys(dirty).length) return;
    const id = user.id, run = epoch, batch = { ...dirty };
    flushing = true;
    setStatus("同步中");
    const rows = Object.entries(batch).map(([item_key, item_value]) => ({
      user_id: id, item_key, item_value
    }));
    try {
      const { error: writeError } = await client.from("learning_progress")
        .upsert(rows, { onConflict: "user_id,item_key" });
      if (writeError) throw writeError;
      if (run !== epoch || !user || user.id !== id) return;
      serverVersion++;
      for (const [key, value] of Object.entries(batch)) {
        known[key] = value;
        if (JSON.stringify(dirty[key]) === JSON.stringify(value)) delete dirty[key];
      }
      persist();
      setStatus(Object.keys(dirty).length ? "待同步" : "已同步");
    } catch (e) {
      if (run === epoch) setStatus("同步失败，请检查网络");
    } finally {
      flushing = false;
      if (run === epoch && Object.keys(dirty).length && navigator.onLine && status !== "同步失败，请检查网络") schedule();
    }
  }
  async function refresh() {
    if (!user || !ready) return;
    const id = user.id, run = epoch, version = serverVersion;
    const { data, error: readError } = await client.from("learning_progress")
      .select("item_key,item_value").eq("user_id", id);
    if (readError || run !== epoch || version !== serverVersion || !user || user.id !== id) {
      if (readError && run === epoch) setStatus("读取失败，请检查网络");
      return;
    }
    const remote = Object.fromEntries(data.map(row => [row.item_key, row.item_value]));
    const merged = { ...remote, ...dirty };
    known = remote;
    applyMap(merged);
    persist();
    setStatus(Object.keys(dirty).length ? "待同步" : "已同步");
    if (Object.keys(dirty).length) schedule();
  }
  async function activate(nextUser) {
    if (!nextUser || !nextUser.id) return;
    if (user?.id === nextUser.id && ready) return;
    clearUser();
    user = nextUser;
    const run = epoch;
    overlay.hidden = false;
    form.hidden = true;
    loading.hidden = false;
    document.getElementById("accountBtn").hidden = false;
    setStatus("读取中");
    const cached = readJSON(cacheKey(), {});
    dirty = readJSON(pendingKey(), {});
    const { data, error: readError } = await client.from("learning_progress")
      .select("item_key,item_value").eq("user_id", user.id);
    if (run !== epoch || user?.id !== nextUser.id) return;
    if (readError) {
      // A verified session may use its own cache while temporarily offline.
      if (!Object.keys(cached).length) {
        gate("无法读取账号进度：" + readError.message);
        return;
      }
      known = {};
      applyMap({ ...cached, ...dirty });
      setStatus("离线，待同步");
    } else {
      known = Object.fromEntries(data.map(row => [row.item_key, row.item_value]));
      applyMap({ ...known, ...dirty });
      setStatus(Object.keys(dirty).length ? "待同步" : "已同步");
    }
    ready = true;
    persist();
    overlay.hidden = true;
    document.getElementById("syncFooter").textContent = "学习进度按账号同步 · 09:00 学习包是每日学习入口，页面不会自动推送新内容";
    if (Object.keys(dirty).length) schedule();
  }
  async function emailFor(name) {
    const bytes = new TextEncoder().encode("ai-pm-15day-username-v1:" + name);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") + "@users.invalid";
  }
  function displayName() {
    return user?.user_metadata?.username || "我的账号";
  }
  window.appSync = {
    configured: true,
    onChange() {
      if (!user || !ready) return;
      const map = currentMap();
      for (const [key, value] of Object.entries(map)) {
        if (JSON.stringify(known[key]) === JSON.stringify(value)) delete dirty[key];
        else dirty[key] = value;
      }
      persist();
      setStatus("待同步");
      schedule();
    },
    renderAccount() {
      const panel = document.getElementById("accountPanel");
      if (!panel) return;
      if (!user) { panel.innerHTML = ""; return; }
      panel.className = "account-panel";
      panel.innerHTML = "<strong></strong><p></p><button type=\"button\" id=\"signOutBtn\">退出账号</button>" +
        (localStorage.getItem(KEY) ? " <button type=\"button\" id=\"importBtn\">导入此设备旧进度</button>" : "");
      panel.querySelector("strong").textContent = "👤 " + displayName();
      panel.querySelector("p").textContent = "云端进度：" + status;
      panel.querySelector("#signOutBtn").onclick = async () => {
        if (Object.keys(dirty).length) {
          await flush();
          if (Object.keys(dirty).length && !confirm("仍有进度未同步。退出后请重新登录此账号并联网同步，确定退出？")) return;
        }
        const oldId = user.id;
        const { error: signOutError } = await client.auth.signOut();
        if (signOutError) { setStatus("退出失败"); return; }
        try { localStorage.removeItem("ai-pm-sync-v1:" + oldId); } catch (_) {}
        clearUser();
      };
      const importBtn = panel.querySelector("#importBtn");
      if (importBtn) importBtn.onclick = () => {
        const old = readJSON(KEY, {});
        if (!confirm("将此设备的旧学习进度导入当前账号“" + displayName() + "”？请先核对账号。")) return;
        for (const field of fields) state[field] = { ...state[field], ...(old[field] || {}) };
        if (Number.isInteger(old.active) && old.active >= 1 && old.active <= 15) state.active = old.active;
        this.onChange();
        try { localStorage.removeItem(KEY); } catch (_) {}
        render();
        toast("已导入，等待云端同步");
      };
    }
  };
  document.getElementById("accountBtn").onclick = () => {
    document.getElementById("accountPanel").scrollIntoView({ behavior: "smooth", block: "center" });
  };
  document.getElementById("loginTab").onclick = () => setMode("login");
  document.getElementById("registerTab").onclick = () => setMode("register");
  form.onsubmit = async event => {
    event.preventDefault();
    if (!client) return;
    const name = document.getElementById("authUsername").value.normalize("NFKC").trim().toLowerCase();
    const password = document.getElementById("authPassword").value;
    if (!validName.test(name)) { showError("用户名需为 2–24 个字母、数字、汉字或下划线。"); return; }
    if (password.length < 10) { showError("密码至少 10 位。"); return; }
    if (mode === "register" && password !== document.getElementById("authConfirm").value) {
      showError("两次输入的密码不一致。"); return;
    }
    submit.disabled = true;
    showError("");
    try {
      const email = await emailFor(name);
      const result = mode === "register"
        ? await client.auth.signUp({ email, password, options: { data: { username: name } } })
        : await client.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (!result.data.session) throw new Error("注册后未获得登录会话。请确认 Supabase 已关闭邮箱确认。");
      await activate(result.data.user);
    } catch (e) {
      showError(mode === "login" ? "登录失败，请检查用户名和密码。" : "注册失败：" + e.message);
    } finally { submit.disabled = false; }
  };
  async function init() {
    gate();
    render();
    if (!config.url || !config.publishableKey || !window.createSupabaseClient) {
      gate("账号服务尚未配置完成，请稍后再试。");
      return;
    }
    try {
      client = window.createSupabaseClient(config.url, config.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "ai-pm-auth-v1" }
      });
      client.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT") clearUser();
        else if (event === "SIGNED_IN" && session?.user) void activate(session.user);
      });
      const { data, error: authError } = await client.auth.getUser();
      if (authError || !data?.user) gate();
      else await activate(data.user);
    } catch (_) { gate("账号服务连接失败，请刷新页面重试。"); }
  }
  window.addEventListener("online", () => { if (user && ready) void refresh().then(flush); });
  window.addEventListener("focus", () => { if (user && ready) void refresh(); });
  setInterval(() => { if (user && ready && document.visibilityState === "visible") void refresh(); }, 30000);
  void init();
})();
