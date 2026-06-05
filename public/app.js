const state = {
  currentFortune: null,
  cupAttempts: 0,
  positiveStreak: 0,
  confirmed: false,
  cupBusy: false,
  collection: [],
  collectionFilter: "all",
  musicEnabled: localStorage.getItem("foodFortuneMusic") !== "off",
};

const clientId = (() => {
  const stored = localStorage.getItem("foodFortuneClientId");
  if (stored) return stored;
  const id = crypto.randomUUID();
  localStorage.setItem("foodFortuneClientId", id);
  return id;
})();

const views = [...document.querySelectorAll(".view")];
const backButton = document.querySelector(".back-button");
const toast = document.querySelector("#toast");
const soundButton = document.querySelector(".sound-button");
const music = {
  context: null,
  master: null,
  timer: null,
  phraseEnd: 0,
};

const musicScales = [
  [261.63, 293.66, 329.63, 392, 440, 523.25],
  [293.66, 329.63, 369.99, 440, 493.88, 587.33],
  [329.63, 369.99, 415.3, 493.88, 554.37, 659.25],
];

function playTone(frequency, start, duration, volume, type = "sine") {
  const oscillator = music.context.createOscillator();
  const gain = music.context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(music.master);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

function scheduleMusicPhrase() {
  if (!state.musicEnabled || !music.context) return;
  const scale = musicScales[Math.floor(Math.random() * musicScales.length)];
  const beat = 0.42 + Math.random() * 0.06;
  const start = Math.max(music.context.currentTime + 0.08, music.phraseEnd);
  const melody = Array.from({ length: 16 }, (_, index) => {
    if (index % 4 === 3 && Math.random() > 0.45) return null;
    const movement = [0, 1, 2, 3, 4, 2, 1][Math.floor(Math.random() * 7)];
    return scale[movement];
  });
  melody.forEach((frequency, index) => {
    if (!frequency) return;
    const noteStart = start + index * beat;
    playTone(frequency * (Math.random() > 0.82 ? 2 : 1), noteStart, beat * 0.72, 0.045, "triangle");
    if (index % 4 === 0) {
      playTone(scale[0] / 2, noteStart, beat * 2.8, 0.025, "sine");
      playTone(scale[2] / 2, noteStart, beat * 2.5, 0.016, "sine");
    }
  });
  music.phraseEnd = start + melody.length * beat;
  clearTimeout(music.timer);
  music.timer = setTimeout(scheduleMusicPhrase, Math.max(1000, (music.phraseEnd - music.context.currentTime - 0.8) * 1000));
}

async function startMusic() {
  if (!state.musicEnabled) return;
  if (!music.context) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      soundButton.classList.add("muted");
      return;
    }
    music.context = new AudioContextClass();
    music.master = music.context.createGain();
    music.master.gain.value = 0.32;
    music.master.connect(music.context.destination);
  }
  if (music.context.state === "suspended") await music.context.resume();
  soundButton.classList.add("playing");
  soundButton.classList.remove("muted");
  soundButton.setAttribute("aria-pressed", "true");
  if (!music.timer) scheduleMusicPhrase();
}

function stopMusic() {
  clearTimeout(music.timer);
  music.timer = null;
  soundButton.classList.remove("playing");
  soundButton.classList.add("muted");
  soundButton.setAttribute("aria-pressed", "false");
  if (music.context?.state === "running") music.context.suspend();
}

function toggleMusic() {
  state.musicEnabled = !state.musicEnabled;
  localStorage.setItem("foodFortuneMusic", state.musicEnabled ? "on" : "off");
  if (state.musicEnabled) {
    startMusic();
    showToast("轻快食签音乐已开启");
  } else {
    stopMusic();
    showToast("背景音乐已关闭");
  }
}

const spritePositions = [
  ["0%", "0%"], ["33.333%", "0%"], ["66.666%", "0%"], ["100%", "0%"],
  ["0%", "33.333%"], ["33.333%", "33.333%"], ["66.666%", "33.333%"], ["100%", "33.333%"],
  ["0%", "66.666%"], ["33.333%", "66.666%"], ["66.666%", "66.666%"], ["100%", "66.666%"],
  ["0%", "100%"], ["33.333%", "100%"], ["66.666%", "100%"], ["100%", "100%"],
];

