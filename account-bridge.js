import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, doc, onSnapshot, addDoc, setDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const appId = typeof __app_id !== "undefined" ? __app_id : "poor-point";
const firebaseConfig = typeof __firebase_config !== "undefined" ? JSON.parse(__firebase_config) : {
    apiKey: "AIzaSyCUiQaampVsnUryYS9BamEQ761vFJPDyp4",
    authDomain: "poor-point.firebaseapp.com",
    projectId: "poor-point",
    storageBucket: "poor-point.firebasestorage.app",
    messagingSenderId: "159292993963",
    appId: "1:159292993963:web:7566a4ac37a15ee94122ee"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let currentAccountUser = null;
let unsubs = [];

function esc(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function getPaymentBadge(rawStatus) {
    const s = String(rawStatus || "").trim().toUpperCase();

    if ([
        "COMPLETADO", "COMPLETADA",
        "VERIFICADO", "VERIFICADA",
        "APROBADO", "APROBADA",
        "ACEPTADO", "ACEPTADA",
        "PAGADO", "PAGADA",
        "ENTREGADO", "ENTREGADA"
    ].includes(s)) {
        return {
            text: "COMPLETADO",
            cls: "bg-emerald-500/20 text-emerald-400 border-emerald-500/50"
        };
    }

    if ([
        "RECHAZADO", "RECHAZADA",
        "CANCELADO", "CANCELADA",
        "ANULADO", "ANULADA",
        "FALLIDO", "FALLIDA"
    ].includes(s)) {
        return {
            text: "RECHAZADO",
            cls: "bg-rose-500/20 text-rose-400 border-rose-500/50"
        };
    }

    return {
        text: "PENDIENTE",
        cls: "bg-amber-500/20 text-amber-300 border-amber-500/50"
    };
}

function getDiamondsLabel(order) {
    if (order.diamonds != null && Number(order.diamonds) > 0) {
        return `${Number(order.diamonds)} Diamantes`;
    }
    const combined = `${order.productName || ""} ${order.packageName || ""} ${order.item || ""} ${order.concept || ""}`;
    const match = combined.match(/(\d[\d,\.]*)\s*(diamantes?|💎)/i);
    if (match) return `${match[1]} Diamantes`;
    return order.productName || order.item || order.concept || "Compra / Recarga";
}

function renderPayments(orders) {
    const target = document.getElementById("subscreen-pagos-list");
    if (!target) return;

    if (!orders.length) {
        target.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">No tienes pagos o compras de diamantes registrados.</p>`;
        return;
    }

    target.innerHTML = orders.map((o) => {
        const badge = getPaymentBadge(o.status || o.estado);
        const diamondsTxt = getDiamondsLabel(o);
        const amount = Number(o.amount ?? o.total ?? o.price ?? 0).toFixed(2);
        const dateTxt = esc((o.timestamp || o.createdAt || o.date || "").slice(0, 19).replace("T", " "));

        return `
            <div class="p-3.5 rounded-xl bg-slate-950 border border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
                <div class="space-y-1">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-bold text-xs sm:text-sm text-white flex items-center gap-1.5">
                            <i class="fa-solid fa-gem text-cyan-400"></i>
                            ${esc(diamondsTxt)}
                        </span>
                        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}">
                            ${esc(badge.text)}
                        </span>
                    </div>
                    <p class="text-[11px] text-slate-400 font-mono">
                        ${o.playerId ? `ID: ${esc(o.playerId)} · ` : ""}${dateTxt}
                    </p>
                </div>
                <span class="font-mono font-bold text-xs sm:text-sm text-emerald-400">$${amount}</span>
            </div>
        `;
    }).join("");
}

function renderMovements(txs) {
    const target = document.getElementById("subscreen-movimiento-list");
    if (!target) return;

    if (!txs.length) {
        target.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">No hay movimientos registrados en tu cuenta.</p>`;
        return;
    }

    target.innerHTML = txs.map((tx) => {
        const amt = Number(tx.amount || 0);
        const typeUpper = String(tx.type || "").toUpperCase();
        const isOut = amt < 0 || ["RETIRO", "COMPRA", "CANJE"].includes(typeUpper);
        const sign = isOut ? "-" : "+";
        const colorCls = isOut ? "text-rose-400" : "text-emerald-400";
        const dateTxt = esc((tx.timestamp || tx.createdAt || "").slice(0, 19).replace("T", " "));
        const badge = getPaymentBadge(tx.status || tx.estado || "COMPLETADO");

        return `
            <div class="p-3.5 rounded-xl bg-slate-950 border border-slate-800/90 flex items-center justify-between gap-3 text-xs">
                <div class="space-y-1">
                    <div class="flex items-center gap-2 flex-wrap">
                        <p class="font-bold text-white">${esc(tx.type || "Movimiento")} · <span class="text-slate-300 font-normal">${esc(tx.bank || tx.concept || tx.detail || "")}</span></p>
                        <span class="px-2 py-0.5 rounded-full text-[9px] font-bold border ${badge.cls}">${esc(badge.text)}</span>
                    </div>
                    ${dateTxt ? `<p class="text-[11px] text-slate-400 font-mono">${dateTxt}</p>` : ""}
                </div>
                <span class="font-mono font-bold ${colorCls}">${sign}$${Math.abs(amt).toFixed(2)}</span>
            </div>
        `;
    }).join("");
}

function renderChat(msgs) {
    const target = document.getElementById("subscreen-chat-messages");
    if (!target) return;

    if (!msgs.length) {
        target.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">Escribe un mensaje para iniciar el chat de soporte.</p>`;
        return;
    }

    target.innerHTML = msgs.map((m) => {
        const isSupport = m.sender === "support" || m.sender === "admin";
        return `
            <div class="flex ${isSupport ? "justify-start" : "justify-end"}">
                <div class="max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs ${isSupport
                    ? "bg-slate-800 text-slate-100 border border-slate-700"
                    : "bg-emerald-500 text-slate-950 font-medium"}">
                    <p>${esc(m.text || "")}</p>
                    <span class="block text-[9px] opacity-70 font-mono mt-1">${esc((m.timestamp || "").slice(11, 16))}</span>
                </div>
            </div>
        `;
    }).join("");
    target.scrollTop = target.scrollHeight;
}

function setAccountWalletUI(saldoStr, ptsNum) {
    const idsSaldo = ["prof-saldo", "subscreen-wallet-balance", "userWalletBalance"];
    idsSaldo.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = `$${saldoStr}`;
    });

    const idsPts = ["subscreen-points", "subscreen-wallet-points"];
    idsPts.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = `${ptsNum} PTS`;
    });
}

