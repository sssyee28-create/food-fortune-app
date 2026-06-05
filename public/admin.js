const state = { fortunes: [], editingId: null };
const table = document.querySelector("#fortuneTable");
const editor = document.querySelector("#editor");
const form = document.querySelector("#fortuneForm");
const toast = document.querySelector("#adminToast");
const staticStorageKey = "foodFortuneStaticFortunes";

function appUrl(path) {
  return new URL(path.replace(/^\//, ""), document.baseURI);
}

async function getStaticFortunes() {
  const saved = localStorage.getItem(staticStorageKey);
  if (saved) return JSON.parse(saved);
  const response = await fetch(appUrl("data/fortunes.json"));
  const fortunes = await response.json();
  localStorage.setItem(staticStorageKey, JSON.stringify(fortunes));
  return fortunes;
}

async function staticApi(path, options) {
  const method = options.method || "GET";
  const fortunes = await getStaticFortunes();
  const id = decodeURIComponent(path.split("/api/fortunes/")[1] || "");
  if (method === "GET") return fortunes;
  if (method === "POST") {
    const item = JSON.parse(options.body);
    if (fortunes.some((fortune) => fortune.id === item.id)) throw new Error("签文编号已存在");
    fortunes.push(item);
  } else if (method === "PUT") {
    const index = fortunes.findIndex((fortune) => fortune.id === id);
    if (index < 0) throw new Error("找不到签文");
    fortunes[index] = JSON.parse(options.body);
  } else if (method === "DELETE") {
    const index = fortunes.findIndex((fortune) => fortune.id === id);
    if (index < 0) throw new Error("找不到签文");
    fortunes.splice(index, 1);
  }
  localStorage.setItem(staticStorageKey, JSON.stringify(fortunes));
  return { ok: true };
}

function notify(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove("show"), 2000);
}

async function api(path, options = {}) {
  try {
    const response = await fetch(appUrl(path), {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    });
    if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
      return response.json();
    }
  } catch {
    // GitHub Pages uses browser-local storage for the standalone admin.
  }
  return staticApi(path, options);
}

async function load() {
  state.fortunes = await api("api/fortunes?all=1");
  const levels = [...new Set(state.fortunes.map((item) => item.level))];
  document.querySelector("#levelFilter").innerHTML = `<option value="">全部签级</option>${levels.map((level) => `<option>${level}</option>`).join("")}`;
  render();
}

function render() {
  const query = document.querySelector("#searchInput").value.trim().toLowerCase();
  const level = document.querySelector("#levelFilter").value;
  const filtered = state.fortunes.filter((item) => {
    const haystack = [item.id, item.foodName, item.shortText, item.level, item.category].join(" ").toLowerCase();
    return (!query || haystack.includes(query)) && (!level || item.level === level);
  });
  table.innerHTML = filtered.map((item) => `
    <tr>
      <td class="${item.isHidden ? "secret" : ""}">${item.id}</td>
      <td><strong>${item.foodName}</strong><small>${item.shortText}</small></td>
      <td>${item.level}</td>
      <td>${item.category}</td>
      <td>${item.weight}</td>
      <td><span class="status ${item.isActive ? "" : "off"}">${item.isActive ? "已上架" : "已下架"}</span></td>
      <td><div class="table-actions">
        <button data-edit="${item.id}">编辑</button>
        <button class="delete" data-delete="${item.id}">删除</button>
      </div></td>
    </tr>
  `).join("");
  document.querySelector("#totalCount").textContent = state.fortunes.length;
  document.querySelector("#activeCount").textContent = state.fortunes.filter((item) => item.isActive).length;
  document.querySelector("#secretCount").textContent = state.fortunes.filter((item) => item.isHidden).length;
  document.querySelector("#weightCount").textContent = state.fortunes.reduce((sum, item) => sum + item.weight, 0);
  table.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => openEditor(button.dataset.edit)));
  table.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => removeFortune(button.dataset.delete)));
}

function openEditor(id = null) {
  state.editingId = id;
  form.reset();
  form.elements.isActive.checked = true;
  document.querySelector("#dialogTitle").textContent = id ? "编辑签文" : "新增签文";
  form.elements.id.disabled = Boolean(id);
  if (id) {
    const item = state.fortunes.find((fortune) => fortune.id === id);
    Object.entries(item).forEach(([key, value]) => {
      const field = form.elements[key];
      if (!field) return;
      if (field.type === "checkbox") field.checked = Boolean(value);
      else field.value = value ?? "";
    });
  }
  editor.showModal();
}

async function removeFortune(id) {
  const item = state.fortunes.find((fortune) => fortune.id === id);
  if (!confirm(`确定删除「${item.foodName}」？此操作会同时删除相关集签记录。`)) return;
  try {
    await api(`api/fortunes/${encodeURIComponent(id)}`, { method: "DELETE" });
    notify("签文已删除");
    await load();
  } catch (error) {
    notify(error.message);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.id = state.editingId || data.id;
  data.weight = Number(data.weight);
  data.isHidden = form.elements.isHidden.checked;
  data.isActive = form.elements.isActive.checked;
  try {
    await api(state.editingId ? `api/fortunes/${encodeURIComponent(state.editingId)}` : "api/fortunes", {
      method: state.editingId ? "PUT" : "POST",
      body: JSON.stringify(data),
    });
    editor.close();
    notify(state.editingId ? "签文已更新" : "签文已新增");
    await load();
  } catch (error) {
    notify(error.message);
  }
});

document.querySelector("#addFortune").addEventListener("click", () => openEditor());
document.querySelector("#searchInput").addEventListener("input", render);
document.querySelector("#levelFilter").addEventListener("change", render);

load().catch((error) => notify(error.message));