function appUrl(path) {
  return new URL(path.replace(/^\//, ""), document.baseURI);
}

async function loadStaticFortunes() {
  const saved = localStorage.getItem("foodFortuneStaticFortunes");
  if (saved) return JSON.parse(saved);
  const response = await fetch(appUrl("data/fortunes.json"));
  return response.json();
}

async function apiRequest(path, options = {}) {
  try {
    const response = await fetch(appUrl(path), options);
    if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
      return response.json();
    }
  } catch {
    // GitHub Pages has no API server; use the local static data store below.
  }

  const url = new URL(path, location.origin);
  if (url.pathname.endsWith("/api/draw")) {
    const items = (await loadStaticFortunes()).filter((item) => item.isActive);
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    let cursor = Math.random() * total;
    for (const item of items) {
      cursor -= item.weight;
      if (cursor <= 0) return item;
    }
    return items.at(-1);
  }

  if (url.pathname.endsWith("/api/collections") && (options.method || "GET") === "POST") {
    const entry = JSON.parse(options.body);
    const collections = JSON.parse(localStorage.getItem("foodFortuneCollections") || "[]");
    const fortunes = await loadStaticFortunes();
    const fortune = fortunes.find((item) => item.id === entry.fortuneId);
    const record = {
      ...fortune,
      cupAttempts: entry.cupAttempts,
      consecutivePositive: entry.consecutivePositive,
      confirmed: entry.confirmed ? 1 : 0,
      drawnAt: new Date().toISOString(),
    };
    const next = [record, ...collections.filter((item) => item.id !== entry.fortuneId)];
    localStorage.setItem("foodFortuneCollections", JSON.stringify(next));
    return { ok: true };
  }

  if (url.pathname.endsWith("/api/collections")) {
    return JSON.parse(localStorage.getItem("foodFortuneCollections") || "[]");
  }

  throw new Error("暂时无法读取资料");
}

function foodSpriteIndex(fortune) {
  const text = `${fortune?.foodName || ""} ${fortune?.category || ""}`;
  if (/龙虾|螃蟹|海鲜/.test(text)) return 1;
  if (/火锅|海底捞/.test(text)) return 2;
  if (/Omakase|寿司|日式定食|日料/.test(text)) return 3;
  if (/烤肉|烧肉|和牛/.test(text)) return 0;
  if (/KFC|炸鸡/.test(text)) return 5;
  if (/披萨/.test(text)) return 6;
  if (/麻辣烫|点心|小吃/.test(text)) return 7;
  if (/鸡饭|椰浆饭/.test(text)) return 8;
  if (/面|米线|粿条|板面|粉面/.test(text)) return 9;
  if (/炒饭|杂饭|拼好饭|饭团/.test(text)) return 10;
  if (/咖喱/.test(text)) return 11;
  if (/奶茶|霸王茶姬|饮品/.test(text)) return 12;
  if (/汤|肉骨茶/.test(text)) return 13;
  if (/粥/.test(text)) return 14;
  if (/面包|薯片|零食|泡面|便利/.test(text)) return 15;
  if (/烤|肉/.test(text)) return 4;
  return 10;
}

function applyFoodVisual(element, fortune) {
  const [x, y] = spritePositions[foodSpriteIndex(fortune)];
  element.style.setProperty("--food-x", x);
  element.style.setProperty("--food-y", y);
  element.classList.remove("has-image");
  const image = element.querySelector("img");
  if (!image) return;
  image.alt = fortune?.foodName ? `${fortune.foodName}图片` : "美食图片";
  image.removeAttribute("src");
  image.onerror = () => {
    element.classList.remove("has-image");
    image.removeAttribute("src");
  };
  if (fortune?.image) {
    image.onload = () => element.classList.add("has-image");
    image.src = fortune.image;
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function route(name, addHistory = true) {
  const target = views.find((view) => view.dataset.view === name) || views[0];
  views.forEach((view) => view.classList.toggle("active", view === target));
  document.querySelectorAll("[data-nav]").forEach((item) => {
    item.classList.toggle("active", item.dataset.nav === name || (name === "drawn" && item.dataset.nav === "shake"));
  });
  backButton.classList.toggle("hidden", name === "home");
  if (addHistory && location.hash !== `#${name}`) history.pushState({ name }, "", `#${name}`);
  if (name === "collection") loadCollection();
  window.scrollTo(0, 0);
}

function bindFortune(fortune) {
  document.querySelectorAll("[data-bind]").forEach((element) => {
    const key = element.dataset.bind;
    let value = fortune?.[key] ?? "";
    if (key === "shortFirst") value = fortune?.shortText?.[0] || "食";
    if (key === "conclusion") {
      value = state.confirmed ? fortune?.successConclusion : fortune?.failConclusion;
    }
    element.textContent = value;
  });
  document.querySelectorAll("[data-level-badge]").forEach((element) => {
    element.classList.remove("level-top", "level-good", "level-middle", "level-low", "level-hidden");
    const levelClass = {
      "上上签": "level-top",
      "上签": "level-good",
      "中签": "level-middle",
      "下签": "level-low",
      "隐藏签": "level-hidden",
    }[fortune?.level];
    if (levelClass) element.classList.add(levelClass);
  });
  document.querySelectorAll("[data-food-visual]").forEach((element) => applyFoodVisual(element, fortune));
}

async function drawFortune() {
  state.currentFortune = await apiRequest("api/draw", { method: "POST" });
  state.cupAttempts = 0;
  state.positiveStreak = 0;
  state.confirmed = false;
  bindFortune(state.currentFortune);
}

async function saveCollection() {
  if (!state.currentFortune) return;
  await apiRequest("api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId,
      fortuneId: state.currentFortune.id,
      cupAttempts: state.cupAttempts,
      consecutivePositive: state.positiveStreak,
      confirmed: state.confirmed,
    }),
  });
}

