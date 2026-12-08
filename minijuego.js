import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  updateDoc,
  arrayUnion
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCUiQaampVsnUryYS9BamEQ761vFJPDyp4",
  authDomain: "poor-point.firebaseapp.com",
  projectId: "poor-point",
  storageBucket: "poor-point.firebasestorage.app",
  messagingSenderId: "159292993963",
  appId: "1:159292993963:web:7566a4ac37a15ee94122ee",
  measurementId: "G-HCDKSLNR33"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

const NORMAL_PLAY_COST = 5;
const SCORES_KEY = "hub_minijuegos_scores_v1";
const TEST_POINTS_KEY = "hub_minijuegos_test_points_v1";
const REWARDS_KEY = "hub_minijuegos_rewards_v1";
const DEFAULT_TEST_POINTS = 59;
const FREEFIRE_LOOKUP_URL = "";

const authCard = document.getElementById("authCard");
const googleLoginBtn = document.getElementById("googleLoginBtn");
const testSessionBtn = document.getElementById("testSessionBtn");
const authErrorMsg = document.getElementById("authErrorMsg");
const playPointsPill = document.getElementById("playPointsPill");
const sessionStatus = document.getElementById("sessionStatus");
const logoutBtn = document.getElementById("logoutBtn");

const catalogView = document.getElementById("catalogView");
const arenaView = document.getElementById("arenaView");
const gameMount = document.getElementById("gameMount");
const activeGameTitle = document.getElementById("activeGameTitle");
const backToMenuBtn = document.getElementById("backToMenuBtn");
const restartGameBtn = document.getElementById("restartGameBtn");

let scoresMap = {};
try {
  scoresMap = JSON.parse(localStorage.getItem(SCORES_KEY) || "{}") || {};
} catch {
  scoresMap = {};
}

let session = {
  loggedIn: false,
  uid: "",
  firestoreDocPath: "",
  username: "",
  isTest: false,
  bestScore: 0,
  points: 0
};

let onPointsChangedListeners = [];

function notifyPointsChanged() {
  for (const fn of onPointsChangedListeners) {
    fn(session.points);
  }
}

function getBestForKey(key) {
  return Number(scoresMap[key]) || 0;
}

function saveBestForKey(key, pts) {
  const prev = getBestForKey(key);
  if (pts > prev) {
    scoresMap[key] = pts;
    localStorage.setItem(SCORES_KEY, JSON.stringify(scoresMap));
  }
  return Math.max(prev, pts);
}