function clearSubscriptions() {
    unsubs.forEach((fn) => {
        try { fn(); } catch (_) {}
    });
    unsubs = [];
}

onAuthStateChanged(auth, (user) => {
    clearSubscriptions();
    currentAccountUser = user;

    if (!user) {
        const titleEl = document.getElementById("subscreen-title");
        const emailSubEl = document.getElementById("subscreen-email");
        const profEmailEl = document.getElementById("prof-email");

        if (titleEl) titleEl.textContent = "Mi cuenta";
        if (emailSubEl) emailSubEl.textContent = "Inicia sesión para ver tu cuenta";
        if (profEmailEl) profEmailEl.textContent = "—";
        setAccountWalletUI("0.00", 0);
        return;
    }

    const email = user.email || "";
    const emailSubEl = document.getElementById("subscreen-email");
    const profEmailEl = document.getElementById("prof-email");
    if (emailSubEl) emailSubEl.textContent = email || `UID: ${user.uid}`;
    if (profEmailEl) profEmailEl.textContent = email || "No disponible";

    const userRef = doc(db, "artifacts", appId, "users", user.uid);
    unsubs.push(onSnapshot(userRef, (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const name = d.displayName || user.displayName || email || "Mi cuenta";
        const saldo = Number(d.saldo ?? d.balance ?? 0).toFixed(2);
        const pts = Number(d.points || 0);

        const titleEl = document.getElementById("subscreen-title");
        const profPlayerIdEl = document.getElementById("prof-playerid");
        const profSectorEl = document.getElementById("prof-sector");

        if (titleEl) titleEl.textContent = name;
        setAccountWalletUI(saldo, pts);

        if (d.playerId && profPlayerIdEl) {
            profPlayerIdEl.textContent = d.playerId;
        }
        if (d.location?.sector && profSectorEl) {
            profSectorEl.textContent = d.location.sector;
        }
    }));

    const ordersCol = collection(db, "artifacts", appId, "users", user.uid, "orders");
    unsubs.push(onSnapshot(ordersCol, (snap) => {
        const list = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0));
        renderPayments(list);
    }));

    const txCol = collection(db, "artifacts", appId, "users", user.uid, "wallet_transactions");
    unsubs.push(onSnapshot(txCol, (snap) => {
        const list = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0));
        renderMovements(list);
    }));

    const chatCol = collection(db, "artifacts", appId, "users", user.uid, "chat_messages");
    unsubs.push(onSnapshot(chatCol, (snap) => {
        const list = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
        renderChat(list);
    }));
});

window.logoutFromSubscreen = async function logoutFromSubscreen() {
    if (typeof closeAccountSubscreen === "function") {
        closeAccountSubscreen();
    }
    await signOut(auth);
};

window.saveProfileEdit = async function saveProfileEdit() {
    const newName = document.getElementById("edit-prof-name")?.value.trim();
    const newPlayerId = document.getElementById("edit-prof-playerid")?.value.trim();

    if (newName) {
        const titleEl = document.getElementById("subscreen-title");
        if (titleEl) titleEl.textContent = newName;
    }
    if (newPlayerId) {
        const profPlayerIdEl = document.getElementById("prof-playerid");
        if (profPlayerIdEl) profPlayerIdEl.textContent = newPlayerId;
    }

    if (currentAccountUser) {
        const payload = {};
        if (newName) payload.displayName = newName;
        if (newPlayerId) payload.playerId = newPlayerId;
        if (Object.keys(payload).length) {
            await setDoc(doc(db, "artifacts", appId, "users", currentAccountUser.uid), payload, { merge: true });
        }
    }

    document.getElementById("profile-edit-box")?.classList.add("hidden");
    if (typeof showNotification === "function") {
        showNotification("Perfil actualizado", "Tus datos se guardaron correctamente.", "success");
    }
};

window.sendSubscreenChatMessage = async function sendSubscreenChatMessage(event) {
    event.preventDefault();
    const input = document.getElementById("subscreen-chat-input");
    const text = input?.value.trim();
    if (!text || !currentAccountUser) return;

    input.value = "";
    await addDoc(collection(db, "artifacts", appId, "users", currentAccountUser.uid, "chat_messages"), {
        sender: "user",
        userEmail: currentAccountUser.email || "",
        text,
        image: null,
        timestamp: new Date().toISOString()
    });
};