function resetCupUi() {
  document.querySelectorAll(".cup-counter span").forEach((item, index) => item.classList.toggle("active", index === 0));
  document.querySelectorAll(".positive-streak span").forEach((item) => item.classList.remove("on"));
  document.querySelector(".cup-result strong").textContent = "诚心一掷";
  document.querySelector(".cup-result span").textContent = "尚余 3 次机会";
  document.querySelector(".throw-cups").textContent = "掷杯请示";
  document.querySelector(".throw-cups").disabled = false;
  setCupFaces("front", "back");
}

function setCupFaces(leftFace, rightFace) {
  const left = document.querySelector(".moon-block.left");
  const right = document.querySelector(".moon-block.right");
  [[left, leftFace], [right, rightFace]].forEach(([block, face]) => {
    block.classList.toggle("face-front", face === "front");
    block.classList.toggle("face-back", face === "back");
    block.querySelector("b").textContent = face === "front" ? "正" : "反";
    block.querySelector("small").textContent = face === "front" ? "平面" : "凸面";
  });
}

async function beginShake() {
  const pot = document.querySelector("#shakePot");
  if (pot.classList.contains("shaking")) return;
  pot.classList.add("shaking");
  document.querySelector(".shake-status").textContent = "心念专一，签意将现…";
  const bars = [...document.querySelectorAll(".shake-progress span")];
  bars.forEach((bar, index) => setTimeout(() => bar.classList.add("on"), 260 + index * 270));
  try {
    await Promise.all([drawFortune(), new Promise((resolve) => setTimeout(resolve, 1500))]);
    document.querySelector(".shake-status").textContent = "一签落定";
    setTimeout(() => route("drawn"), 350);
  } catch (error) {
    showToast(error.message);
  } finally {
    setTimeout(() => {
      pot.classList.remove("shaking");
      bars.forEach((bar) => bar.classList.remove("on"));
    }, 1900);
  }
}

function updateCupProgress() {
  document.querySelectorAll(".cup-counter span").forEach((item, index) => {
    item.classList.toggle("active", index === Math.min(state.cupAttempts, 2));
  });
  document.querySelectorAll(".positive-streak span").forEach((item, index) => {
    item.classList.toggle("on", index < state.positiveStreak);
  });
}

async function throwCups() {
  if (state.cupBusy || state.confirmed || state.cupAttempts >= 3) return;
  state.cupBusy = true;
  const stage = document.querySelector(".cup-stage");
  const positive = Math.random() < 0.63;
  const sameFace = Math.random() > 0.5 ? "front" : "back";
  const leftFace = positive ? "front" : sameFace;
  const rightFace = positive ? "back" : sameFace;
  stage.style.setProperty("--left-end", positive ? "-34deg" : "55deg");
  stage.style.setProperty("--right-end", positive ? "146deg" : "215deg");
  stage.classList.add("throwing");
  document.querySelector(".cup-result strong").textContent = "杯落问心…";
  await new Promise((resolve) => setTimeout(resolve, 1250));
  stage.classList.remove("throwing");
  setCupFaces(leftFace, rightFace);
  state.cupAttempts += 1;
  state.positiveStreak = positive ? state.positiveStreak + 1 : 0;
  updateCupProgress();

  const resultTitle = document.querySelector(".cup-result strong");
  const resultNote = document.querySelector(".cup-result span");
  if (positive) {
    resultTitle.textContent = "圣筊";
    resultNote.textContent = state.positiveStreak === 1 ? "已得一次，还需连续一次" : "两次圣筊，食缘已定";
  } else {
    resultTitle.textContent = Math.random() > .5 ? "笑筊" : "阴筊";
    resultNote.textContent = `心意再定，尚余 ${3 - state.cupAttempts} 次机会`;
  }

  if (state.positiveStreak >= 2) {
    state.confirmed = true;
    await saveCollection();
    document.querySelector(".throw-cups").textContent = "查看完整签文";
    document.querySelector(".throw-cups").onclick = () => {
      bindFortune(state.currentFortune);
      route("detail");
    };
  } else if (state.cupAttempts >= 3) {
    await saveCollection();
    document.querySelector(".throw-cups").textContent = "查看签文启示";
    document.querySelector(".throw-cups").onclick = () => {
      bindFortune(state.currentFortune);
      route("detail");
    };
  }
  state.cupBusy = false;
}