function getTestPoints() {
  const raw = localStorage.getItem(TEST_POINTS_KEY);
  if (raw === null) {
    localStorage.setItem(TEST_POINTS_KEY, String(DEFAULT_TEST_POINTS));
    return DEFAULT_TEST_POINTS;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : DEFAULT_TEST_POINTS;
}

function setTestPoints(val) {
  const next = Math.max(0, Math.floor(val));
  localStorage.setItem(TEST_POINTS_KEY, String(next));
  if (session.loggedIn && session.isTest) {
    session.points = next;
    syncPointsUi();
    notifyPointsChanged();
  }
}

async function fetchFirestoreUserPoints(uid) {
  const userDocRef = doc(db, "artifacts", "poor-point", "users", uid);
  const snap = await getDoc(userDocRef);
  if (!snap.exists()) {
    return { exists: false, points: 0 };
  }
  const data = snap.data() || {};
  const pts = Number(data.points);
  return {
    exists: true,
    points: Number.isFinite(pts) ? Math.max(0, Math.floor(pts)) : 0
  };
}

async function updateFirestoreUserPoints(uid, nextPoints) {
  const clamped = Math.max(0, Math.floor(nextPoints));
  const userDocRef = doc(db, "artifacts", "poor-point", "users", uid);
  await updateDoc(userDocRef, { points: clamped });
  return clamped;
}

async function saveRewardSelection(claimData) {
  const record = {
    ...claimData,
    userUid: session.uid || "unknown",
    userName: session.username || "Jugador",
    mode: session.isTest ? "prueba" : "normal",
    createdAt: new Date().toISOString()
  };

  let existing = [];
  try {
    existing = JSON.parse(localStorage.getItem(REWARDS_KEY) || "[]") || [];
  } catch {
    existing = [];
  }
  existing.push(record);
  localStorage.setItem(REWARDS_KEY, JSON.stringify(existing));

  if (session.loggedIn && !session.isTest && session.uid) {
    const userDocRef = doc(db, "artifacts", "poor-point", "users", session.uid);
    await updateDoc(userDocRef, {
      reward_claims: arrayUnion(record)
    });
  }

  return record;
}

async function verifyFreeFireNickname(ffId) {
  const cleanId = String(ffId || "").trim();
  if (!/^\d{5,13}$/.test(cleanId)) {
    return { verified: false, nickname: "", reason: "invalid_format" };
  }

  try {
    const playerDocRef = doc(db, "players_db", cleanId);
    const snap = await getDoc(playerDocRef);
    if (snap.exists()) {
      const data = snap.data() || {};
      const nick = String(data.name || data.nickname || data.nombre || data.username || "").trim();
      if (nick) {
        return { verified: true, nickname: nick, reason: "players_db" };
      }
    }
  } catch (err) {
    console.warn("No se pudo consultar players_db en Firestore:", err);
  }

  if (FREEFIRE_LOOKUP_URL) {
    try {
      const separator = FREEFIRE_LOOKUP_URL.includes("?") ? "&" : "?";
      const resp = await fetch(`${FREEFIRE_LOOKUP_URL}${separator}id=${encodeURIComponent(cleanId)}`);
      if (resp.ok) {
        const data = await resp.json();
        const nick = String(data?.nickname || data?.name || data?.username || "").trim();
        if (nick) {
          return { verified: true, nickname: nick, reason: "ok" };
        }
      }
      return { verified: false, nickname: "", reason: "not_found" };
    } catch {
      return { verified: false, nickname: "", reason: "lookup_error" };
    }
  }

  return { verified: false, nickname: "", reason: "pending_verification" };
}

async function chargeNormalPlayCost(customCost = NORMAL_PLAY_COST) {
  const cost = Math.max(0, Math.floor(Number(customCost) || 0));
  if (cost === 0) return true;
  if (!session.loggedIn) return false;
  if (session.isTest) return true;

  if (session.points < cost) {
    setAuthError(`Necesitas al menos ${cost} points para jugar normal (tienes ${session.points}).`);
    syncPointsUi();
    return false;
  }

  const nextPoints = session.points - cost;
  try {
    const saved = await updateFirestoreUserPoints(session.uid, nextPoints);
    session.points = saved;
    syncPointsUi();
    notifyPointsChanged();
    return true;
  } catch (err) {
    setAuthError(`No se pudieron descontar los ${cost} points: ${err?.code || err?.message || "error"}`);
    return false;
  }
}

const GAMES = [];
let currentGame = null;

function syncPointsUi() {
  const pts = session.loggedIn ? session.points : 0;
  if (playPointsPill) {
    playPointsPill.textContent = `Points: ${pts}`;
    playPointsPill.classList.toggle("empty", session.loggedIn && !session.isTest && pts < NORMAL_PLAY_COST);
  }

  if (catalogView) {
    for (const btn of catalogView.querySelectorAll("[data-game-id]")) {
      const gameObj = GAMES.find((g) => g.id === btn.dataset.gameId);
      const cost = gameObj ? (gameObj.entryCost ?? NORMAL_PLAY_COST) : NORMAL_PLAY_COST;

      if (cost === 0) {
        btn.disabled = false;
        btn.textContent = "Entrar";
        continue;
      }

      const notEnoughForNormal = session.loggedIn && !session.isTest && session.points < cost;
      btn.disabled = notEnoughForNormal;
      btn.textContent = session.isTest
        ? "Jugar (Prueba)"
        : notEnoughForNormal
        ? `Faltan points (req. ${cost})`
        : `Jugar (-${cost} pts)`;
    }
  }
}

function setAuthError(msg) {
  if (!authErrorMsg) return;
  if (!msg) {
    authErrorMsg.textContent = "";
    authErrorMsg.classList.add("hidden");
    return;
  }
  authErrorMsg.textContent = msg;
  authErrorMsg.classList.remove("hidden");
}

function syncSessionUi() {
  if (!session.loggedIn) {
    if (sessionStatus) {
      sessionStatus.textContent = "Sin sesión";
      sessionStatus.classList.remove("test-mode");
    }
    logoutBtn?.classList.add("hidden");
    authCard?.classList.remove("hidden");
    catalogView?.classList.add("hidden");
    closeGame();
    syncPointsUi();
    return;
  }

  if (sessionStatus) {
    sessionStatus.textContent = session.isTest
      ? `Prueba: ${session.username} • Récord: ${session.bestScore}`
      : `Google: ${session.username} • Récord: ${session.bestScore}`;
    sessionStatus.classList.toggle("test-mode", session.isTest);
  }
  logoutBtn?.classList.remove("hidden");
  authCard?.classList.add("hidden");
  setAuthError("");
  syncPointsUi();

  if (!currentGame) {
    catalogView?.classList.remove("hidden");
  }
}

function activateTestSession() {
  const key = "test_jugador_prueba";
  const pts = getTestPoints();
  session = {
    loggedIn: true,
    uid: key,
    firestoreDocPath: "",
    username: "Jugador Prueba",
    isTest: true,
    bestScore: getBestForKey(key),
    points: pts
  };
  syncSessionUi();
  notifyPointsChanged();
}

async function activateGoogleUser(user) {
  const localBestKey = `google_${user.uid}`;
  const docPath = `artifacts/poor-point/users/${user.uid}`;
  let pts = 0;

  try {
    const res = await fetchFirestoreUserPoints(user.uid);
    pts = res.points;
    if (!res.exists) {
      setAuthError(`Aviso: no existe documento en ${docPath} (Points: 0).`);
    }
  } catch (err) {
    setAuthError(`Error leyendo points en Firestore: ${err?.code || err?.message || "error"}`);
  }

  session = {
    loggedIn: true,
    uid: user.uid,
    firestoreDocPath: docPath,
    username: user.displayName || user.email || "Usuario Google",
    isTest: false,
    bestScore: getBestForKey(localBestKey),
    points: pts
  };
  syncSessionUi();
  notifyPointsChanged();
}

function clearSessionUi() {
  closeGame();
  session = {
    loggedIn: false,
    uid: "",
    firestoreDocPath: "",
    username: "",
    isTest: false,
    bestScore: 0,
    points: 0
  };
  syncSessionUi();
  notifyPointsChanged();
}

function recordScore(pts) {
  if (!session.loggedIn || !session.uid) return;
  const key = session.isTest ? "test_jugador_prueba" : `google_${session.uid}`;
  const best = saveBestForKey(key, pts);
  if (best !== session.bestScore) {
    session.bestScore = best;
    syncSessionUi();
  }
}

googleLoginBtn?.addEventListener("click", async () => {
  setAuthError("");
  googleLoginBtn.disabled = true;
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    setAuthError(`No se pudo iniciar sesión con Google: ${err?.code || err?.message || "error"}`);
  } finally {
    googleLoginBtn.disabled = false;
  }
});

testSessionBtn?.addEventListener("click", async () => {
  setAuthError("");
  if (auth.currentUser) {
    try {
      await signOut(auth);
    } catch {
      // ignorar
    }
  }
  activateTestSession();
});

logoutBtn?.addEventListener("click", async () => {
  setAuthError("");
  if (auth.currentUser) {
    try {
      await signOut(auth);
    } catch {
      // ignorar
    }
  }
  clearSessionUi();
});

onAuthStateChanged(auth, async (user) => {
  if (user) {
    await activateGoogleUser(user);
  } else if (!session.isTest) {
    clearSessionUi();
  }
});

function renderCatalog() {
  if (!catalogView) return;
  catalogView.innerHTML = "";

  for (const game of GAMES) {
    const card = document.createElement("article");
    card.className = "game-card";
    card.innerHTML = `
      <div>
        <span class="game-badge">${game.tag || "Minijuego"}</span>
        <h2>${game.title}</h2>
        <p>${game.description}</p>
      </div>
      <button class="btn-primary" type="button" data-game-id="${game.id}">
        Jugar
      </button>
    `;

    card.querySelector("button").addEventListener("click", () => openGame(game.id, true));
    catalogView.appendChild(card);
  }

  syncPointsUi();
}

async function openGame(gameId, shouldCharge = true) {
  if (!session.loggedIn) {
    authCard?.classList.remove("hidden");
    return;
  }

  const game = GAMES.find((g) => g.id === gameId);
  if (!game) return;

  const entryCost = game.entryCost ?? NORMAL_PLAY_COST;
  if (shouldCharge && entryCost > 0) {
    const ok = await chargeNormalPlayCost(entryCost);
    if (!ok) return;
  }

  if (currentGame && typeof currentGame.unmount === "function") {
    currentGame.unmount();
  }

  currentGame = game;
  if (activeGameTitle) activeGameTitle.textContent = game.title;
  if (gameMount) gameMount.innerHTML = "";
  restartGameBtn?.classList.remove("hidden");

  catalogView?.classList.add("hidden");
  arenaView?.classList.remove("hidden");
  backToMenuBtn?.classList.remove("hidden");

  game.mount(gameMount);
}

function closeGame() {
  if (currentGame && typeof currentGame.unmount === "function") {
    currentGame.unmount();
  }
  currentGame = null;
  if (gameMount) gameMount.innerHTML = "";
  restartGameBtn?.classList.remove("hidden");

  arenaView?.classList.add("hidden");
  backToMenuBtn?.classList.add("hidden");
  if (session.loggedIn) {
    catalogView?.classList.remove("hidden");
  }
}