async function loadCollection() {
  try {
    state.collection = await apiRequest(`api/collections?clientId=${encodeURIComponent(clientId)}`);
    renderCollection();
  } catch {
    showToast("集签簿暂时无法读取");
  }
}

function renderCollection() {
  const all = state.collection;
  document.querySelector("#collectionCount").textContent = all.length;
  document.querySelector("#confirmedCount").textContent = all.filter((item) => item.confirmed).length;
  document.querySelector("#hiddenCount").textContent = all.filter((item) => item.isHidden).length;
  const filtered = all.filter((item) => {
    if (state.collectionFilter === "confirmed") return item.confirmed;
    if (state.collectionFilter === "hidden") return item.isHidden;
    return true;
  });
  const list = document.querySelector("#collectionList");
  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state">还没有收集到食签。<br />诚心摇一签，让第一份食缘出现吧。</div>`;
    return;
  }
  list.innerHTML = filtered.map((item) => {
    const [x, y] = spritePositions[foodSpriteIndex(item)];
    const levelClass = {
      "上上签": "level-top",
      "上签": "level-good",
      "中签": "level-middle",
      "下签": "level-low",
      "隐藏签": "level-hidden",
    }[item.level] || "";
    return `
    <article class="collection-item" data-id="${item.id}">
      <div class="food-visual mini-food" style="--food-x:${x};--food-y:${y}">
        ${item.image ? `<img src="${item.image}" alt="${item.foodName}图片" onload="this.parentElement.classList.add('has-image')" onerror="this.remove()">` : ""}
      </div>
      <div>
        <h3>${item.foodName}</h3>
        <p>${item.id} · ${item.shortText}</p>
      </div>
      <strong class="fortune-level-badge collection-level ${levelClass}">${item.level}</strong>
    </article>
  `;
  }).join("");
  list.querySelectorAll(".collection-item").forEach((element) => {
    element.addEventListener("click", () => {
      const item = state.collection.find((entry) => entry.id === element.dataset.id);
      state.currentFortune = item;
      state.confirmed = Boolean(item.confirmed);
      state.cupAttempts = item.cupAttempts;
      state.positiveStreak = item.consecutivePositive;
      bindFortune(item);
      route("detail");
    });
  });
}

document.querySelector(".start-draw").addEventListener("click", () => {
  startMusic();
  route("shake");
});
document.querySelector("#shakePot").addEventListener("click", beginShake);
document.querySelector(".go-cups").addEventListener("click", () => {
  resetCupUi();
  document.querySelector(".throw-cups").onclick = throwCups;
  route("cups");
});
document.querySelector(".redraw").addEventListener("click", () => route("shake"));
document.querySelector(".throw-cups").onclick = throwCups;
document.querySelector(".save-and-book").addEventListener("click", async () => {
  await saveCollection();
  showToast("已收入你的集签簿");
  setTimeout(() => route("collection"), 500);
});
document.querySelector(".back-home").addEventListener("click", () => route("home"));
backButton.addEventListener("click", () => history.back());
soundButton.addEventListener("click", toggleMusic);
document.querySelectorAll("[data-nav]").forEach((item) => {
  item.addEventListener("click", (event) => {
    event.preventDefault();
    route(item.dataset.nav);
  });
});
document.querySelectorAll(".filter-row button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter-row button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    state.collectionFilter = button.dataset.filter;
    renderCollection();
  });
});

window.addEventListener("popstate", () => route(location.hash.slice(1) || "home", false));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    music.context?.suspend();
  } else if (state.musicEnabled && music.context) {
    startMusic();
  }
});
let lastMotion = 0;
window.addEventListener("devicemotion", (event) => {
  if (location.hash !== "#shake") return;
  const acceleration = event.accelerationIncludingGravity;
  if (!acceleration) return;
  const force = Math.abs(acceleration.x || 0) + Math.abs(acceleration.y || 0) + Math.abs(acceleration.z || 0);
  if (force > 32 && Date.now() - lastMotion > 1600) {
    lastMotion = Date.now();
    beginShake();
  }
});

route(location.hash.slice(1) || "home", false);
soundButton.classList.toggle("muted", !state.musicEnabled);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register(appUrl("sw.js")).catch(() => {}));
}