function restartCurrentGame() {
  if (!currentGame) return;
  const id = currentGame.id;
  openGame(id, false);
}

backToMenuBtn?.addEventListener("click", closeGame);
restartGameBtn?.addEventListener("click", restartCurrentGame);

/* ============================================================================
   JUEGO 1: COHETE ESPACIAL (10 NIVELES: 1/10 A 10/10)
   ============================================================================ */
function createSpaceRocketGame() {
  let rafId = null;
  let cleanupFn = null;

  const LEVELS = [
    { level: 1,  color: "#f97316", trim: "#fed7aa", scale: 0.85, hpPerEnemy: 24,  enemiesToClear: 5,  maxActive: 3, spawnInterval: 1.1,  speed: 85,  fireCooldown: 1.45, bulletSpeed: 205, spread: 1 },
    { level: 2,  color: "#eab308", trim: "#fef08a", scale: 0.98, hpPerEnemy: 36,  enemiesToClear: 6,  maxActive: 3, spawnInterval: 0.98, speed: 100, fireCooldown: 1.30, bulletSpeed: 225, spread: 1 },
    { level: 3,  color: "#22c55e", trim: "#bbf7d0", scale: 1.12, hpPerEnemy: 52,  enemiesToClear: 7,  maxActive: 4, spawnInterval: 0.88, speed: 115, fireCooldown: 1.15, bulletSpeed: 245, spread: 1 },
    { level: 4,  color: "#14b8a6", trim: "#99f6e4", scale: 1.26, hpPerEnemy: 75,  enemiesToClear: 8,  maxActive: 4, spawnInterval: 0.78, speed: 130, fireCooldown: 1.02, bulletSpeed: 265, spread: 1 },
    { level: 5,  color: "#3b82f6", trim: "#bfdbfe", scale: 1.42, hpPerEnemy: 105, enemiesToClear: 9,  maxActive: 4, spawnInterval: 0.70, speed: 145, fireCooldown: 0.90, bulletSpeed: 290, spread: 1 },
    { level: 6,  color: "#8b5cf6", trim: "#ddd6fe", scale: 1.58, hpPerEnemy: 145, enemiesToClear: 10, maxActive: 5, spawnInterval: 0.62, speed: 160, fireCooldown: 0.80, bulletSpeed: 315, spread: 2 },
    { level: 7,  color: "#ec4899", trim: "#fbcfe8", scale: 1.75, hpPerEnemy: 195, enemiesToClear: 11, maxActive: 5, spawnInterval: 0.54, speed: 180, fireCooldown: 0.70, bulletSpeed: 340, spread: 2 },
    { level: 8,  color: "#f43f5e", trim: "#fecdd3", scale: 1.94, hpPerEnemy: 260, enemiesToClear: 12, maxActive: 5, spawnInterval: 0.46, speed: 200, fireCooldown: 0.60, bulletSpeed: 370, spread: 2 },
    { level: 9,  color: "#e11d48", trim: "#fda4af", scale: 2.15, hpPerEnemy: 350, enemiesToClear: 14, maxActive: 6, spawnInterval: 0.38, speed: 225, fireCooldown: 0.50, bulletSpeed: 400, spread: 3 },
    { level: 10, color: "#ff003c", trim: "#fff1f2", scale: 2.40, hpPerEnemy: 560, enemiesToClear: 18, maxActive: 7, spawnInterval: 0.26, speed: 265, fireCooldown: 0.36, bulletSpeed: 460, spread: 3 }
  ];

  return {
    id: "cohete-espacial",
    title: "Cohete Espacial (10 Niveles)",
    tag: "Arcade • Auto-Disparo",
    entryCost: NORMAL_PLAY_COST,
    description:
      "Elige tu premio al iniciar, juega normal (-5 points) o prueba sin gastar points.",

    mount(container) {
      if (!container) return;
      const isTestMode = Boolean(session.isTest);
      restartGameBtn?.classList.remove("hidden");

      container.innerHTML = `
        <div class="space-game">
          ${
            isTestMode
              ? `
                <div class="dev-cheats-box">
                  <div class="dev-cheats-header">
                    <span>MODO PRUEBA (SIN GASTAR POINTS)</span>
                    <span id="gamePointsLabel">Points: ${session.points}</span>
                  </div>
                  <div class="dev-cheats-grid">
                    <button id="toggleImmunityBtn" class="cheat-btn" type="button">🛡️ Vida Infinita: OFF</button>
                    <button id="skipLevelFastBtn" class="cheat-btn skip-action" type="button">⚡ Pasar Nivel Rápido</button>
                    <button id="explodeAllBtn" class="cheat-btn danger-action" type="button">💥 Explotar Todo</button>
                    <button id="refillTestPointsBtn" class="cheat-btn refill-action" type="button">⭐ Recargar Prueba (${DEFAULT_TEST_POINTS})</button>
                  </div>
                </div>
              `
              : ""
          }

          <div class="enemy-hud">
            <div class="enemy-hud-top">
              <span id="enemyLevelLabel" class="enemy-level-badge">Enemigos: Nivel 1/10</span>
              <span id="levelTargetPill" class="level-goal-pill">Derribar: 0 / 5</span>
            </div>
            <div id="level10HpBox" class="level10-hp-box">
              <div class="enemy-hud-top">
                <span><strong>OLEADA FINAL NV 10</strong></span>
                <span id="enemyHpText">Vida Enemiga: 100%</span>
              </div>
              <div class="enemy-hp-track">
                <div id="enemyHpFill" class="enemy-hp-fill"></div>
              </div>
            </div>
          </div>

          <div class="space-canvas-wrap">
            <canvas id="spaceCanvas" width="360" height="640"></canvas>

            <div id="rewardModal" class="reward-modal">
              <div class="reward-card">
                <div class="reward-title">¿QUÉ PREMIO QUIERES?</div>
                <div class="reward-subtitle">Elige tu premio antes de comenzar a jugar</div>

                <div class="reward-options">
                  <button type="button" class="reward-option-btn selected" data-reward="free_fire">
                    <span>Free Fire</span>
                    <span>110 Diamantes</span>
                  </button>
                  <button type="button" class="reward-option-btn" data-reward="mobile_legends">
                    <span>Mobile Legends</span>
                    <span>86 Diamantes</span>
                  </button>
                  <button type="button" class="reward-option-btn" data-reward="roblox">
                    <span>Roblox</span>
                    <span>50 Robux</span>
                  </button>
                </div>

                <div id="ffFields" class="reward-form">
                  <label class="reward-field">
                    <span>ID de jugador</span>
                    <div class="reward-inline-row">
                      <input id="ffIdInput" class="reward-input" type="text" inputmode="numeric" placeholder="Ej. 10105401263" />
                      <button id="ffVerifyBtn" class="reward-verify-btn" type="button">Verificar</button>
                    </div>
                  </label>
                  <div id="ffVerifyMsg" class="reward-status-msg hidden"></div>
                </div>

                <div id="mlFields" class="reward-form hidden">
                  <label class="reward-field">
                    <span>ID</span>
                    <input id="mlIdInput" class="reward-input" type="text" inputmode="numeric" placeholder="Tu ID de Mobile Legends" />
                  </label>
                  <label class="reward-field">
                    <span>ID DE LA REGIÓN</span>
                    <input id="mlZoneInput" class="reward-input" type="text" inputmode="numeric" placeholder="Ej. 1234" />
                  </label>
                </div>

                <div id="rbFields" class="reward-form hidden">
                  <label class="reward-field">
                    <span>Correo</span>
                    <input id="rbEmailInput" class="reward-input" type="email" placeholder="tu-correo@ejemplo.com" />
                  </label>
                  <p class="reward-note">Se enviará el código de canje a tu correo.</p>
                </div>

                <div id="rewardSubmitMsg" class="reward-status-msg hidden"></div>
                <button id="claimRewardBtn" class="reward-submit-btn" type="button">
                  Elegir y Empezar a Jugar
                </button>
              </div>
            </div>
          </div>

          <div class="space-bottom-bar">
            <span>Vida: <strong id="playerHpLabel">100</strong></span>
            <span>Puntos: <strong id="spaceScoreLabel">0</strong></span>
            <span>Derribados: <strong id="levelKillsLabel">0/5</strong></span>
          </div>

          <div class="space-touch-controls">
            <button id="touchLeft" type="button">◀ Izquierda</button>
            <button id="touchRight" type="button">Derecha ▶</button>
          </div>
        </div>
      `;

      const canvas = container.querySelector("#spaceCanvas");
      const ctx = canvas.getContext("2d");
      const gamePointsLabel = container.querySelector("#gamePointsLabel");
      const toggleImmunityBtn = container.querySelector("#toggleImmunityBtn");
      const skipLevelFastBtn = container.querySelector("#skipLevelFastBtn");
      const explodeAllBtn = container.querySelector("#explodeAllBtn");
      const refillTestPointsBtn = container.querySelector("#refillTestPointsBtn");

      const enemyLevelLabel = container.querySelector("#enemyLevelLabel");
      const levelTargetPill = container.querySelector("#levelTargetPill");
      const level10HpBox = container.querySelector("#level10HpBox");
      const enemyHpText = container.querySelector("#enemyHpText");
      const enemyHpFill = container.querySelector("#enemyHpFill");
      const playerHpLabel = container.querySelector("#playerHpLabel");
      const spaceScoreLabel = container.querySelector("#spaceScoreLabel");
      const levelKillsLabel = container.querySelector("#levelKillsLabel");
      const touchLeft = container.querySelector("#touchLeft");
      const touchRight = container.querySelector("#touchRight");

      const rewardModal = container.querySelector("#rewardModal");
      const rewardOptionBtns = Array.from(container.querySelectorAll(".reward-option-btn"));
      const ffFields = container.querySelector("#ffFields");
      const mlFields = container.querySelector("#mlFields");
      const rbFields = container.querySelector("#rbFields");
      const ffIdInput = container.querySelector("#ffIdInput");
      const ffVerifyBtn = container.querySelector("#ffVerifyBtn");
      const ffVerifyMsg = container.querySelector("#ffVerifyMsg");
      const mlIdInput = container.querySelector("#mlIdInput");
      const mlZoneInput = container.querySelector("#mlZoneInput");
      const rbEmailInput = container.querySelector("#rbEmailInput");
      const rewardSubmitMsg = container.querySelector("#rewardSubmitMsg");
      const claimRewardBtn = container.querySelector("#claimRewardBtn");

      const minPlayerX = 20;
      const maxPlayerX = canvas.width - 20;
      const minPlayerY = 180;
      const maxPlayerY = canvas.height - 36;

      let levelIndex = 0;
      let score = 0;
      let killsInLevel = 0;
      let spawnedInLevel = 0;
      let spawnTimer = 0;
      let autoFireTimer = 0;
      let cooldownTimer = 0;
      let godMode = false;
      let status = "choosing_reward";
      let lastTime = performance.now();

      let selectedReward = "free_fire";
      let chosenRewardSummary = null;
      let ffVerifiedData = { checked: false, verified: false, nickname: "" };

      const player = {
        x: canvas.width / 2,
        y: canvas.height - 62,
        w: 32,
        h: 44,
        speed: 295,
        hp: 100,
        maxHp: 100,
        left: false,
        right: false,
        up: false,
        down: false
      };

      let activeTouchId = null;
      let lastTouchCanvasX = 0;
      let lastTouchCanvasY = 0;

      let playerBullets = [];
      let enemyBullets = [];
      let enemies = [];
      let explosions = [];

      function setStatusBox(el, type, text) {
        if (!el) return;
        el.classList.remove("hidden", "ok", "warn", "err");
        if (!text) {
          el.classList.add("hidden");
          el.textContent = "";
          return;
        }
        el.classList.add(type);
        el.textContent = text;
      }

      function selectRewardOption(rewardKey) {
        selectedReward = rewardKey;
        for (const btn of rewardOptionBtns) {
          btn.classList.toggle("selected", btn.dataset.reward === rewardKey);
        }
        ffFields.classList.toggle("hidden", rewardKey !== "free_fire");
        mlFields.classList.toggle("hidden", rewardKey !== "mobile_legends");
        rbFields.classList.toggle("hidden", rewardKey !== "roblox");
        setStatusBox(rewardSubmitMsg, "ok", "");
      }

      for (const btn of rewardOptionBtns) {
        btn.addEventListener("click", () => selectRewardOption(btn.dataset.reward));
      }

      ffIdInput.addEventListener("input", () => {
        ffVerifiedData = { checked: false, verified: false, nickname: "" };
        setStatusBox(ffVerifyMsg, "warn", "");
      });

      ffVerifyBtn.addEventListener("click", async () => {
        const idVal = ffIdInput.value.trim();
        if (!idVal) {
          setStatusBox(ffVerifyMsg, "err", "Ingresa el ID de Free Fire para verificar.");
          return;
        }
        ffVerifyBtn.disabled = true;
        ffVerifyBtn.textContent = "...";
        setStatusBox(ffVerifyMsg, "warn", "Verificando ID...");

        const res = await verifyFreeFireNickname(idVal);
        ffVerifyBtn.disabled = false;
        ffVerifyBtn.textContent = "Verificar";

        if (res.verified && res.nickname) {
          ffVerifiedData = { checked: true, verified: true, nickname: res.nickname };
          setStatusBox(ffVerifyMsg, "ok", `Jugador: ${res.nickname}`);
        } else {
          ffVerifiedData = { checked: true, verified: false, nickname: "" };
          setStatusBox(ffVerifyMsg, "warn", "esta cuenta esta por verificar");
        }
      });

      function startMatchAfterReward() {
        rewardModal.classList.add("hidden");
        setupLevel(0);
        status = "playing";
        lastTime = performance.now();
      }

      claimRewardBtn.addEventListener("click", async () => {
        setStatusBox(rewardSubmitMsg, "ok", "");

        if (selectedReward === "free_fire") {
          const ffId = ffIdInput.value.trim();
          if (!ffId) {
            setStatusBox(rewardSubmitMsg, "err", "Debes ingresar el ID de Free Fire.");
            return;
          }
          if (!ffVerifiedData.checked) {
            const res = await verifyFreeFireNickname(ffId);
            if (res.verified && res.nickname) {
              ffVerifiedData = { checked: true, verified: true, nickname: res.nickname };
              setStatusBox(ffVerifyMsg, "ok", `Jugador: ${res.nickname}`);
            } else {
              ffVerifiedData = { checked: true, verified: false, nickname: "" };
              setStatusBox(ffVerifyMsg, "warn", "esta cuenta esta por verificar");
            }
          }

          claimRewardBtn.disabled = true;
          try {
            const payload = {
              game: "Free Fire",
              reward: "110 Diamantes",
              playerId: ffId,
              nickname: ffVerifiedData.nickname || "",
              verificationStatus: ffVerifiedData.verified ? "verificada" : "esta cuenta esta por verificar"
            };
            await saveRewardSelection(payload);
            chosenRewardSummary = payload;
            startMatchAfterReward();
          } catch (err) {
            setStatusBox(rewardSubmitMsg, "err", `Error al guardar selección: ${err?.message || "error"}`);
          } finally {
            claimRewardBtn.disabled = false;
          }
          return;
        }

        if (selectedReward === "mobile_legends") {
          const mlId = mlIdInput.value.trim();
          const mlZone = mlZoneInput.value.trim();
          if (!mlId || !mlZone) {
            setStatusBox(rewardSubmitMsg, "err", "Completa el ID y el ID DE LA REGIÓN de Mobile Legends.");
            return;
          }

          claimRewardBtn.disabled = true;
          try {
            const payload = {
              game: "Mobile Legends",
              reward: "86 Diamantes",
              playerId: mlId,
              regionId: mlZone
            };
            await saveRewardSelection(payload);
            chosenRewardSummary = payload;
            startMatchAfterReward();
          } catch (err) {
            setStatusBox(rewardSubmitMsg, "err", `Error al guardar selección: ${err?.message || "error"}`);
          } finally {
            claimRewardBtn.disabled = false;
          }
          return;
        }

        if (selectedReward === "roblox") {
          const email = rbEmailInput.value.trim();
          if (!email || !email.includes("@")) {
            setStatusBox(rewardSubmitMsg, "err", "Ingresa un correo válido para recibir el código de canje.");
            return;
          }

          claimRewardBtn.disabled = true;
          try {
            const payload = {
              game: "Roblox",
              reward: "50 Robux",
              email,
              deliveryNote: "se enviara el codigo de canje a tu correo"
            };
            await saveRewardSelection(payload);
            chosenRewardSummary = payload;
            startMatchAfterReward();
          } catch (err) {
            setStatusBox(rewardSubmitMsg, "err", `Error al guardar selección: ${err?.message || "error"}`);
          } finally {
            claimRewardBtn.disabled = false;
          }
        }
      });

      function triggerGameOver() {
        status = "gameover";
        restartGameBtn?.classList.add("hidden");
      }

      function clampPlayerPos() {
        player.x = Math.max(minPlayerX, Math.min(maxPlayerX, player.x));
        player.y = Math.max(minPlayerY, Math.min(maxPlayerY, player.y));
      }

      function getLevelConfig() {
        return LEVELS[levelIndex];
      }

      let level10MaxHp = LEVELS[9].hpPerEnemy * LEVELS[9].enemiesToClear;
      let level10CurrentHp = level10MaxHp;

      function syncHud() {
        const cfg = getLevelConfig();
        const isLevel10 = cfg.level === 10;

        if (gamePointsLabel) {
          gamePointsLabel.textContent = `Points: ${session.points}`;
        }

        enemyLevelLabel.textContent = isLevel10
          ? "Enemigos: Nivel 10/10 (CASI IMPOSIBLE)"
          : `Enemigos: Nivel ${cfg.level}/10`;
        enemyLevelLabel.classList.toggle("extreme", isLevel10);

        levelTargetPill.textContent = `Derribar: ${killsInLevel} / ${cfg.enemiesToClear}`;
        level10HpBox.classList.toggle("active", isLevel10);

        if (isLevel10) {
          const pct = Math.max(0, Math.min(100, (level10CurrentHp / level10MaxHp) * 100));
          enemyHpFill.style.width = `${pct}%`;
          enemyHpText.textContent = `Vida Enemiga: ${Math.ceil(pct)}%`;
        }

        playerHpLabel.textContent = godMode ? "∞ (Inmune)" : Math.max(0, Math.ceil(player.hp));
        spaceScoreLabel.textContent = score;
        levelKillsLabel.textContent = `${killsInLevel}/${cfg.enemiesToClear}`;
        recordScore(score);
      }

      const handlePointsUpdate = () => {
        if (gamePointsLabel) {
          gamePointsLabel.textContent = `Points: ${session.points}`;
        }
      };
      onPointsChangedListeners.push(handlePointsUpdate);

      function applyPlayerDamage(amount) {
        if (godMode || status !== "playing") return;
        player.hp = Math.max(0, player.hp - amount);
        syncHud();
        if (player.hp <= 0) triggerGameOver();
      }

      function setupLevel(idx) {
        levelIndex = idx;
        killsInLevel = 0;
        spawnedInLevel = 0;
        spawnTimer = 0;
        enemies = [];
        enemyBullets = [];
        const cfg = getLevelConfig();
        if (cfg.level === 10) {
          level10MaxHp = cfg.hpPerEnemy * cfg.enemiesToClear;
          level10CurrentHp = level10MaxHp;
        }
        if (cfg.level < 10) {
          player.hp = Math.min(player.maxHp, player.hp + 15);
        }
        status = "playing";
        syncHud();
      }

      function startLevelCooldown() {
        enemies = [];
        enemyBullets = [];
        cooldownTimer = 5;
        status = "cooldown";
        syncHud();
      }

      function completeCurrentLevelNow() {
        if (!isTestMode || status === "choosing_reward" || status === "victory" || status === "gameover") return;
        const cfg = getLevelConfig();
        const remaining = Math.max(0, cfg.enemiesToClear - killsInLevel);
        killsInLevel = cfg.enemiesToClear;
        score += remaining * cfg.level * 25;
        enemies = [];
        enemyBullets = [];

        if (cfg.level === 10) {
          level10CurrentHp = 0;
          syncHud();
          status = "victory";
          return;
        }
        startLevelCooldown();
      }

      function explodeAllEnemyRockets() {
        if (!isTestMode || status === "choosing_reward" || status === "victory" || status === "gameover") return;
        const cfg = getLevelConfig();
        let detonatedCount = 0;

        for (const en of enemies) {
          explosions.push({
            x: en.x,
            y: en.y,
            r: Math.max(18, en.w * 0.9),
            alpha: 1,
            color: en.color
          });
          detonatedCount += 1;
        }

        enemies = [];
        enemyBullets = [];

        if (detonatedCount > 0) {
          const allowedKills = Math.min(cfg.enemiesToClear - killsInLevel, detonatedCount);
          killsInLevel += allowedKills;
          score += detonatedCount * cfg.level * 25;
          if (cfg.level === 10) {
            level10CurrentHp = Math.max(0, level10CurrentHp - detonatedCount * cfg.hpPerEnemy);
          }

          if (killsInLevel >= cfg.enemiesToClear) {
            if (cfg.level === 10) {
              level10CurrentHp = 0;
              syncHud();
              status = "victory";
              return;
            }
            startLevelCooldown();
            return;
          }
        }
        syncHud();
      }

      function spawnEnemyRocket() {
        const cfg = getLevelConfig();
        const remainingToSpawn = cfg.enemiesToClear - spawnedInLevel;
        if (remainingToSpawn <= 0 || enemies.length >= cfg.maxActive) return;

        const baseW = 20 * cfg.scale;
        const baseH = 28 * cfg.scale;
        const margin = Math.max(22, baseW * 0.75);
        const x = margin + Math.random() * Math.max(10, canvas.width - margin * 2);
        const minHoldY = baseH * 0.7 + 16;
        const maxHoldY = Math.max(minHoldY + 30, 250 - baseH * 0.4);
        const holdY = minHoldY + Math.random() * (maxHoldY - minHoldY);

        spawnedInLevel += 1;

        enemies.push({
          x,
          y: -baseH,
          holdY,
          w: baseW,
          h: baseH,
          hp: cfg.hpPerEnemy,
          maxHp: cfg.hpPerEnemy,
          vx: (Math.random() < 0.5 ? -1 : 1) * cfg.speed,
          vy: cfg.speed * 1.1,
          aimAngle: Math.PI / 2,
          fireTimer: 0.45 + Math.random() * cfg.fireCooldown,
          color: cfg.color,
          trim: cfg.trim,
          level: cfg.level
        });
      }

      function firePlayerAutoLaser() {
        const cfg = getLevelConfig();
        const bulletDmg = cfg.level >= 8 ? 24 : 18;
        playerBullets.push({
          x: player.x,
          y: player.y - player.h * 0.6,
          r: 4,
          vy: -580,
          dmg: bulletDmg
        });
      }

      function fireAimedEnemyShot(enemy) {
        const cfg = getLevelConfig();
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        const baseAngle = Math.atan2(dx, Math.max(1, dy));
        const offsets = cfg.spread === 1 ? [0] : cfg.spread === 2 ? [-0.13, 0.13] : [-0.22, 0, 0.22];

        for (const off of offsets) {
          const ang = baseAngle + off;
          enemyBullets.push({
            x: enemy.x,
            y: enemy.y + enemy.h * 0.35,
            r: cfg.level === 10 ? 5.2 : 4,
            vx: Math.sin(ang) * cfg.bulletSpeed,
            vy: Math.cos(ang) * cfg.bulletSpeed,
            dmg: cfg.level === 10 ? 20 : 9 + cfg.level * 1.4
          });
        }
      }

      function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
        return (
          ax - aw / 2 < bx + bw / 2 &&
          ax + aw / 2 > bx - bw / 2 &&
          ay - ah / 2 < by + bh / 2 &&
          ay + ah / 2 > by - bh / 2
        );
      }

      function drawPlayerRocket() {
        ctx.save();
        ctx.translate(player.x, player.y);

        if (godMode) {
          ctx.strokeStyle = "rgba(74, 222, 128, 0.65)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 28, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.moveTo(-5.5, player.h * 0.5);
        ctx.lineTo(0, player.h * 0.5 + 10 + Math.random() * 6);
        ctx.lineTo(5.5, player.h * 0.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#0284c7";
        ctx.beginPath();
        ctx.moveTo(-player.w * 0.45, player.h * 0.45);
        ctx.lineTo(-player.w * 0.15, 0);
        ctx.lineTo(-player.w * 0.15, player.h * 0.45);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(player.w * 0.45, player.h * 0.45);
        ctx.lineTo(player.w * 0.15, 0);
        ctx.lineTo(player.w * 0.15, player.h * 0.45);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.moveTo(0, -player.h * 0.55);
        ctx.quadraticCurveTo(player.w * 0.36, -player.h * 0.1, player.w * 0.25, player.h * 0.48);
        ctx.lineTo(-player.w * 0.25, player.h * 0.48);
        ctx.quadraticCurveTo(-player.w * 0.36, -player.h * 0.1, 0, -player.h * 0.55);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = godMode ? "#4ade80" : "#38bdf8";
        ctx.beginPath();
        ctx.arc(0, -player.h * 0.12, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      function drawEnemyRocket(en) {
        ctx.save();
        ctx.translate(en.x, en.y);

        if (en.level < 10) {
          const barW = Math.max(24, en.w);
          const barH = 4.5;
          const barX = -barW / 2;
          const barY = -en.h * 0.55 - 10;
          const ratio = Math.max(0, Math.min(1, en.hp / en.maxHp));

          ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
          ctx.fillRect(barX, barY, barW, barH);

          ctx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
          ctx.fillRect(barX, barY, barW * ratio, barH);
        }

        ctx.rotate(en.aimAngle - Math.PI / 2);

        ctx.fillStyle = en.trim;
        ctx.beginPath();
        ctx.moveTo(-en.w * 0.45, -en.h * 0.45);
        ctx.lineTo(-en.w * 0.15, 0);
        ctx.lineTo(-en.w * 0.15, -en.h * 0.45);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(en.w * 0.45, -en.h * 0.45);
        ctx.lineTo(en.w * 0.15, 0);
        ctx.lineTo(en.w * 0.15, -en.h * 0.45);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = en.color;
        ctx.beginPath();
        ctx.moveTo(0, en.h * 0.55);
        ctx.quadraticCurveTo(en.w * 0.38, en.h * 0.1, en.w * 0.26, -en.h * 0.48);
        ctx.lineTo(-en.w * 0.26, -en.h * 0.48);
        ctx.quadraticCurveTo(-en.w * 0.38, en.h * 0.1, 0, en.h * 0.55);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#090d16";
        ctx.beginPath();
        ctx.arc(0, en.h * 0.1, Math.max(3.2, en.w * 0.14), 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      function update(dt) {
        for (let i = explosions.length - 1; i >= 0; i--) {
          const ex = explosions[i];
          ex.r += 95 * dt;
          ex.alpha -= 2.6 * dt;
          if (ex.alpha <= 0) explosions.splice(i, 1);
        }

        if (status === "choosing_reward" || status === "victory" || status === "gameover") return;

        let moveX = 0;
        let moveY = 0;
        if (player.left) moveX -= 1;
        if (player.right) moveX += 1;
        if (player.up) moveY -= 1;
        if (player.down) moveY += 1;

        player.x += moveX * player.speed * dt;
        player.y += moveY * player.speed * dt;
        clampPlayerPos();

        if (status === "cooldown") {
          cooldownTimer -= dt;
          if (cooldownTimer <= 0) setupLevel(levelIndex + 1);
          return;
        }

        const cfg = getLevelConfig();

        autoFireTimer += dt;
        if (autoFireTimer >= 0.16) {
          autoFireTimer = 0;
          firePlayerAutoLaser();
        }

        const remainingNeeded = cfg.enemiesToClear - killsInLevel;
        if (enemies.length === 0 && remainingNeeded > 0 && spawnedInLevel < cfg.enemiesToClear) {
          spawnEnemyRocket();
          spawnTimer = 0;
        } else {
          spawnTimer += dt;
          if (spawnTimer >= cfg.spawnInterval) {
            spawnTimer = 0;
            spawnEnemyRocket();
          }
        }

        for (let i = playerBullets.length - 1; i >= 0; i--) {
          const b = playerBullets[i];
          b.y += b.vy * dt;
          if (b.y < -15) {
            playerBullets.splice(i, 1);
            continue;
          }

          let bulletConsumed = false;
          for (let j = enemies.length - 1; j >= 0; j--) {
            const en = enemies[j];
            if (rectsOverlap(b.x, b.y, b.r * 2, 12, en.x, en.y, en.w, en.h)) {
              const applied = Math.min(en.hp, b.dmg);
              en.hp -= applied;
              if (cfg.level === 10) level10CurrentHp = Math.max(0, level10CurrentHp - applied);
              playerBullets.splice(i, 1);
              bulletConsumed = true;

              if (en.hp <= 0) {
                explosions.push({
                  x: en.x,
                  y: en.y,
                  r: Math.max(14, en.w * 0.75),
                  alpha: 0.95,
                  color: en.color
                });
                enemies.splice(j, 1);
                killsInLevel += 1;
                score += cfg.level * 25;

                if (killsInLevel >= cfg.enemiesToClear) {
                  if (cfg.level === 10) {
                    level10CurrentHp = 0;
                    syncHud();
                    status = "victory";
                    return;
                  }
                  startLevelCooldown();
                  return;
                }
              }
              syncHud();
              break;
            }
          }
          if (bulletConsumed) continue;
        }

        for (let i = enemies.length - 1; i >= 0; i--) {
          const en = enemies[i];

          if (en.y < en.holdY) {
            en.y = Math.min(en.holdY, en.y + en.vy * dt);
          } else {
            en.y += Math.sin(performance.now() * 0.003 + i) * 18 * dt;
          }

          en.x += en.vx * dt;
          const margin = Math.max(18, en.w * 0.55);
          if (en.x < margin) {
            en.x = margin;
            en.vx = Math.abs(en.vx);
          } else if (en.x > canvas.width - margin) {
            en.x = canvas.width - margin;
            en.vx = -Math.abs(en.vx);
          }

          en.aimAngle = Math.atan2(player.x - en.x, Math.max(1, player.y - en.y));

          en.fireTimer -= dt;
          if (en.fireTimer <= 0 && en.y > 0) {
            en.fireTimer = cfg.fireCooldown * (0.85 + Math.random() * 0.35);
            fireAimedEnemyShot(en);
          }

          if (rectsOverlap(player.x, player.y, player.w * 0.8, player.h * 0.8, en.x, en.y, en.w * 0.85, en.h * 0.85)) {
            applyPlayerDamage((cfg.level === 10 ? 35 : 18) * dt * 4);
            if (status === "gameover") return;
          }
        }

        for (let i = enemyBullets.length - 1; i >= 0; i--) {
          const eb = enemyBullets[i];
          eb.x += eb.vx * dt;
          eb.y += eb.vy * dt;

          if (eb.y > canvas.height + 25 || eb.y < -25 || eb.x < -25 || eb.x > canvas.width + 25) {
            enemyBullets.splice(i, 1);
            continue;
          }

          if (rectsOverlap(player.x, player.y, player.w * 0.75, player.h * 0.75, eb.x, eb.y, eb.r * 2, eb.r * 2)) {
            enemyBullets.splice(i, 1);
            applyPlayerDamage(eb.dmg);
            if (status === "gameover") return;
          }
        }
      }

      function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
        for (let i = 0; i < 24; i++) {
          const sx = (i * 67) % canvas.width;
          const sy = (i * 113 + performance.now() * 0.04) % canvas.height;
          ctx.fillRect(sx, sy, 2, 2);
        }

        for (const en of enemies) drawEnemyRocket(en);

        for (const ex of explosions) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, ex.alpha);
          ctx.fillStyle = ex.color;
          ctx.beginPath();
          ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.fillStyle = "#38bdf8";
        for (const b of playerBullets) ctx.fillRect(b.x - 2, b.y - 7, 4, 14);

        ctx.fillStyle = "#fb7185";
        for (const eb of enemyBullets) {
          ctx.beginPath();
          ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
          ctx.fill();
        }

        drawPlayerRocket();

        if (status === "cooldown") {
          const secsLeft = Math.max(1, Math.ceil(cooldownTimer));
          ctx.fillStyle = "rgba(4, 7, 17, 0.68)";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          ctx.fillStyle = "#4ade80";
          ctx.font = "800 24px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`¡NIVEL ${getLevelConfig().level} GANADO!`, canvas.width / 2, canvas.height / 2 - 22);

          ctx.fillStyle = "#fbbf24";
          ctx.font = "700 16px system-ui, sans-serif";
          ctx.fillText(`Siguiente nivel en ${secsLeft}s...`, canvas.width / 2, canvas.height / 2 + 12);
        } else if (status === "victory") {
          ctx.fillStyle = "rgba(4, 7, 17, 0.82)";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          ctx.fillStyle = "#4ade80";
          ctx.font = "800 22px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("¡10/10 SUPERADO!", canvas.width / 2, canvas.height / 2 - 24);

          const premioTxt = chosenRewardSummary
            ? `Premio: ${chosenRewardSummary.game} (${chosenRewardSummary.reward})`
            : "Premio seleccionado";

          ctx.fillStyle = "#fbbf24";
          ctx.font = "700 14px system-ui, sans-serif";
          ctx.fillText(premioTxt, canvas.width / 2, canvas.height / 2 + 4);

          ctx.fillStyle = "#f8fafc";
          ctx.font = "600 13px system-ui, sans-serif";
          ctx.fillText(`Puntos: ${score}`, canvas.width / 2, canvas.height / 2 + 28);
        } else if (status === "gameover") {
          ctx.fillStyle = "rgba(4, 7, 17, 0.8)";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          ctx.fillStyle = "#fb7185";
          ctx.font = "800 22px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("COHETE DESTRUIDO", canvas.width / 2, canvas.height / 2 - 14);

          ctx.fillStyle = "#f8fafc";
          ctx.font = "600 14px system-ui, sans-serif";
          ctx.fillText(
            `Nivel enemigo: ${getLevelConfig().level}/10 • Puntos: ${score}`,
            canvas.width / 2,
            canvas.height / 2 + 14
          );

          ctx.fillStyle = "#94a3b8";
          ctx.font = "500 12px system-ui, sans-serif";
          ctx.fillText(
            `Vuelve al '← Menú' para jugar de nuevo (-${NORMAL_PLAY_COST} pts)`,
            canvas.width / 2,
            canvas.height / 2 + 40
          );
        }
      }

      function loop(now) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        update(dt);
        draw();
        rafId = requestAnimationFrame(loop);
      }

      function toCanvasCoords(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) / rect.width) * canvas.width,
          y: ((clientY - rect.top) / rect.height) * canvas.height
        };
      }

      function onPointerDown(e) {
        if (status !== "playing" && status !== "cooldown") return;
        const pt = toCanvasCoords(e.clientX, e.clientY);

        if (e.pointerType === "mouse") {
          player.x = pt.x;
          player.y = pt.y;
          clampPlayerPos();
          return;
        }

        activeTouchId = e.pointerId;
        lastTouchCanvasX = pt.x;
        lastTouchCanvasY = pt.y;
        canvas.setPointerCapture?.(e.pointerId);
      }

      function onPointerMove(e) {
        if (status !== "playing" && status !== "cooldown") return;
        const pt = toCanvasCoords(e.clientX, e.clientY);

        if (e.pointerType === "mouse") {
          player.x = pt.x;
          player.y = pt.y;
          clampPlayerPos();
          return;
        }

        if (activeTouchId === e.pointerId) {
          const dx = pt.x - lastTouchCanvasX;
          const dy = pt.y - lastTouchCanvasY;
          lastTouchCanvasX = pt.x;
          lastTouchCanvasY = pt.y;
          player.x += dx;
          player.y += dy;
          clampPlayerPos();
        }
      }

      function onPointerUpOrCancel(e) {
        if (activeTouchId === e.pointerId) activeTouchId = null;
      }

      function onKeyDown(e) {
        const k = e.key.toLowerCase();
        if (e.key === "ArrowLeft" || k === "a") player.left = true;
        if (e.key === "ArrowRight" || k === "d") player.right = true;
        if (e.key === "ArrowUp" || k === "w") player.up = true;
        if (e.key === "ArrowDown" || k === "s") player.down = true;
      }

      function onKeyUp(e) {
        const k = e.key.toLowerCase();
        if (e.key === "ArrowLeft" || k === "a") player.left = false;
        if (e.key === "ArrowRight" || k === "d") player.right = false;
        if (e.key === "ArrowUp" || k === "w") player.up = false;
        if (e.key === "ArrowDown" || k === "s") player.down = false;
      }

      function holdBtn(el, setter) {
        if (!el) return;
        const down = (ev) => {
          ev.preventDefault();
          setter(true);
        };
        const up = () => setter(false);
        el.addEventListener("pointerdown", down);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointerleave", up);
        el.addEventListener("pointercancel", up);
      }

      if (isTestMode && toggleImmunityBtn) {
        toggleImmunityBtn.addEventListener("click", () => {
          godMode = !godMode;
          if (godMode) {
            player.hp = player.maxHp;
            if (status === "gameover") {
              status = "playing";
              restartGameBtn?.classList.remove("hidden");
            }
          }
          toggleImmunityBtn.textContent = godMode ? "🛡️ Vida Infinita: ON" : "🛡️ Vida Infinita: OFF";
          toggleImmunityBtn.classList.toggle("active", godMode);
          syncHud();
        });
      }

      if (isTestMode && skipLevelFastBtn) skipLevelFastBtn.addEventListener("click", completeCurrentLevelNow);
      if (isTestMode && explodeAllBtn) explodeAllEnemyRockets.addEventListener("click", explodeAllEnemyRockets);
      if (isTestMode && refillTestPointsBtn) {
        refillTestPointsBtn.addEventListener("click", () => {
          setTestPoints(DEFAULT_TEST_POINTS);
          syncHud();
        });
      }

      holdBtn(touchLeft, (v) => (player.left = v));
      holdBtn(touchRight, (v) => (player.right = v));

      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUpOrCancel);
      canvas.addEventListener("pointercancel", onPointerUpOrCancel);

      syncHud();
      selectRewardOption("free_fire");
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);

      cleanupFn = () => {
        if (rafId) cancelAnimationFrame(rafId);
        onPointsChangedListeners = onPointsChangedListeners.filter((fn) => fn !== handlePointsUpdate);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUpOrCancel);
        canvas.removeEventListener("pointercancel", onPointerUpOrCancel);
      };
    },

    unmount() {
      if (typeof cleanupFn === "function") cleanupFn();
    }
  };
}

/* ============================================================================
   JUEGO 2: REPRODUCIR juego2.html AHÍ MISMO EN MINIJUEGO (SIN COBRAR AL ENTRAR)
   ============================================================================ */
function createExternalJuego2Entry() {
  return {
    id: "big-win-slots",
    title: "Big Win Multiplier Slots",
    tag: "Juego 2 • juego2.html",
    entryCost: 0,
    description:
      "Entra gratis y juega usando tus points directamente en cada giro (Wild, Scatter, 5 líneas y ruleta).",

    mount(container) {
      if (!container) return;
      restartGameBtn?.classList.remove("hidden");
      container.innerHTML = "";

      const iframe = document.createElement("iframe");
      iframe.name = "MINIJUEGO_FRAME";
      iframe.src = "juego2.html?desde=minijuego";
      iframe.title = "Juego 2 — Big Win Multiplier Slots";
      iframe.allowFullscreen = true;
      iframe.style.width = "100%";
      iframe.style.minHeight = "78dvh";
      iframe.style.border = "none";
      iframe.style.borderRadius = "14px";
      iframe.style.display = "block";

      container.appendChild(iframe);
    },

    unmount() {
      if (gameMount) {
        gameMount.innerHTML = "";
      }
    }
  };
}

GAMES.push(createSpaceRocketGame(), createExternalJuego2Entry());
syncSessionUi();
renderCatalog();