import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { 
    getAuth, 
    GoogleAuthProvider, 
    signInWithPopup, 
    signOut, 
    signInAnonymously, 
    signInWithCustomToken, 
    onAuthStateChanged,
    setPersistence,
    browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { 
    getFirestore, 
    collectionGroup, 
    getDocs, 
    doc, 
    updateDoc, 
    collection, 
    onSnapshot, 
    addDoc, 
    setDoc, 
    getDoc, 
    deleteDoc 
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const appId = typeof __app_id !== 'undefined' ? __app_id : 'poor-point';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {
    apiKey: "AIzaSyCUiQaampVsnUryYS9BamEQ761vFJPDyp4",
    authDomain: "poor-point.firebaseapp.com",
    projectId: "poor-point",
    storageBucket: "poor-point.firebasestorage.app",
    messagingSenderId: "159292993963",
    appId: "1:159292993963:web:7566a4ac37a15ee94122ee"
};

// ==========================================
// CATÁLOGO BASE DE PRECIOS POR DEFECTO (SOLO SI NO EXISTE DOC EN FIRESTORE)
// ==========================================
const baseCatalogPrices = {
    freefire: [
        { id: 'ff-110', name: '110 Diamantes', price: 0.90, category: 'Diamantes', status: 'disponible' },
        { id: 'ff-341', name: '341 Diamantes', price: 2.50, category: 'Diamantes', status: 'disponible' },
        { id: 'ff-572', name: '572 Diamantes', price: 4.50, category: 'Diamantes', status: 'disponible' },
        { id: 'ff-1166', name: '1166 Diamantes', price: 7.90, category: 'Diamantes', status: 'disponible' },
        { id: 'ff-2398', name: '2398 Diamantes', price: 15.60, category: 'Diamantes', status: 'disponible' },
        { id: 'ff-6160', name: '6160 Diamantes', price: 37.95, category: 'Diamantes', status: 'disponible' },
        { id: 'ff-booyah', name: 'Pase Booyah', price: 1.30, category: 'Booyah', status: 'disponible' },
        { id: 'ff-evo-token', name: 'Token EVO', price: 0.10, category: 'Tokens EVO', status: 'disponible' },
        { id: 'ff-evo-box', name: 'Caja EVO', price: 0.20, category: 'Cajas EVO', status: 'disponible' },
        { id: 'ff-weekly-basic', name: 'Tarjeta semanal básica', price: 0.50, category: 'Ofertas', status: 'disponible' },
        { id: 'ff-weekly', name: 'Tarjeta semanal', price: 1.95, category: 'Ofertas', status: 'disponible' },
        { id: 'ff-monthly', name: 'Tarjeta mensual', price: 8.70, category: 'Ofertas', status: 'disponible' }
    ],
    roblox: [
        { id: 'rbx-400', name: '400 Robux', price: 4.99, status: 'disponible' },
        { id: 'rbx-800', name: '800 Robux', price: 9.99, status: 'disponible' },
        { id: 'rbx-1700', name: '1700 Robux', price: 19.99, status: 'disponible' }
    ],
    mobilelegends: [
        { id: 'ml-110', name: '110 Diamonds', price: 1.99, status: 'disponible' },
        { id: 'ml-257', name: '257 Diamonds', price: 4.49, status: 'disponible' },
        { id: 'ml-565', name: '565 Diamonds', price: 9.49, status: 'disponible' }
    ],
    codm: [
        { id: 'cod-80', name: '80 CP', price: 0.99, status: 'disponible' },
        { id: 'cod-420', name: '420 CP', price: 4.99, status: 'disponible' },
        { id: 'cod-880', name: '880 CP', price: 9.99, status: 'disponible' }
    ],
    pubg: [
        { id: 'pubg-60', name: '60 UC', price: 0.99, status: 'disponible' },
        { id: 'pubg-325', name: '325 UC', price: 4.99, status: 'disponible' },
        { id: 'pubg-660', name: '660 UC', price: 9.99, status: 'disponible' }
    ],
    subscriptions: [
        { id: 'sub-netflix', name: 'Netflix Premium (1 Pantalla)', price: 3.50, duration: 'Mes', stockType: 'Ilimitado', status: 'disponible' },
        { id: 'sub-spotify', name: 'Spotify Premium (1 Mes)', price: 2.50, duration: 'Mes', stockType: 'Ilimitado', status: 'disponible' }
    ]
};

const defaultDiamondPackages = {
    '110': { id: '110', name: '110 Diamantes', pointsCost: 100, limitType: 'Ilimitado', maxPeople: null, redeemedCount: 0 },
    '341': { id: '341', name: '341 Diamantes', pointsCost: 280, limitType: 'Ilimitado', maxPeople: null, redeemedCount: 0 },
    '572': { id: '572', name: '572 Diamantes', pointsCost: 450, limitType: 'Ilimitado', maxPeople: null, redeemedCount: 0 }
};

const DISCOUNT_GAME_LABELS = {
    freefire: 'Free Fire',
    roblox: 'Roblox',
    mobilelegends: 'Mobile Legends',
    codm: 'Call of Duty Mobile',
    pubg: 'PUBG Mobile',
    subscriptions: 'Suscripciones (Streaming)'
};

const FREEFIRE_CATEGORIES = ['Diamantes', 'Cajas EVO', 'Booyah', 'Tokens EVO', 'Ofertas'];

let activeFreeFireSection = 'Diamantes';
let currentCatalogItemsMap = {};
let unsubscribeCatalogListener = null;

let discountCatalogCache = {};
let app, db, auth;
let activeSelectedUserId = null;
let unsubscribeChat = null;

try {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    auth = getAuth(app);

    // ==========================================
    // CONFIGURAR PERSISTENCIA LOCAL PERMANENTE
    // ==========================================
    setPersistence(auth, browserLocalPersistence).then(() => {
        const initialToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
        if (initialToken) {
            signInWithCustomToken(auth, initialToken).catch(() => {});
        } else {
            if (!auth.currentUser && localStorage.getItem("zenith_admin_logged") !== "true") {
                signInAnonymously(auth).catch(() => {});
            }
        }
    }).catch((err) => {
        console.warn("Error configurando persistencia:", err);
    });

    onAuthStateChanged(auth, (user) => {
        if (localStorage.getItem("zenith_admin_logged") === "true") {
            unlockAdminPanel();
        }
    });
} catch (e) {
    console.warn("Firebase init error:", e);
}

window.dbInstance = () => db;
window.authInstance = () => auth;
window.getDb = function() { return db; };

// ==========================================
// AUTENTICACIÓN CON GOOGLE PARA ADMIN (RESTRINGIDA)
// ==========================================
const ALLOWED_ADMIN_EMAILS = [
    "delrosarioandy63@gmail.com"
];

window.loginWithGoogleAdmin = async function() {
    const provider = new GoogleAuthProvider();
    try {
        const result = await signInWithPopup(auth, provider);
        const user = result.user;
        const userEmail = (user.email || "").toLowerCase();

        if (!ALLOWED_ADMIN_EMAILS.includes(userEmail)) {
            await signOut(auth);
            showNotification("Acceso Denegado", "Este correo no tiene permisos de administrador.", "error");
            return;
        }

        localStorage.setItem("zenith_admin_logged", "true");
        unlockAdminPanel();
        showNotification("Bienvenido", `Sesión iniciada como ${user.displayName || user.email}`, "success");
    } catch (error) {
        console.error("Error al iniciar sesión con Google:", error);
        showNotification("Error de Autenticación", "No se pudo iniciar sesión con Google.", "error");
    }
};

function unlockAdminPanel() {
    const loginScreen = document.getElementById('admin-login-screen') || document.getElementById('admin-login-overlay');
    const mainContent = document.getElementById('admin-dashboard') || document.getElementById('admin-main-content');

    if (loginScreen) loginScreen.classList.add('hidden');
    if (mainContent) mainContent.classList.remove('hidden');

    if (typeof loadAdminModerators === 'function') loadAdminModerators();
    if (typeof loadAdminOrders === 'function') loadAdminOrders();
    if (typeof loadAdminUsersList === 'function') loadAdminUsersList();
    if (typeof loadCatalogPricesForAdmin === 'function') loadCatalogPricesForAdmin();
    if (typeof loadAdminWalletRequests === 'function') loadAdminWalletRequests();
    if (typeof loadClientsDropdown === 'function') loadClientsDropdown();
    if (typeof loadAdminChecksTable === 'function') loadAdminChecksTable();
    if (typeof loadAdminUsersBalance === 'function') loadAdminUsersBalance();
    if (typeof loadAdminTopBuyers === 'function') loadAdminTopBuyers();
    if (typeof loadAdminActiveLoadingUsers === 'function') loadAdminActiveLoadingUsers();
    if (typeof loadAdminDiscounts === 'function') loadAdminDiscounts();
    if (typeof populateDiscountGameAndProducts === 'function') populateDiscountGameAndProducts();
    if (typeof loadPointsAdminConfig === 'function') loadPointsAdminConfig();
    initAdminOrderListener();
}

window.logoutAdmin = function() {
    localStorage.removeItem("zenith_admin_logged");
    signOut(auth).then(() => {
        location.reload();
    });
};

// ==========================================
// GESTIÓN DE POINTS, CANJE DE DIAMANTES Y PRODUCTOS CON POINTS
// ==========================================
window.loadPointsAdminConfig = function() {
    const perDollarInput = document.getElementById('admin-points-per-dollar');
    const perOrderInput = document.getElementById('admin-points-per-order');

    const localConfig = JSON.parse(localStorage.getItem('zenith_points_config') || 'null');
    if (localConfig) {
        if (perDollarInput) perDollarInput.value = localConfig.pointsPerDollar ?? 10;
        if (perOrderInput) perOrderInput.value = localConfig.bonusPerOrder ?? 0;
    }

    if (db) {
        const configRef = doc(db, 'artifacts', appId, 'config', 'points_system');
        onSnapshot(configRef, (docSnap) => {
            if (!docSnap.exists()) return;
            const data = docSnap.data();
            if (perDollarInput && data.pointsPerDollar !== undefined) {
                perDollarInput.value = data.pointsPerDollar;
            }
            if (perOrderInput && data.bonusPerOrder !== undefined) {
                perOrderInput.value = data.bonusPerOrder;
            }
            localStorage.setItem('zenith_points_config', JSON.stringify(data));
        }, () => {});
    }

    loadDiamondPointsConfigForAdmin();
    loadAdminPointProducts();
};

window.savePointsRewardConfig = async function(event) {
    if (event) event.preventDefault();

    const pointsPerDollar = Math.max(0, parseInt(document.getElementById('admin-points-per-dollar')?.value || 0, 10) || 0);
    const bonusPerOrder = Math.max(0, parseInt(document.getElementById('admin-points-per-order')?.value || 0, 10) || 0);

    const payload = {
        pointsPerDollar,
        bonusPerOrder,
        updatedAt: new Date().toISOString()
    };

    localStorage.setItem('zenith_points_config', JSON.stringify(payload));

    try {
        if (db) {
            await setDoc(doc(db, 'artifacts', appId, 'config', 'points_system'), payload, { merge: true });
        }
        showNotification("¡Guardado!", `Compras dan ${pointsPerDollar} pts por $1.00 y bono de ${bonusPerOrder} pts.`, "success");
    } catch (e) {
        console.error("Error guardando configuración de points:", e);
        showNotification("Guardado Local", "Se guardó localmente; revisa permisos de Firestore si no sincronizó.", "warning");
    }
};

window.loadDiamondPointsConfigForAdmin = function() {
    const savedLocal = JSON.parse(localStorage.getItem('zenith_diamond_points_packages') || 'null') || defaultDiamondPackages;

    const applyPackagesToDom = (packagesMap) => {
        ['110', '341', '572'].forEach((pkgId) => {
            const pkg = packagesMap[pkgId] || defaultDiamondPackages[pkgId];
            const costEl = document.getElementById(`diamond-cost-${pkgId}`);
            const limitSelect = document.getElementById(`diamond-limit-type-${pkgId}`);
            const maxInput = document.getElementById(`diamond-max-${pkgId}`);
            const redeemedEl = document.getElementById(`diamond-redeemed-${pkgId}`);

            if (costEl) costEl.value = pkg.pointsCost ?? 100;
            if (limitSelect) limitSelect.value = pkg.limitType || 'Ilimitado';
            if (maxInput) {
                if ((pkg.limitType || 'Ilimitado') === 'Limitado') {
                    maxInput.disabled = false;
                    maxInput.value = pkg.maxPeople ?? 10;
                } else {
                    maxInput.disabled = true;
                    maxInput.value = '';
                }
            }
            if (redeemedEl) redeemedEl.innerText = pkg.redeemedCount ?? 0;
        });
    };

    applyPackagesToDom(savedLocal);

    if (db) {
        const ref = doc(db, 'artifacts', appId, 'config', 'diamond_points_packages');
        onSnapshot(ref, (docSnap) => {
            if (!docSnap.exists()) return;
            const remoteMap = docSnap.data().packages || {};
            const merged = {
                '110': { ...defaultDiamondPackages['110'], ...(remoteMap['110'] || {}) },
                '341': { ...defaultDiamondPackages['341'], ...(remoteMap['341'] || {}) },
                '572': { ...defaultDiamondPackages['572'], ...(remoteMap['572'] || {}) }
            };
            localStorage.setItem('zenith_diamond_points_packages', JSON.stringify(merged));
            applyPackagesToDom(merged);
        }, () => {});
    }
};

window.saveDiamondPackageConfig = async function(pkgId, pkgName) {
    const pointsCost = parseInt(document.getElementById(`diamond-cost-${pkgId}`)?.value || 0, 10);
    const limitType = document.getElementById(`diamond-limit-type-${pkgId}`)?.value || 'Ilimitado';
    const maxPeopleRaw = parseInt(document.getElementById(`diamond-max-${pkgId}`)?.value || 0, 10);

    if (!pointsCost || pointsCost <= 0) {
        showNotification("Atención", "Ingresa una cantidad válida de Points.", "warning");
        return;
    }

    if (limitType === 'Limitado' && (!maxPeopleRaw || maxPeopleRaw <= 0)) {
        showNotification("Atención", "Indica el máximo de personas para el canje limitado.", "warning");
        return;
    }

    const currentLocal = JSON.parse(localStorage.getItem('zenith_diamond_points_packages') || 'null') || { ...defaultDiamondPackages };
    const prevRedeemed = currentLocal[pkgId]?.redeemedCount || 0;

    const updatedPkg = {
        id: pkgId,
        name: pkgName,
        pointsCost,
        limitType,
        maxPeople: limitType === 'Limitado' ? maxPeopleRaw : null,
        redeemedCount: prevRedeemed,
        updatedAt: new Date().toISOString()
    };

    currentLocal[pkgId] = updatedPkg;
    localStorage.setItem('zenith_diamond_points_packages', JSON.stringify(currentLocal));

    try {
        if (db) {
            await setDoc(doc(db, 'artifacts', appId, 'config', 'diamond_points_packages'), {
                packages: { [pkgId]: updatedPkg },
                updatedAt: new Date().toISOString()
            }, { merge: true });
        }
        showNotification("¡Actualizado!", `${pkgName}: ${pointsCost} Points (${limitType}).`, "success");
    } catch (e) {
        console.error("Error guardando paquete de diamantes:", e);
        showNotification("Guardado Local", "Se guardó localmente; revisa permisos de Firestore si no sincronizó.", "warning");
    }
};

function renderPointProductsTable(products) {
    const tableBody = document.getElementById('adminPointProductsTableBody');
    if (!tableBody) return;

    if (!products || products.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-gray-500">No hay productos canjeables con Points registrados.</td></tr>`;
        return;
    }

    tableBody.innerHTML = products.map((prod) => {
        const isLimited = prod.limitType === 'Limitado';
        const typeBadge = isLimited
            ? `<span class="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] font-bold">Limitado</span>`
            : `<span class="px-2.5 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 text-[10px] font-bold">Ilimitado</span>`;

        const quotaText = isLimited
            ? `${prod.redeemedCount || 0} / ${prod.maxPeople || 1} personas`
            : `${prod.redeemedCount || 0} canjes (Sin límite)`;

        return `
            <tr class="border-b border-cyber-border hover:bg-cyber-dark/40 transition-colors">
                <td class="p-3 font-bold text-white">${prod.name}</td>
                <td class="p-3 font-orbitron font-bold text-amber-400">${prod.pointsCost} PTS</td>
                <td class="p-3">${typeBadge}</td>
                <td class="p-3 font-mono text-xs text-cyber-neonCyan">${quotaText}</td>
                <td class="p-3 text-center">
                    <button type="button" onclick="deletePointRedeemProduct('${prod.id}')" class="px-2.5 py-1.5 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-black transition-all text-[11px] font-bold border border-red-500/30">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

window.loadAdminPointProducts = function() {
    const localProducts = JSON.parse(localStorage.getItem('zenith_point_redeem_products') || '[]');
    renderPointProductsTable(localProducts);

    if (db) {
        const colRef = collection(db, 'artifacts', appId, 'point_redeem_products');
        onSnapshot(colRef, (snapshot) => {
            const list = [];
            snapshot.forEach((docSnap) => {
                list.push({ id: docSnap.id, ...docSnap.data() });
            });
            if (list.length > 0 || localStorage.getItem('zenith_point_redeem_products') !== null) {
                localStorage.setItem('zenith_point_redeem_products', JSON.stringify(list));
                renderPointProductsTable(list);
            }
        }, () => {});
    }
};

window.handleCreatePointRedeemProduct = async function(event) {
    if (event) event.preventDefault();

    const nameInput = document.getElementById('pointProductName');
    const costInput = document.getElementById('pointProductCost');
    const limitSelect = document.getElementById('pointProductLimitType');
    const maxPeopleInput = document.getElementById('pointProductMaxPeople');

    const name = nameInput?.value.trim() || '';
    const pointsCost = parseInt(costInput?.value || 0, 10);
    const limitType = limitSelect?.value || 'Ilimitado';
    const maxPeople = limitType === 'Limitado' ? parseInt(maxPeopleInput?.value || 0, 10) : null;

    if (!name || !pointsCost || pointsCost <= 0) {
        showNotification("Atención", "Completa el nombre y los Points requeridos.", "warning");
        return;
    }

    if (limitType === 'Limitado' && (!maxPeople || maxPeople <= 0)) {
        showNotification("Atención", "Indica cuántas personas pueden canjear este producto.", "warning");
        return;
    }

    const docId = `prod_${Date.now()}`;
    const productData = {
        id: docId,
        name,
        pointsCost,
        limitType,
        maxPeople,
        redeemedCount: 0,
        active: true,
        createdAt: new Date().toISOString()
    };

    const currentLocal = JSON.parse(localStorage.getItem('zenith_point_redeem_products') || '[]');
    currentLocal.unshift(productData);
    localStorage.setItem('zenith_point_redeem_products', JSON.stringify(currentLocal));
    renderPointProductsTable(currentLocal);

    try {
        if (db) {
            await setDoc(doc(db, 'artifacts', appId, 'point_redeem_products', docId), productData);
        }
        showNotification("¡Producto Creado!", `"${name}" agregado por ${pointsCost} Points.`, "success");
        document.getElementById('adminAddPointProductForm')?.reset();
        if (maxPeopleInput) {
            maxPeopleInput.disabled = true;
            maxPeopleInput.value = '';
        }
    } catch (e) {
        console.error("Error creando producto con points:", e);
        showNotification("Guardado Local", "Producto guardado localmente; revisa permisos de Firestore si no sincronizó.", "warning");
    }
};

window.deletePointRedeemProduct = async function(prodId) {
    if (!confirm("¿Eliminar este producto canjeable con Points?")) return;

    const currentLocal = JSON.parse(localStorage.getItem('zenith_point_redeem_products') || '[]').filter(p => p.id !== prodId);
    localStorage.setItem('zenith_point_redeem_products', JSON.stringify(currentLocal));
    renderPointProductsTable(currentLocal);

    try {
        if (db) {
            await deleteDoc(doc(db, 'artifacts', appId, 'point_redeem_products', prodId));
        }
        showNotification("Eliminado", "Producto removido del canje con Points.", "success");
    } catch (e) {
        console.error("Error eliminando producto con points:", e);
        showNotification("Error", "No se pudo eliminar el producto en Firestore.", "error");
    }
};

// ==========================================
// 1. GESTIÓN DE CHEQUES Y CÓDIGOS DE DESCUENTO
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    const checkForm = document.getElementById('adminAddCheckForm');
    const depositInput = document.getElementById('adminCheckCode');
    const hourInput = document.getElementById('adminCheckHour');

    depositInput?.addEventListener('input', (e) => {
        e.target.value = e.target.value.replace(/\D/g, '');
    });

    hourInput?.addEventListener('input', (e) => {
        let raw = e.target.value.replace(/\D/g, '');
        if (raw.length > 4) raw = raw.substring(0, 4);
        if (raw.length >= 3) {
            e.target.value = `${raw.substring(0, 2)}:${raw.substring(2)}`;
        } else {
            e.target.value = raw;
        }
    });

    checkForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = depositInput ? depositInput.value.trim() : '';
        const hour = hourInput ? hourInput.value.trim() : '';
        const amount = parseFloat(document.getElementById('adminCheckAmount')?.value) || 0;

        if (code.length < 14 || code.length > 15) {
            showNotification("Atención", "El número de depósito debe tener entre 14 y 15 dígitos.", "warning");
            return;
        }

        const hourRegex = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/;
        if (!hourRegex.test(hour)) {
            showNotification("Atención", "Ingresa una hora válida en formato 00:00.", "warning");
            return;
        }

        if (amount <= 0) {
            showNotification("Atención", "Ingresa un monto mayor al mínimo permitido.", "warning");
            return;
        }

        if (!db) return;

        try {
            await setDoc(doc(db, 'artifacts', appId, 'admin_checks', code), {
                code, hour, amount, createdAt: new Date().toISOString()
            });
            checkForm.reset();
            showNotification("¡Éxito!", `Cheque ${code} registrado por $${amount.toFixed(2)}.`, "success");
        } catch (err) {
            showNotification("Error", "No se pudo registrar el cheque.", "error");
        }
    });

    loadPointsAdminConfig();
    populateDiscountGameAndProducts();
});

// ==========================================
// CARGA DINÁMICA DE JUEGOS Y PRODUCTOS PARA DESCUENTOS
// ==========================================
async function loadAllCatalogItemsForDiscounts() {
    const keys = Object.keys(baseCatalogPrices);
    const result = {};

    for (const key of keys) {
        let items = [...(baseCatalogPrices[key] || [])];
        if (db) {
            try {
                const snap = await getDoc(doc(db, 'artifacts', appId, 'config', `prices_${key}`));
                if (snap.exists() && Array.isArray(snap.data().items)) {
                    items = snap.data().items;
                }
            } catch (err) {
                console.warn(`No se pudo leer prices_${key} para descuentos:`, err);
            }
        }
        result[key] = items;
    }

    discountCatalogCache = result;
    return result;
}

window.onDiscountGameChange = async function(selectedGame) {
    const productSelect = document.getElementById('adminDiscountProduct');
    if (!productSelect) return;

    if (!selectedGame || selectedGame === 'ALL') {
        productSelect.innerHTML = `<option value="ALL_PRODUCTS">Todos los productos de todos los juegos</option>`;
        return;
    }

    if (!discountCatalogCache[selectedGame]) {
        await loadAllCatalogItemsForDiscounts();
    }

    const items = discountCatalogCache[selectedGame] || [];
    const gameLabel = DISCOUNT_GAME_LABELS[selectedGame] || selectedGame;

    let optionsHtml = `<option value="ALL_GAME">Todos los productos de ${gameLabel}</option>`;
    items.forEach((item) => {
        const priceNum = Number(item.price || 0).toFixed(2);
        const itemLabel = item.name || item.id;
        optionsHtml += `<option value="${item.id}" data-name="${itemLabel}" data-price="${priceNum}">${itemLabel} ($${priceNum})</option>`;
    });

    productSelect.innerHTML = optionsHtml;
};

window.populateDiscountGameAndProducts = async function() {
    const gameSelect = document.getElementById('adminDiscountGame');
    if (!gameSelect) return;

    await loadAllCatalogItemsForDiscounts();

    const existingValues = new Set(Array.from(gameSelect.options).map(o => o.value));
    Object.keys(baseCatalogPrices).forEach((key) => {
        if (!existingValues.has(key)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = DISCOUNT_GAME_LABELS[key] || key.toUpperCase();
            gameSelect.appendChild(opt);
        }
    });

    await window.onDiscountGameChange(gameSelect.value || 'ALL');
};

// ==========================================
// GESTIÓN DE CÓDIGOS DE DESCUENTO (Única y Limpia)
// ==========================================
window.handleCreateDiscountCode = async function(event) {
    if (event) event.preventDefault();

    const codeInput = document.getElementById('adminDiscountCode');
    const percentInput = document.getElementById('adminDiscountPercent');
    const gameSelect = document.getElementById('adminDiscountGame');
    const productSelect = document.getElementById('adminDiscountProduct');
    const limitTypeSelect = document.getElementById('adminDiscountLimitType');
    const maxUsesInput = document.getElementById('adminDiscountMaxUses');
    const expiryInput = document.getElementById('adminDiscountExpiry');

    const code = codeInput ? codeInput.value.trim().toUpperCase() : '';
    const discountPercent = parseInt(percentInput ? percentInput.value : 0) || 0;
    const gameKey = gameSelect ? gameSelect.value : 'ALL';
    const productId = productSelect ? productSelect.value : 'ALL_PRODUCTS';
    const selectedProductOption = productSelect?.selectedOptions?.[0];
    const productName = selectedProductOption?.dataset?.name || selectedProductOption?.textContent || 'Todos';
    const gameLabel = gameKey === 'ALL' ? 'Todos los Juegos' : (DISCOUNT_GAME_LABELS[gameKey] || gameKey);
    const target = (gameKey === 'ALL' || productId === 'ALL_PRODUCTS')
        ? 'Todos los Juegos y Productos'
        : (productId === 'ALL_GAME' ? `${gameLabel} (Todos los packs)` : `${gameLabel} - ${productName}`);

    const limitType = limitTypeSelect ? limitTypeSelect.value : 'Ilimitado';
    const maxUses = limitType === 'Limitado' ? (parseInt(maxUsesInput ? maxUsesInput.value : 1) || 1) : null;
    const expiryDate = expiryInput ? expiryInput.value : '';

    if (!code || !discountPercent || !target || !expiryDate) {
        showNotification("Atención", "Por favor completa todos los campos del cupón.", "warning");
        return;
    }

    try {
        if (!db) throw new Error("Base de datos no disponible.");

        const couponRef = doc(db, 'artifacts', appId, 'admin_discounts', code);
        await setDoc(couponRef, {
            code: code,
            discountPercent: discountPercent,
            target: target,
            gameKey: gameKey,
            productId: productId,
            productName: productName,
            limitType: limitType,
            maxUses: maxUses,
            usesCount: 0,
            expiryDate: expiryDate,
            active: true,
            approved: true,
            status: 'Aprobado',
            createdBy: 'Admin (@admin)',
            createdAt: new Date().toISOString()
        });

        showNotification("¡Éxito!", `Cupón ${code} creado para ${target}.`, "success");
        const form = document.getElementById('adminAddDiscountForm');
        if (form) form.reset();
        await window.populateDiscountGameAndProducts();
    } catch (e) {
        console.error("Error creando cupón:", e);
        showNotification("Error", "No se pudo crear el código de descuento.", "error");
    }
};

window.loadAdminDiscounts = function() {
    const tableBody = document.getElementById('adminDiscountsTableBody');
    if (!tableBody || !db) return;

    const couponsCol = collection(db, 'artifacts', appId, 'admin_discounts');
    onSnapshot(couponsCol, (snapshot) => {
        let coupons = [];
        snapshot.forEach(docSnap => {
            coupons.push({ id: docSnap.id, ...docSnap.data() });
        });

        if (coupons.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-gray-500">No hay códigos de descuento registrados.</td></tr>`;
            return;
        }

        let html = '';
        coupons.forEach(c => {
            const isPercent = c.discountPercent !== undefined && c.discountPercent !== null;
            const discountDisplay = isPercent ? `${c.discountPercent}%` : `$${Number(c.value || c.discountAmount || c.discount || 0).toFixed(2)}`;
            const targetText = c.target || c.appliesTo || 'General';
            const limitText = c.limitType === 'Limitado' ? `Limit (${c.usesCount || 0}/${c.maxUses})` : 'Ilimitado';
            
            const isPending = c.status === 'Pendiente' || c.active === false || c.approved === false;
            
            const statusBadge = isPending 
                ? `<span class="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] font-bold">⏳ Pendiente</span>`
                : `<span class="px-2.5 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 text-[10px] font-bold">✅ Activo</span>`;

            html += `
                <tr class="border-b border-cyber-border hover:bg-cyber-dark/40 transition-colors">
                    <td class="p-3 font-mono font-bold text-cyber-neonCyan">${c.code || c.id}</td>
                    <td class="p-3 font-orbitron font-bold text-cyber-neonGreen">${discountDisplay}</td>
                    <td class="p-3 text-white text-xs">${targetText}</td>
                    <td class="p-3 text-gray-300 text-[11px]">${limitText}</td>
                    <td class="p-3 text-gray-300 text-[11px] font-mono">${c.createdBy || 'Moderador'}</td>
                    <td class="p-3">${statusBadge}</td>
                    <td class="p-3 text-center space-x-1 whitespace-nowrap">
                        ${isPending ? `
                            <button onclick="approveAdminDiscount('${c.id}')" class="px-2.5 py-1.5 rounded-lg bg-green-500/20 text-green-400 hover:bg-green-500 hover:text-black transition-all text-[10px] font-bold border border-green-500/30">
                                <i class="fa-solid fa-check mr-1"></i> Aprobar
                            </button>
                        ` : ''}
                        <button onclick="deleteAdminDiscount('${c.id}')" class="px-2.5 py-1.5 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-black transition-all text-[10px] font-bold border border-red-500/30">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        });
        tableBody.innerHTML = html;
    });
};

window.approveAdminDiscount = async function(docId) {
    try {
        if (!db) return;
        const couponRef = doc(db, 'artifacts', appId, 'admin_discounts', docId);
        await updateDoc(couponRef, {
            active: true,
            approved: true,
            status: 'Aprobado'
        });
        showNotification("¡Aprobado!", `El cupón ha sido activado correctamente.`, "success");
    } catch (e) {
        console.error(e);
        showNotification("Error", "No se pudo aprobar el cupón.", "error");
    }
};

window.deleteAdminDiscount = async function(docId) {
    if (!confirm(`¿Estás seguro de eliminar este cupón?`)) return;
    try {
        if (!db) return;
        await deleteDoc(doc(db, 'artifacts', appId, 'admin_discounts', docId));
        showNotification("Eliminado", `Cupón borrado correctamente.`, "success");
    } catch (e) {
        console.error(e);
        showNotification("Error", "No se pudo eliminar el cupón.", "error");
    }
};

function loadAdminChecksTable() {
    const tableBody = document.getElementById('adminChecksTableBody');
    if (!db || !tableBody) return;

    onSnapshot(collection(db, 'artifacts', appId, 'admin_checks'), (snapshot) => {
        let html = '';
        if (snapshot.empty) {
            tableBody.innerHTML = `<tr><td colspan="4" class="p-6 text-center text-gray-500">No hay cheques activos.</td></tr>`;
            return;
        }

        snapshot.forEach(docSnap => {
            const data = docSnap.data();
            html += `
                <tr class="border-b border-cyber-border hover:bg-cyber-dark/40 transition-colors">
                    <td class="p-3 font-mono text-cyber-neonCyan font-bold">${data.code}</td>
                    <td class="p-3 font-mono text-white">${data.hour}</td>
                    <td class="p-3 text-cyber-neonGreen font-bold font-orbitron">$${(data.amount || 0).toFixed(2)}</td>
                    <td class="p-3 text-center">
                        <button onclick="deleteAdminCheck('${docSnap.id}')" class="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-black transition-all text-[10px] font-bold border border-red-500/30">
                            <i class="fa-solid fa-trash mr-1"></i> Eliminar
                        </button>
                    </td>
                </tr>
            `;
        });
        tableBody.innerHTML = html;
    });
}

window.deleteAdminCheck = async function(docId) {
    if (!db) return;
    try {
        await deleteDoc(doc(db, 'artifacts', appId, 'admin_checks', docId));
        showNotification("Eliminado", "Cheque borrado correctamente.", "info");
    } catch (e) {
        showNotification("Error", "No se pudo eliminar.", "error");
    }
};

// ==========================================
// 2. GESTIÓN DE ÓRDENES (CON MOTIVOS)
// ==========================================
window.loadAdminOrders = async function() {
    const container = document.getElementById('admin-orders-container');
    if (!container || !db) return;

    container.innerHTML = `<div class="p-8 text-center text-gray-400 text-xs"><i class="fa-solid fa-spinner fa-spin text-cyber-neonCyan"></i> Cargando órdenes de todos los usuarios...</div>`;

    try {
        const usersSnapshot = await getDocs(collection(db, 'artifacts', appId, 'users'));
        let orders = [];

        for (const userDoc of usersSnapshot.docs) {
            const userId = userDoc.id;
            const ordersSnapshot = await getDocs(collection(db, 'artifacts', appId, 'users', userId, 'orders'));
            
            ordersSnapshot.forEach(ordSnap => {
                orders.push({ 
                    id: ordSnap.id, 
                    userId: userId, 
                    refPath: ordSnap.ref, 
                    ...ordSnap.data() 
                });
            });
        }

        orders.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
        updateAdminStats(orders);

        if (orders.length === 0) {
            container.innerHTML = `<div class="bg-cyber-dark p-8 rounded-2xl border border-cyber-border text-center text-xs text-gray-400">No hay órdenes registradas en ningún usuario.</div>`;
            return;
        }

        let html = '';
        orders.forEach(ord => {
            const dateStr = ord.timestamp ? new Date(ord.timestamp).toLocaleString() : 'Fecha no disponible';
            const imgPreview = ord.paymentReference && ord.paymentReference.startsWith('http') 
                ? `<a href="${ord.paymentReference}" target="_blank" class="text-xs text-cyber-neonCyan underline flex items-center space-x-1 mt-1"><i class="fa-solid fa-image"></i><span>Ver Comprobante</span></a>`
                : `<span class="text-xs text-gray-500">Ref: ${ord.paymentReference || 'N/A'}</span>`;

            let statusBadge = '';
            const currentStatus = (ord.status || '').toLowerCase();
            const isProcessed = currentStatus === 'verificada' || currentStatus === 'completada' || currentStatus === 'rechazada';

            if (currentStatus === 'completada' || currentStatus === 'verificada') {
                statusBadge = `<span class="inline-block px-2.5 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 font-bold text-[10px] uppercase">VERIFICADA</span>`;
            } else if (currentStatus === 'rechazada') {
                statusBadge = `<span class="inline-block px-2.5 py-1 rounded-full bg-red-500/20 text-red-400 border border-red-500/30 font-bold text-[10px] uppercase">RECHAZADA</span>`;
            } else {
                statusBadge = `<span class="inline-block px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-bold text-[10px] uppercase animate-pulse">EN VERIFICACIÓN</span>`;
            }

            let actionButtonsHtml = isProcessed 
                ? `<span class="text-[10px] text-gray-500 italic bg-cyber-card px-3 py-1.5 rounded-xl border border-cyber-border">Procesada</span>`
                : `
                    <div class="flex space-x-2">
                        <button onclick="updateOrderStatus('${ord.refPath.path}', 'Verificada')" class="px-3 py-2 rounded-xl bg-green-600/25 border border-green-500/40 text-green-400 text-xs font-bold hover:bg-green-600 hover:text-white transition-all"><i class="fa-solid fa-check"></i></button>
                        <button onclick="updateOrderStatus('${ord.refPath.path}', 'Rechazada')" class="px-3 py-2 rounded-xl bg-red-600/25 border border-red-500/40 text-red-400 text-xs font-bold hover:bg-red-600 hover:text-white transition-all"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                `;

            html += `
                <div class="bg-cyber-dark p-5 rounded-2xl border border-cyber-border flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div class="space-y-1">
                        <div class="flex items-center space-x-2">
                            <span class="px-2 py-0.5 rounded bg-cyan-500/10 text-cyber-neonCyan text-[10px] font-bold uppercase">${ord.game || 'Juego'}</span>
                            <span class="text-xs text-gray-400">${dateStr}</span>
                            <span class="text-[10px] text-gray-500 font-mono">UID: ${ord.userId.substring(0, 6)}...</span>
                        </div>
                        <h4 class="font-bold text-white text-base">${ord.product}</h4>
                        
                        <div class="bg-cyber-card p-2.5 rounded-xl border border-cyber-border/80 my-1 space-y-0.5">
                            <p class="text-xs text-gray-300">ID del Jugador: <span class="text-cyber-neonCyan font-mono font-bold text-sm select-all">${ord.playerId || 'No especificado'}</span></p>
                            ${ord.playerName ? `<p class="text-xs text-gray-300">Nombre / Nickname: <span class="text-white font-bold">${ord.playerName}</span></p>` : ''}
                        </div>

                        <p class="text-xs text-gray-400">Método de Pago: <span class="uppercase font-semibold text-white">${ord.paymentMethod}</span></p>
                        ${ord.reason ? `<p class="text-xs text-pink-400 mt-1">Motivo: ${ord.reason}</p>` : ''}
                        ${imgPreview}
                    </div>
                    <div class="flex items-center space-x-4 w-full md:w-auto justify-between md:justify-end border-t md:border-t-0 pt-3 md:pt-0 border-cyber-border">
                        <div class="text-right space-y-1">
                            <span class="font-orbitron font-bold text-white text-base block">$${Number(ord.price || 0).toFixed(2)}</span>
                            ${statusBadge}
                        </div>
                        <div>${actionButtonsHtml}</div>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    } catch (e) {
        console.error("Error cargando órdenes:", e);
        container.innerHTML = `<div class="p-8 text-center text-red-400 text-xs">Error al cargar órdenes de los usuarios.</div>`;
    }
};

window.updateOrderStatus = async function(docPath, newStatus) {
    if (!db) return;
    let reasonText = newStatus === 'Verificada' 
        ? "¡Tu recarga ha sido verificada y acreditada exitosamente en tu cuenta del juego!" 
        : "Comprobante no válido o ID incorrecto.";

    if (newStatus === 'Rechazada') {
        const customReason = prompt("Ingresa el motivo del rechazo:", reasonText);
        if (customReason === null) return;
        reasonText = customReason || reasonText;
    } else {
        const customReason = prompt("Ingresa el mensaje de motivo para el usuario:", reasonText);
        if (customReason !== null) reasonText = customReason || reasonText;
    }

    try {
        const orderRef = doc(db, docPath);
        const orderSnap = await getDoc(orderRef);
        let targetUid = 'anonymous-user';
        
        if (orderSnap.exists()) {
            const segs = orderRef.path.split('/');
            const uIdx = segs.indexOf('users');
            if (uIdx !== -1 && segs[uIdx + 1]) targetUid = segs[uIdx + 1];
        }

        await updateDoc(orderRef, { 
            status: newStatus,
            reason: reasonText 
        });

        const notifCol = collection(db, 'artifacts', appId, 'notifications');

        if (newStatus === 'Verificada') {
            await addDoc(notifCol, {
                target: targetUid, category: 'success',
                title: '¡Recarga Exitosa y Verificada!',
                body: reasonText,
                timestamp: new Date().toISOString()
            });
            showNotification("Aprobada", "Orden verificada con éxito.", "success");
        } else if (newStatus === 'Rechazada') {
            await addDoc(notifCol, {
                target: targetUid, category: 'failed',
                title: 'Recarga Rechazada',
                body: reasonText,
                timestamp: new Date().toISOString()
            });
            showNotification("Rechazada", "Orden rechazada.", "warning");
        }
        loadAdminOrders();
        if (typeof loadAdminActiveLoadingUsers === 'function') loadAdminActiveLoadingUsers();
    } catch (e) {
        console.error("Error al actualizar orden:", e);
        showNotification("Error", "No se pudo actualizar la orden.", "error");
    }
};

// ==========================================
// 3. GESTIÓN DE BILLETERA
// ==========================================
window.loadAdminWalletRequests = async function() {
    const container = document.getElementById('admin-wallet-requests-container');
    if (!container || !db) return;

    container.innerHTML = `<div class="p-8 text-center text-gray-400 text-xs"><i class="fa-solid fa-spinner fa-spin text-cyber-neonCyan"></i> Cargando solicitudes...</div>`;

    try {
        const querySnapshot = await getDocs(collectionGroup(db, 'wallet_transactions'));
        let allRequests = [];

        querySnapshot.forEach(docSnap => {
            const data = docSnap.data();
            const segs = docSnap.ref.path.split('/');
            const uIdx = segs.indexOf('users');
            let userId = 'anonymous';
            if (uIdx !== -1 && segs[uIdx + 1]) userId = segs[uIdx + 1];
            allRequests.push({ id: docSnap.id, userId, refPath: docSnap.ref, ...data });
        });

        allRequests.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

        if (allRequests.length === 0) {
            container.innerHTML = `<div class="p-6 text-center text-gray-500 text-xs">No hay solicitudes de saldo.</div>`;
            return;
        }

        let html = '';
        allRequests.forEach(tx => {
            const isDeposit = tx.type === "DEPOSITO";
            const badgeClass = isDeposit ? 'text-green-400 bg-green-950/30 border-green-500/30' : 'text-amber-400 bg-amber-950/30 border-amber-500/30';
            const statusColor = tx.status === 'COMPLETADO' ? 'text-green-400' : 'text-amber-400';
            const dateStr = tx.timestamp ? new Date(tx.timestamp).toLocaleString() : 'Reciente';

            html += `
                <div class="bg-cyber-dark p-5 rounded-2xl border border-cyber-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div class="space-y-1">
                        <div class="flex items-center space-x-2">
                            <span class="px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${badgeClass}">${tx.type}</span>
                            <span class="text-[10px] text-gray-400 font-mono">UID: ${tx.userId.substring(0, 8)}...</span>
                            <span class="text-[10px] text-gray-500">${dateStr}</span>
                        </div>
                        <h4 class="font-bold text-white text-sm">${tx.bank || 'Banco'} - <span class="text-cyber-neonCyan">$${(tx.amount || 0).toFixed(2)}</span></h4>
                        <p class="text-xs text-gray-300">Estado: <strong class="${statusColor}">${tx.status || 'PENDIENTE'}</strong></p>
                    </div>
                    <div>
                        ${tx.status !== 'COMPLETADO' ? `
                            <button onclick="approveWalletTransaction('${tx.userId}', '${tx.id}', ${tx.amount}, '${tx.type}')" class="px-4 py-2 rounded-xl bg-cyber-neonCyan text-black font-bold text-xs hover:opacity-95 shadow-neon-cyan">
                                <i class="fa-solid fa-check mr-1"></i> Aprobar
                            </button>
                        ` : `<span class="px-3 py-1 rounded-full text-xs font-bold bg-green-500/20 text-green-400 border border-green-500/30">Completado</span>`}
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    } catch (e) {
        console.error(e);
    }
};

window.approveWalletTransaction = async function(userId, txId, amount, type) {
    if (!db) return;
    try {
        const userRef = doc(db, 'artifacts', appId, 'users', userId);
        const txRef = doc(db, 'artifacts', appId, 'users', userId, 'wallet_transactions', txId);

        const userDoc = await getDoc(userRef);
        let currentSaldo = userDoc.exists() ? (userDoc.data().saldo || 0) : 0;
        let newSaldo = type === "DEPOSITO" ? currentSaldo + amount : currentSaldo - amount;

        await setDoc(userRef, { saldo: newSaldo }, { merge: true });
        await updateDoc(txRef, { status: "COMPLETADO" });

        const notifCol = collection(db, 'artifacts', appId, 'notifications');
        await addDoc(notifCol, {
            target: userId, category: 'success',
            title: '¡Depósito Aprobado!',
            body: `Tu solicitud por $${amount.toFixed(2)} ha sido aprobada. Saldo: $${newSaldo.toFixed(2)}.`,
            timestamp: new Date().toISOString()
        });

        showNotification("¡Aprobado!", `Saldo actualizado ($${newSaldo.toFixed(2)}).`, "success");
        loadAdminWalletRequests();
    } catch (e) {
        showNotification("Error", "No se pudo aprobar.", "error");
    }
};

window.addManualBalanceToUser = async function() {
    const userId = document.getElementById('admin-manual-uid').value;
    const amountInput = document.getElementById('admin-manual-amount');
    const reasonInput = document.getElementById('admin-manual-reason');
    
    const amount = parseFloat(amountInput ? amountInput.value : 0);
    const reason = reasonInput ? reasonInput.value.trim() : 'Abono manual del Admin';

    if (!userId || !amount || amount <= 0) {
        showNotification("Atención", "Selecciona un usuario y monto válido.", "warning");
        return;
    }

    try {
        const userRef = doc(db, 'artifacts', appId, 'users', userId);
        const walletCol = collection(db, 'artifacts', appId, 'users', userId, 'wallet_transactions');

        const userDoc = await getDoc(userRef);
        let currentSaldo = userDoc.exists() ? (userDoc.data().saldo || 0) : 0;
        let newSaldo = currentSaldo + amount;

        await setDoc(userRef, { saldo: newSaldo }, { merge: true });
        await addDoc(walletCol, {
            type: "DEPOSITO", amount, bank: `Manual: ${reason}`, status: "COMPLETADO", timestamp: new Date().toISOString()
        });

        const notifCol = collection(db, 'artifacts', appId, 'notifications');
        await addDoc(notifCol, {
            target: userId, category: 'success',
            title: '¡Saldo Abonado por Admin!',
            body: `Se acreditaron $${amount.toFixed(2)}. Motivo: ${reason}`,
            timestamp: new Date().toISOString()
        });

        amountInput.value = '';
        reasonInput.value = '';
        showNotification("¡Acreditado!", `Se sumaron $${amount.toFixed(2)}.`, "success");
        loadAdminWalletRequests();
    } catch (e) {
        showNotification("Error", "No se pudo acreditar.", "error");
    }
};

// ==========================================
// 4. GESTIÓN DE CHATS
// ==========================================
window.loadAdminUsersList = async function() {
    const listContainer = document.getElementById('admin-users-list');
    if (!listContainer || !db) return;

    try {
        const querySnapshot = await getDocs(collectionGroup(db, 'chat_messages'));
        let uniqueUsers = new Set();
        querySnapshot.forEach(docSnap => {
            const segs = docSnap.ref.path.split('/');
            const uIdx = segs.indexOf('users');
            if (uIdx !== -1 && segs[uIdx + 1]) uniqueUsers.add(segs[uIdx + 1]);
        });

        if (uniqueUsers.size === 0) {
            listContainer.innerHTML = `<span class="text-xs text-gray-500">No hay chats activos.</span>`;
            return;
        }

        let usersHtml = '';
        uniqueUsers.forEach(uid => {
            usersHtml += `
                <div onclick="selectUserForChat('${uid}')" class="p-3 rounded-xl bg-cyber-dark border border-cyber-border hover:border-cyber-neonCyan cursor-pointer transition-all flex items-center justify-between">
                    <div>
                        <p class="font-bold text-white text-xs">Cliente</p>
                        <p class="text-[10px] text-gray-400 truncate max-w-[180px]">${uid}</p>
                    </div>
                    <i class="fa-solid fa-chevron-right text-xs text-gray-500"></i>
                </div>
            `;
        });
        listContainer.innerHTML = usersHtml;
    } catch (e) {
        console.error(e);
    }
};

window.selectUserForChat = function(userId) {
    activeSelectedUserId = userId;
    document.getElementById('active-chat-user-title').innerText = `Chat con Cliente`;
    document.getElementById('active-chat-user-id').innerText = `UID: ${userId}`;

    const container = document.getElementById('admin-chat-messages');
    container.innerHTML = `<div class="p-4 text-center text-gray-400 text-xs"><i class="fa-solid fa-spinner fa-spin text-cyber-neonCyan"></i> Cargando chat...</div>`;

    if (unsubscribeChat) unsubscribeChat();

    const chatCol = collection(db, 'artifacts', appId, 'users', userId, 'chat_messages');
    unsubscribeChat = onSnapshot(chatCol, (snapshot) => {
        let messages = [];
        snapshot.forEach(d => messages.push({ id: d.id, ...d.data() }));
        messages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

        let html = '';
        if (messages.length === 0) {
            container.innerHTML = `<div class="text-center text-xs text-gray-500 my-auto">No hay mensajes.</div>`;
            return;
        }

        messages.forEach(msg => {
            const isUser = msg.sender === 'user';
            let senderLabel = isUser ? 'Cliente' : (msg.sender === 'bot' ? 'BOT' : 'Soporte');
            let bgClass = isUser ? 'self-start bg-cyber-card border-cyber-border text-gray-300' : 'self-end bg-pink-950/40 border-pink-500/40 text-white';
            let imgHtml = msg.image ? `<a href="${msg.image}" target="_blank"><img src="${msg.image}" class="mt-2 rounded-xl max-h-40 object-cover border border-cyber-border"></a>` : '';
            
            html += `
                <div class="${bgClass} border p-3 rounded-2xl max-w-[80%] text-xs space-y-1">
                    <span class="font-bold text-cyber-neonCyan block">${senderLabel}</span>
                    <p>${msg.text}</p>${imgHtml}
                </div>
            `;
        });
        container.innerHTML = html;
        container.scrollTop = container.scrollHeight;
    });
};

window.sendAdminReply = async function() {
    if (!activeSelectedUserId) return;
    const input = document.getElementById('admin-chat-input');
    const text = input ? input.value.trim() : '';
    if (!text) return;

    try {
        await addDoc(collection(db, 'artifacts', appId, 'users', activeSelectedUserId, 'chat_messages'), {
            sender: 'support', text, image: null, timestamp: new Date().toISOString()
        });
        input.value = '';
    } catch (e) {
        console.error(e);
    }
};

window.handleAdminChatKey = function(e) {
    if (e.key === 'Enter') sendAdminReply();
};

window.registerPlayerInDB = async function() {
    const idInput = document.getElementById('admin-reg-id');
    const nameInput = document.getElementById('admin-reg-name');
    const levelInput = document.getElementById('admin-reg-level');
    const avatarInput = document.getElementById('admin-reg-avatar');
    const createdAtInput = document.getElementById('admin-reg-created-at');

    const playerId = idInput ? idInput.value.trim() : '';
    const playerName = nameInput ? nameInput.value.trim() : '';
    const playerLevel = parseInt(levelInput ? levelInput.value : 1) || 1;
    const playerAvatar = avatarInput ? avatarInput.value.trim() : '';
    const yearValue = createdAtInput ? createdAtInput.value.trim() : new Date().getFullYear().toString();

    if (!playerId || !playerName) {
        showNotification("Atención", "Ingresa al menos el ID y el Nombre del jugador.", "warning");
        return;
    }

    if (!db) {
        showNotification("Error", "Base de datos no inicializada.", "error");
        return;
    }

    const currentYear = new Date().getFullYear();
    const registeredYear = parseInt(yearValue) || currentYear;
    let diffYears = currentYear - registeredYear;
    if (diffYears < 0) diffYears = 0;

    const finalAgeText = `${diffYears} ${diffYears === 1 ? 'Año' : 'Años'}`;

    try {
        const playerData = {
            playerId: playerId,
            name: playerName,
            level: playerLevel,
            avatar: playerAvatar || 'https://via.placeholder.com/80',
            created_at: yearValue,
            accountAgeDisplay: finalAgeText,
            updatedAt: new Date().toISOString()
        };

        await setDoc(doc(db, 'players_db', playerId), playerData, { merge: true });

        showNotification("¡Registrado!", `Jugador ${playerName} guardado. Antigüedad: ${finalAgeText}.`, "success");

        idInput.value = '';
        nameInput.value = '';
        levelInput.value = '';
        if (avatarInput) avatarInput.value = '';
        if (createdAtInput) createdAtInput.value = '';

    } catch (e) {
        console.error("Error guardando jugador:", e);
        showNotification("Error", "No se pudo registrar el jugador.", "error");
    }
};

// ==========================================
// 6. GESTIÓN DE PRECIOS, SECCIONES Y SINCRONIZACIÓN DESDE INDEX
// ==========================================
function guessFreeFireCategory(item) {
    if (item && item.category && FREEFIRE_CATEGORIES.includes(item.category)) {
        return item.category;
    }
    const raw = `${item?.category || ''} ${item?.name || ''} ${item?.id || ''}`.toLowerCase();
    if (raw.includes('caja')) return 'Cajas EVO';
    if (raw.includes('booyah')) return 'Booyah';
    if (raw.includes('token')) return 'Tokens EVO';
    if (raw.includes('oferta') || raw.includes('semanal') || raw.includes('mensual') || raw.includes('pase')) return 'Ofertas';
    return 'Diamantes';
}

function collectIndexProductsForGame(gameKey) {
    const found = [];
    const candidates = [
        window.catalogProducts?.[gameKey],
        window.productsCatalog?.[gameKey],
        window.storeProducts?.[gameKey],
        window.gameProducts?.[gameKey],
        window.allProducts?.[gameKey]
    ];

    candidates.forEach((arr) => {
        if (Array.isArray(arr)) {
            arr.forEach((p) => found.push({ ...p }));
        }
    });

    const localKeys = [
        `zenith_catalog_${gameKey}`,
        `zenith_products_${gameKey}`,
        `catalog_${gameKey}`
    ];

    localKeys.forEach((k) => {
        try {
            const raw = localStorage.getItem(k);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                parsed.forEach((p) => found.push({ ...p }));
            } else if (parsed && Array.isArray(parsed.items)) {
                parsed.items.forEach((p) => found.push({ ...p }));
            }
        } catch (err) {}
    });

    const uniqueMap = new Map();
    found.forEach((item, idx) => {
        if (!item) return;
        const id = String(item.id || `${gameKey}-idx-${idx}`).trim();
        const name = String(item.name || item.title || id).trim();
        const price = Number(item.price ?? 0);
        const category = gameKey === 'freefire' ? guessFreeFireCategory(item) : (item.category || null);
        uniqueMap.set(id, {
            id,
            name,
            price: isNaN(price) ? 0 : price,
            category,
            status: item.status === 'agotado' ? 'agotado' : 'disponible',
            paypalUrl: item.paypalUrl || ''
        });
    });

    return Array.from(uniqueMap.values());
}

window.selectFreeFireAdminSection = function(sectionName) {
    if (!FREEFIRE_CATEGORIES.includes(sectionName)) return;
    activeFreeFireSection = sectionName;
    const gameKey = document.getElementById('admin-game-select')?.value || 'freefire';
    renderCatalogAdminView(gameKey, currentCatalogItemsMap[gameKey] || []);
};

window.syncCatalogWithIndex = async function(gameKey) {
    if (!db || !gameKey) return;
    const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);

    try {
        const docSnap = await getDoc(docRef);
        let currentItems = docSnap.exists() && Array.isArray(docSnap.data().items)
            ? [...docSnap.data().items]
            : [...(baseCatalogPrices[gameKey] || [])];

        const indexItems = collectIndexProductsForGame(gameKey);
        const byId = new Map();

        // Conserva primero los productos actuales en Firestore/catálogo
        currentItems.forEach((item) => {
            if (!item || !item.id) return;
            byId.set(String(item.id), {
                ...item,
                category: gameKey === 'freefire' ? guessFreeFireCategory(item) : (item.category || null)
            });
        });

        // Agrega productos que existan en index y aún no estén en el catálogo admin para poder revisarlos o borrarlos
        indexItems.forEach((idxItem) => {
            if (!byId.has(String(idxItem.id))) {
                byId.set(String(idxItem.id), idxItem);
            }
        });

        const mergedItems = Array.from(byId.values());
        await setDoc(docRef, {
            items: mergedItems,
            syncedFromIndexAt: new Date().toISOString()
        }, { merge: true });

        currentCatalogItemsMap[gameKey] = mergedItems;
        discountCatalogCache[gameKey] = mergedItems;
        renderCatalogAdminView(gameKey, mergedItems);

        showNotification(
            "Sincronizado",
            `Catálogo de ${DISCOUNT_GAME_LABELS[gameKey] || gameKey} sincronizado (${mergedItems.length} productos). Ya puedes borrar cualquiera.`,
            "success"
        );
    } catch (e) {
        console.error("Error sincronizando con index:", e);
        showNotification("Error", "No se pudo sincronizar con index.", "error");
    }
};

function renderCatalogAdminView(gameKey, items) {
    const container = document.getElementById('admin-prices-list');
    if (!container) return;

    const isFreeFire = gameKey === 'freefire';
    const filteredEntries = items
        .map((item, realIndex) => ({ item, realIndex }))
        .filter(({ item }) => {
            if (!isFreeFire) return true;
            return guessFreeFireCategory(item) === activeFreeFireSection;
        });

    const tabsHtml = isFreeFire ? `
        <div class="mb-5 overflow-x-auto pb-1">
            <div class="inline-flex items-center bg-[#0d1117] border border-cyber-border rounded-full p-1.5 gap-1">
                ${FREEFIRE_CATEGORIES.map((tab) => {
                    const isActive = activeFreeFireSection === tab;
                    const countInTab = items.filter((it) => guessFreeFireCategory(it) === tab).length;
                    const btnClasses = isActive
                        ? 'bg-white text-black font-bold shadow-sm'
                        : 'text-gray-300 hover:text-white font-semibold';
                    return `
                        <button type="button" onclick="selectFreeFireAdminSection('${tab}')" class="px-5 py-2 rounded-full text-xs transition-all whitespace-nowrap ${btnClasses}">
                            ${tab} <span class="ml-1 opacity-70 font-mono text-[10px]">(${countInTab})</span>
                        </button>
                    `;
                }).join('')}
            </div>
        </div>
    ` : '';

    let html = `
        <div class="flex flex-wrap justify-between items-center gap-3 mb-4">
            <div>
                <h4 class="font-bold text-white text-sm uppercase">
                    Catálogo de ${DISCOUNT_GAME_LABELS[gameKey] || gameKey}${isFreeFire ? ` · <span class="text-cyber-neonCyan">${activeFreeFireSection}</span>` : ''}
                </h4>
                <p class="text-[11px] text-gray-400">Edita nombre, categoría o precio, o borra productos sincronizados desde index.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <button type="button" onclick="syncCatalogWithIndex('${gameKey}')" class="px-3 py-2 rounded-xl bg-cyber-card border border-cyber-neonCyan/50 text-cyber-neonCyan hover:bg-cyber-neonCyan hover:text-black font-bold text-xs flex items-center space-x-1.5 transition-all">
                    <i class="fa-solid fa-rotate"></i><span>Sincronizar Index</span>
                </button>
                <button type="button" onclick="addNewProductToCatalog('${gameKey}')" class="px-3 py-2 rounded-xl bg-cyber-neonCyan text-black font-bold text-xs flex items-center space-x-1.5 shadow-neon-cyan">
                    <i class="fa-solid fa-plus"></i><span>Agregar Producto</span>
                </button>
            </div>
        </div>
        ${tabsHtml}
    `;

    if (filteredEntries.length === 0) {
        html += `<div class="p-6 bg-cyber-dark rounded-2xl border border-cyber-border text-center text-gray-400 text-xs">No hay productos en esta sección.</div>`;
        container.innerHTML = html;
        return;
    }

    filteredEntries.forEach(({ item, realIndex }) => {
        const isAgotado = item.status === 'agotado';
        const statusBadgeClass = isAgotado
            ? 'bg-red-500/20 text-red-400 border-red-500/30'
            : 'bg-green-500/20 text-green-400 border-green-500/30';
        const offerBadge = item.offerDuration
            ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">⏰ ${item.offerDuration}</span>`
            : '';

        const currentCat = isFreeFire ? guessFreeFireCategory(item) : (item.category || '');
        const categoryOptions = FREEFIRE_CATEGORIES.map((cat) => {
            const selected = currentCat.toLowerCase() === cat.toLowerCase() ? 'selected' : '';
            return `<option value="${cat}" ${selected}>${cat}</option>`;
        }).join('');

        const categorySelectorHtml = isFreeFire
            ? `<select id="category-input-${gameKey}-${realIndex}" class="bg-cyber-card border border-cyber-border rounded-xl px-2.5 py-1.5 text-amber-300 text-[11px] font-bold focus:outline-none focus:border-cyber-neonCyan">
                    ${categoryOptions}
               </select>`
            : '';

        html += `
            <div class="bg-cyber-dark p-4 rounded-2xl border border-cyber-border flex flex-col gap-3">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div class="flex-grow space-y-2">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[10px] text-cyber-neonCyan font-mono">${item.id}</span>
                            <span class="px-2 py-0.5 rounded-full text-[9px] font-bold border ${statusBadgeClass}">${item.status ? item.status.toUpperCase() : 'DISPONIBLE'}</span>
                            ${categorySelectorHtml}
                            ${offerBadge}
                        </div>
                        <input type="text" id="name-input-${gameKey}-${realIndex}" value="${(item.name || '').replace(/"/g, '&quot;')}" placeholder="Nombre del producto" class="w-full max-w-md bg-cyber-card border border-cyber-border rounded-xl px-3 py-2 text-white text-sm font-bold focus:outline-none focus:border-cyber-neonCyan">
                    </div>
                    <div class="flex items-center space-x-2 shrink-0">
                        <span class="text-xs text-gray-400 font-bold">$</span>
                        <input type="number" step="0.01" id="price-input-${gameKey}-${realIndex}" value="${item.price}" class="w-24 bg-cyber-card border border-cyber-border rounded-xl px-3 py-2 text-white text-xs font-bold font-orbitron focus:outline-none focus:border-cyber-neonCyan">
                        <button type="button" onclick="updateSinglePrice('${gameKey}', ${realIndex}, '${item.id}')" class="px-3.5 py-2 rounded-xl bg-cyber-neonCyan text-black font-bold text-xs hover:opacity-90 transition-all">Guardar</button>
                        <button type="button" onclick="toggleProductStatus('${gameKey}', ${realIndex})" class="px-3 py-2 rounded-xl bg-cyber-card border border-cyber-border text-amber-400 text-xs hover:border-amber-400 transition-all" title="Cambiar disponibilidad"><i class="fa-solid fa-ban"></i></button>
                        <button type="button" onclick="deleteCatalogItem('${gameKey}', ${realIndex})" class="px-3 py-2 rounded-xl bg-cyber-card border border-cyber-border text-red-400 text-xs hover:border-red-400 transition-all" title="Eliminar producto"><i class="fa-solid fa-trash"></i></button>
                    </div>
                </div>
                <div class="flex items-center space-x-2 pt-2 border-t border-cyber-border/50">
                    <span class="text-[10px] text-cyber-neonCyan font-bold uppercase"><i class="fa-brands fa-paypal mr-1"></i> Link PayPal:</span>
                    <input type="text" id="paypal-input-${gameKey}-${realIndex}" value="${(item.paypalUrl || '').replace(/"/g, '&quot;')}" placeholder="https://paypal.me/tuusuario/monto" class="flex-grow bg-cyber-card border border-cyber-border rounded-xl px-3 py-1.5 text-white text-xs font-mono">
                    <button type="button" onclick="updateSinglePaypalUrl('${gameKey}', ${realIndex})" class="px-3 py-1.5 rounded-xl bg-cyber-card border border-cyber-neonCyan/50 text-cyber-neonCyan text-xs font-bold hover:bg-cyber-neonCyan hover:text-black transition-all">Guardar Link</button>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
}

window.loadCatalogPricesForAdmin = async function() {
    const select = document.getElementById('admin-game-select');
    const container = document.getElementById('admin-prices-list');
    if (!select || !container || !db) return;

    const gameKey = select.value;
    container.innerHTML = `<div class="p-4 text-center text-gray-400 text-xs"><i class="fa-solid fa-spinner fa-spin text-cyber-neonCyan"></i> Sincronizando...</div>`;

    if (unsubscribeCatalogListener) {
        unsubscribeCatalogListener();
        unsubscribeCatalogListener = null;
    }

    const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);

    // Si el documento aún no existe en Firestore, lo inicializa una sola vez para que borrar funcione sin reaparecer
    try {
        const initialSnap = await getDoc(docRef);
        if (!initialSnap.exists()) {
            const indexItems = collectIndexProductsForGame(gameKey);
            const seedItems = indexItems.length > 0 ? indexItems : (baseCatalogPrices[gameKey] || []);
            await setDoc(docRef, { items: seedItems, initializedAt: new Date().toISOString() }, { merge: true });
        }
    } catch (err) {
        console.warn("No se pudo inicializar doc de precios:", err);
    }

    unsubscribeCatalogListener = onSnapshot(docRef, (docSnap) => {
        const items = docSnap.exists() && Array.isArray(docSnap.data().items)
            ? docSnap.data().items
            : (!docSnap.exists() ? (baseCatalogPrices[gameKey] || []) : []);

        currentCatalogItemsMap[gameKey] = items;
        discountCatalogCache[gameKey] = items;
        renderCatalogAdminView(gameKey, items);
    });
};

window.updateSinglePrice = async function(gameKey, index, itemId) {
    const nameInput = document.getElementById(`name-input-${gameKey}-${index}`);
    const priceInput = document.getElementById(`price-input-${gameKey}-${index}`);
    const categoryInput = document.getElementById(`category-input-${gameKey}-${index}`);

    if (!priceInput) return;

    const newName = nameInput ? nameInput.value.trim() : '';
    const newPrice = parseFloat(priceInput.value);

    if (!newName) {
        showNotification("Atención", "El nombre del producto no puede estar vacío.", "warning");
        return;
    }

    if (isNaN(newPrice) || newPrice < 0) {
        showNotification("Atención", "Precio no válido.", "warning");
        return;
    }

    try {
        const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);
        const docSnap = await getDoc(docRef);
        let items = docSnap.exists() && Array.isArray(docSnap.data().items) ? [...docSnap.data().items] : [...(baseCatalogPrices[gameKey] || [])];

        if (!items[index]) return;

        items[index].name = newName;
        items[index].price = newPrice;
        if (categoryInput && categoryInput.value) {
            items[index].category = categoryInput.value;
            activeFreeFireSection = categoryInput.value;
        }

        await setDoc(docRef, { items }, { merge: true });
        showNotification("¡Actualizado!", `"${newName}" guardado ($${newPrice.toFixed(2)}).`, "success");
    } catch (e) {
        console.error(e);
        showNotification("Error", "No se pudo actualizar el producto.", "error");
    }
};

window.updateSinglePaypalUrl = async function(gameKey, index) {
    const input = document.getElementById(`paypal-input-${gameKey}-${index}`);
    if (!input) return;
    const newPaypalUrl = input.value.trim();

    try {
        const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists() && Array.isArray(docSnap.data().items)) {
            let items = [...docSnap.data().items];
            items[index].paypalUrl = newPaypalUrl;
            await setDoc(docRef, { items }, { merge: true });
            if (typeof showNotification === 'function') {
                showNotification("¡Enlace Actualizado!", "El link de PayPal se guardó correctamente.", "success");
            }
        }
    } catch (e) {
        console.error(e);
        if (typeof showNotification === 'function') {
            showNotification("Error", "No se pudo guardar el enlace de PayPal.", "error");
        }
    }
};

window.addNewProductToCatalog = function(gameKey) {
    const modal = document.getElementById('addProductModal');
    if (!modal) return;
    modal.dataset.gameKey = gameKey;
    document.getElementById('modal-product-name').value = '';
    document.getElementById('modal-product-price').value = '';
    document.getElementById('modal-product-limit').value = 'Ilimitado';
    const offerInput = document.getElementById('modal-product-offer-duration');
    if (offerInput) offerInput.value = '';

    let extraContainer = document.getElementById('modal-extra-fields');
    if (!extraContainer) {
        extraContainer = document.createElement('div');
        extraContainer.id = 'modal-extra-fields';
        extraContainer.className = 'space-y-4 pt-2';
        const limitSelect = document.getElementById('modal-product-limit');
        limitSelect?.parentNode?.insertBefore(extraContainer, limitSelect.nextSibling);
    }

    let extraHtml = '';
    if (gameKey === 'freefire') {
        extraHtml += `
            <div class="space-y-1">
                <label class="block text-xs font-semibold text-gray-300 uppercase">Pestaña / Categoría:</label>
                <select id="modal-product-category" class="w-full bg-cyber-dark border border-cyber-border rounded-xl px-4 py-3 text-white text-xs focus:outline-none focus:border-cyber-neonCyan font-semibold">
                    ${FREEFIRE_CATEGORIES.map(c => `<option value="${c}" ${c === activeFreeFireSection ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
            </div>
        `;
    }

    if (gameKey === 'subscriptions') {
        extraHtml += `
            <div class="space-y-1">
                <label class="block text-xs font-semibold text-gray-300 uppercase">Duración de Cobro:</label>
                <select id="modal-product-duration-type" onchange="toggleCustomDurationInput()" class="w-full bg-cyber-dark border border-cyber-border rounded-xl px-4 py-3 text-white text-xs focus:outline-none focus:border-cyber-neonCyan font-semibold">
                    <option value="Año">Año (/Año)</option>
                </select>
            </div>
        `;
    }

    extraHtml += `
        <div id="modal-stock-input-wrapper" class="hidden space-y-1">
            <label class="block text-xs font-semibold text-gray-300 uppercase">Cantidad de Stock Disponible:</label>
            <input type="number" id="modal-product-stock-qty" placeholder="Ej. 10" min="1" class="w-full bg-cyber-dark border border-cyber-border rounded-xl px-4 py-3 text-white text-xs focus:outline-none focus:border-cyber-neonCyan">
        </div>
    `;
    extraContainer.innerHTML = extraHtml;

    const limitSelect = document.getElementById('modal-product-limit');
    limitSelect.onchange = function() {
        const stockWrapper = document.getElementById('modal-stock-input-wrapper');
        if (stockWrapper) {
            if (this.value === 'Limitado') {
                stockWrapper.classList.remove('hidden');
            } else {
                stockWrapper.classList.add('hidden');
            }
        }
    };

    modal.classList.remove('hidden');
};

window.toggleCustomDurationInput = function() {
    const durationType = document.getElementById('modal-product-duration-type')?.value;
    const customDaysWrapper = document.getElementById('modal-custom-days-wrapper');
    if (customDaysWrapper) {
        if (durationType === 'Personalizado') {
            customDaysWrapper.classList.remove('hidden');
        } else {
            customDaysWrapper.classList.add('hidden');
        }
    }
};

window.closeAddProductModal = function() {
    document.getElementById('addProductModal')?.classList.add('hidden');
};

window.submitNewProductModal = async function() {
    const modal = document.getElementById('addProductModal');
    if (!modal) return;
    const gameKey = modal.dataset.gameKey;
    const name = document.getElementById('modal-product-name').value.trim();
    const price = parseFloat(document.getElementById('modal-product-price').value);
    const limitType = document.getElementById('modal-product-limit').value;
    const offerDuration = document.getElementById('modal-product-offer-duration')?.value.trim() || null;
    const category = gameKey === 'freefire'
        ? (document.getElementById('modal-product-category')?.value || activeFreeFireSection || 'Diamantes')
        : null;
    
    let duration = 'Año';
    if (gameKey === 'subscriptions') {
        const dType = document.getElementById('modal-product-duration-type')?.value;
        duration = dType || 'Año';
    }

    const stockQty = parseInt(document.getElementById('modal-product-stock-qty')?.value) || 0;

    if (!name || isNaN(price) || price < 0) {
        showNotification("Atención", "Completa los campos correctamente.", "warning");
        return;
    }

    if (limitType === 'Limitado' && stockQty <= 0) {
        showNotification("Atención", "Ingresa una cantidad de stock válida.", "warning");
        return;
    }

    try {
        const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);
        const docSnap = await getDoc(docRef);
        let items = docSnap.exists() && Array.isArray(docSnap.data().items) ? [...docSnap.data().items] : [...(baseCatalogPrices[gameKey] || [])];
        
        let newProd = {
            id: `${gameKey}-${Date.now()}`,
            name,
            price,
            category,
            duration: gameKey === 'subscriptions' ? duration : null,
            stockType: limitType,
            stock: limitType === 'Limitado' ? stockQty : null,
            offerDuration: offerDuration || null,
            status: 'disponible'
        };

        items.push(newProd);
        if (gameKey === 'freefire' && category) {
            activeFreeFireSection = category;
        }
        await setDoc(docRef, { items }, { merge: true });
        closeAddProductModal();
        showNotification("¡Éxito!", "Producto agregado correctamente.", "success");
    } catch (e) {
        showNotification("Error", "No se pudo guardar.", "error");
    }
};

window.deleteCatalogItem = async function(gameKey, index) {
    if (!confirm("¿Eliminar este producto?")) return;
    try {
        const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);
        const docSnap = await getDoc(docRef);
        let items = docSnap.exists() && Array.isArray(docSnap.data().items)
            ? [...docSnap.data().items]
            : [...(currentCatalogItemsMap[gameKey] || baseCatalogPrices[gameKey] || [])];

        if (items[index]) {
            items.splice(index, 1);
            await setDoc(docRef, { items }, { merge: true });
            currentCatalogItemsMap[gameKey] = items;
            renderCatalogAdminView(gameKey, items);
            showNotification("Eliminado", "Producto removido.", "success");
        }
    } catch (e) {
        showNotification("Error", "No se pudo eliminar.", "error");
    }
};

window.toggleProductStatus = async function(gameKey, index) {
    try {
        const docRef = doc(db, 'artifacts', appId, 'config', `prices_${gameKey}`);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists() && Array.isArray(docSnap.data().items)) {
            let items = [...docSnap.data().items];
            items[index].status = (items[index].status === 'disponible') ? 'agotado' : 'disponible';
            await setDoc(docRef, { items }, { merge: true });
            showNotification("Estado Actualizado", `Producto ${items[index].status.toUpperCase()}`, "info");
        }
    } catch (e) {
        showNotification("Error", "No se pudo cambiar el estado.", "error");
    }
};

// ==========================================
// 7. ESTADÍSTICAS Y NOTIFICACIONES
// ==========================================
function updateAdminStats(orders) {
    const totalOrders = orders.length;
    const pendingOrders = orders.filter(o => (o.status || '').toLowerCase().includes('pendiente') || (o.status || '').toLowerCase().includes('verificaci')).length;
    const totalRevenue = orders.filter(o => ['verificada', 'completada'].includes((o.status || '').toLowerCase())).reduce((sum, o) => sum + Number(o.price || 0), 0);

    if (document.getElementById('stat-total-orders')) document.getElementById('stat-total-orders').innerText = totalOrders;
    if (document.getElementById('stat-pending-orders')) document.getElementById('stat-pending-orders').innerText = pendingOrders;
    if (document.getElementById('stat-total-revenue')) document.getElementById('stat-total-revenue').innerText = `$${totalRevenue.toFixed(2)}`;
}

function showNotification(title, msg, type = 'success') {
    const box = document.getElementById('notification-box');
    if (!box) return;
    document.getElementById('notif-title').innerText = title;
    document.getElementById('notif-msg').innerText = msg;
    box.classList.remove('translate-y-32', 'opacity-0');
    setTimeout(() => box.classList.add('translate-y-32', 'opacity-0'), 3500);
}

window.toggleNotifTargetInput = function() {
    const type = document.getElementById('admin-notif-type').value;
    const wrapper = document.getElementById('notif-user-target-wrapper');
    if (wrapper) {
        if (type === 'user') { wrapper.classList.remove('hidden'); loadClientsDropdown(); }
        else { wrapper.classList.add('hidden'); }
    }
};

window.sendSystemNotification = async function() {
    const type = document.getElementById('admin-notif-type').value;
    const targetUid = document.getElementById('admin-notif-target-uid')?.value.trim() || '';
    const category = document.getElementById('admin-notif-category').value;
    const title = document.getElementById('admin-notif-title').value.trim();
    const body = document.getElementById('admin-notif-body').value.trim();

    if (!title || !body || (type === 'user' && !targetUid)) {
        showNotification("Atención", "Completa los campos obligatorios.", "warning");
        return;
    }

    try {
        await addDoc(collection(db, 'artifacts', appId, 'notifications'), {
            target: type === 'global' ? 'global' : targetUid, category, title, body, timestamp: new Date().toISOString()
        });
        showNotification("¡Enviado!", "Notificación publicada.", "success");
        document.getElementById('admin-notif-title').value = '';
        document.getElementById('admin-notif-body').value = '';
    } catch (e) {
        showNotification("Error", "No se pudo enviar.", "error");
    }
};

window.loadClientsDropdown = async function() {
    const selectNotif = document.getElementById('admin-notif-target-uid');
    const selectManual = document.getElementById('admin-manual-uid');
    if ((!selectNotif && !selectManual) || !db) return;

    try {
        let clientsMap = new Map();
        const usersSnapshot = await getDocs(collection(db, 'artifacts', appId, 'users'));
        usersSnapshot.forEach(d => {
            const data = d.data();
            clientsMap.set(d.id, data.email || data.displayName || `Usuario (${d.id.substring(0, 8)})`);
        });

        let optionsHtml = `<option value="">-- Selecciona un cliente --</option>`;
        clientsMap.forEach((email, uid) => { optionsHtml += `<option value="${uid}">${email}</option>`; });
        
        if (selectNotif) selectNotif.innerHTML = optionsHtml;
        if (selectManual) selectManual.innerHTML = optionsHtml;
    } catch (e) {
        console.error(e);
    }
};

// ==========================================
// 8. GESTIÓN DE USUARIOS Y SALDOS
// ==========================================
window.loadAdminUsersBalance = async function() {
    const tableBody = document.getElementById("adminUsersBalanceTable");
    if (!tableBody || !db) return;

    tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-gray-400"><i class="fa-solid fa-spinner fa-spin text-xl text-cyber-neonCyan mr-2"></i>Calculando saldos...</td></tr>`;

    try {
        const snapshot = await getDocs(collection(db, 'artifacts', appId, 'users'));
        let usersList = [];

        for (const docSnap of snapshot.docs) {
            const userData = docSnap.data();
            const uid = docSnap.id;
            let totalSpent = 0;
            try {
                const ordersSnap = await getDocs(collection(db, 'artifacts', appId, 'users', uid, 'orders'));
                ordersSnap.forEach(ord => { if (ord.data().price) totalSpent += parseFloat(ord.data().price); });
            } catch (err) {}

            usersList.push({ uid, ...userData, totalSpent });
        }

        if (usersList.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-gray-500">No hay usuarios registrados.</td></tr>`;
            return;
        }

        usersList.sort((a, b) => (b.saldo || 0) - (a.saldo || 0));

        let html = '';
        usersList.forEach(user => {
            const saldo = parseFloat(user.saldo || 0);
            const totalSpent = parseFloat(user.totalSpent || 0);
            const isVerified = user.profileCompleted || user.email;
            const verifyBadge = isVerified 
                ? `<span class="px-2.5 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 text-[10px] font-bold">Verificado</span>`
                : `<span class="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] font-bold">Pendiente</span>`;

            html += `
                <tr class="border-b border-cyber-border hover:bg-cyber-dark/40 transition-colors">
                    <td class="p-3 text-white font-semibold flex items-center space-x-2">
                        <img src="${user.photoURL || 'https://via.placeholder.com/32'}" class="w-6 h-6 rounded-full border border-cyber-neonCyan object-cover">
                        <span>${user.displayName || 'Usuario Zenith'}</span>
                    </td>
                    <td class="p-3 text-cyber-neonCyan font-mono text-xs">${user.email || 'Sin correo'}</td>
                    <td class="p-3 text-center">${verifyBadge}</td>
                    <td class="p-3 text-right font-orbitron font-bold text-sm ${saldo > 0 ? 'text-cyber-neonGreen' : 'text-gray-400'}">$${saldo.toFixed(2)}</td>
                    <td class="p-3 text-right font-orbitron font-bold text-sm text-pink-400">$${totalSpent.toFixed(2)}</td>
                </tr>
            `;
        });
        tableBody.innerHTML = html;
    } catch (error) {
        tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-red-400">Error al cargar usuarios.</td></tr>`;
    }
};

window.verifyUserByEmail = async function() {
    const emailInput = document.getElementById('search-user-email');
    const emailToSearch = emailInput ? emailInput.value.trim().toLowerCase() : '';
    if (!emailToSearch) return;

    try {
        const snapshot = await getDocs(collection(db, 'artifacts', appId, 'users'));
        let foundUser = null, foundUid = null;

        snapshot.forEach(docSnap => {
            const data = docSnap.data();
            if (data.email && data.email.toLowerCase() === emailToSearch) {
                foundUser = data;
                foundUid = docSnap.id;
            }
        });

        if (!foundUser) {
            showNotification("No Encontrado", "El correo no está registrado.", "error");
            return;
        }

        let totalSpent = 0;
        try {
            const ordersSnap = await getDocs(collection(db, 'artifacts', appId, 'users', foundUid, 'orders'));
            ordersSnap.forEach(ord => { if (ord.data().price) totalSpent += parseFloat(ord.data().price); });
        } catch (err) {}

        document.getElementById('check-user-name').innerText = foundUser.displayName || 'Usuario Zenith';
        document.getElementById('check-user-email').innerText = foundUser.email;
        document.getElementById('check-user-photo').src = foundUser.photoURL || 'https://via.placeholder.com/40';
        document.getElementById('check-user-balance').innerText = `$${parseFloat(foundUser.saldo || 0).toFixed(2)}`;
        document.getElementById('check-user-spent').innerText = `$${totalSpent.toFixed(2)}`;
        document.getElementById('user-check-result').classList.remove('hidden');

        showNotification("Usuario Verificado", `Datos cargados para ${foundUser.email}`, "success");
    } catch (error) {
        showNotification("Error", "Fallo al consultar usuario.", "error");
    }
};

// ==========================================
// 9. ESCUCHADOR EN TIEMPO REAL
// ==========================================
function requestAdminNotificationPermission() {
    if ("Notification" in window) {
        if (Notification.permission !== "granted") {
            Notification.requestPermission();
        }
    }
}

function initAdminOrderListener() {
    if (!db) return;
    requestAdminNotificationPermission();

    onSnapshot(collectionGroup(db, 'orders'), (snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === "added") {
                const ord = change.doc.data();
                
                const orderTime = new Date(ord.timestamp || 0).getTime();
                const now = new Date().getTime();
                if (now - orderTime > 60000) return;

                const orderId = change.doc.id.substring(0, 8);
                const userEmail = ord.subEmail || ord.userEmail || "Cliente Zenith";
                const productName = ord.product || ord.game || "Recarga";
                const price = Number(ord.price || 0).toFixed(2);

                const title = "🚨 AVISO DE RECARGA / COMPRA";
                const body = `ID: ${orderId}\nCORREO: ${userEmail}\nPRODUCTO: ${productName}\nMONTO: $${price}`;

                if ("Notification" in window && Notification.permission === "granted") {
                    new Notification(title, {
                        body: body,
                        icon: "https://cdn-icons-png.flaticon.com/512/3176/3176363.png"
                    });
                }

                if (typeof showNotification === 'function') {
                    showNotification("Nueva Compra Detectada", `Producto: ${productName} ($${price})`, "success");
                }
                
                if (typeof loadAdminOrders === 'function') loadAdminOrders();
                if (typeof loadAdminActiveLoadingUsers === 'function') loadAdminActiveLoadingUsers();
            }
        });
    });
}

// ==========================================
// DICCIONARIO GEOGRÁFICO INTEGRAL DEL ECUADOR
// ==========================================
const ecuadorGeography = {
    Costa: {
        "Guayas": {
            "Pedro Carbo": ["Sabanilla", "Valle de la Virgen", "Pedro Carbo Centro"],
            "Guayaquil": ["Tarqui", "Pascuales", "Ximena", "Febres Cordero", "Chongón", "Posorja", "Tenguel"],
            "Daule": ["Daule Centro", "La Aurora", "Limonal", "Los Lojas", "El Salitre"],
            "Salitre": ["Salitre Centro", "Gral. Vernaza", "La Victoria", "Junquillal"],
            "Samborondón": ["Samborondón Centro", "La Puntilla", "Tarifa"],
            "Balzar": ["Balzar Centro"],
            "Colimes": ["Colimes Centro", "San Jacinto"],
            "Santa Lucía": ["Santa Lucía Centro"],
            "Lomas de Sargentillo": ["Lomas Centro"],
            "Nobol": ["Narcisa de Jesús"],
            "Palestina": ["Palestina Centro"],
            "Isidro Ayora": ["Isidro Ayora Centro"],
            "Milagro": ["Milagro Centro", "Chobo", "Mariscal Sucre"],
            "Durán": ["Eloy Alfaro", "El Recreo"],
            "El Empalme": ["Velasco Ibarra", "Guayas", "El Rosario"]
        },
        "Manabí": {
            "Portoviejo": ["Portoviejo Centro", "Crucita", "18 de Octubre", "Andrés de Vera", "Pichincha"],
            "Manta": ["Manta Centro", "Tarqui", "Los Esteros", "San Mateo", "El Aromo"],
            "Chone": ["Chone Centro", "Santa Rita", "Eloy Alfaro"],
            "Monte Cristi": ["Montecristi Centro", "La Pila"],
            "Jipijapa": ["Jipijapa Centro", "Puerto Cayo"],
            "Pedernales": ["Pedernales Centro", "Cojimíes"]
        },
        "Los Ríos": {
            "Babahoyo": ["Babahoyo Centro", "Barreiro", "Caracol", "La Unión", "Puebloviejo"],
            "Quevedo": ["Quevedo Centro", "San Camilo", "Viva Alfaro", "Venus del Río"],
            "Buena Fe": ["San Jacinto de Buena Fe", "Patricia Pilar"],
            "Vinces": ["Vinces Centro", "Antonio Sotomayor"],
            "Ventanas": ["Ventanas Centro", "Zapotal"]
        },
        "Santa Elena": {
            "Santa Elena": ["Santa Elena Centro", "Ballenita", "Manglaralto", "Montañita", "Colonche"],
            "Salinas": ["Salinas Centro", "Anconcito", "San José de Ancón"],
            "La Libertad": ["La Libertad Centro"]
        },
        "El Oro": {
            "Machala": ["Machala Centro", "Puerto Bolívar", "El Cambio"],
            "Huaquillas": ["Huaquillas Centro"],
            "Pasaje": ["Pasaje Centro", "Buenavista"]
        },
        "Esmeraldas": {
            "Esmeraldas": ["Esmeraldas Centro", "Vuelta Larga", "Tonsupa"],
            "Atacames": ["Atacames Centro", "Súa", "Tonsupa", "Same"]
        },
        "Santo Domingo de los Tsáchilas": {
            "Santo Domingo": ["Santo Domingo Centro", "Alluriquín", "Luz de América"],
            "La Concordia": ["La Concordia Centro", "Plan Piloto"]
        }
    },
    Sierra: {
        "Pichincha": {
            "Quito": ["Iñaquito", "Carcelén", "Quitumbe", "Calderón", "Cotocollao", "Cumbayá", "Tumbaco"],
            "Rumiñahui": ["Sangolquí", "San Rafael"]
        },
        "Azuay": {
            "Cuenca": ["Cuenca Centro", "El Sagrario", "Yanuncay", "Ricaurte", "Turi", "Sayausí"]
        },
        "Tungurahua": {
            "Ambato": ["Ambato Centro", "Atocha", "Ficoa", "Huachi Grande"],
            "Baños": ["Baños de Agua Santa"]
        }
    },
    Oriente: {
        "Napo": { "Tena": ["Tena Centro", "Ahuano"] },
        "Pastaza": { "Puyo": ["Puyo Centro", "Shell"] }
    },
    Insular: {
        "Galápagos": {
            "Santa Cruz": ["Puerto Ayora"],
            "San Cristóbal": ["Puerto Baquerizo Moreno"],
            "Isabela": ["Puerto Villamil"]
        }
    }
};

// ==========================================
// CONTROL DE CAMBIOS DINÁMICOS EN CASCADA
// ==========================================
window.onRegionChange = function(regionName) {
    const provinceSelect = document.getElementById('adminTopProvince');
    if (!provinceSelect) return;

    const provinces = ecuadorGeography[regionName] ? Object.keys(ecuadorGeography[regionName]) : [];
    provinceSelect.innerHTML = provinces.map(p => `<option value="${p}">${p}</option>`).join('');
    
    if (provinces.length > 0) window.onProvinceChange(provinces[0]);
};

window.onProvinceChange = function(provinceName) {
    const regionName = document.getElementById('adminTopRegion')?.value || 'Costa';
    const cantonSelect = document.getElementById('adminTopCanton');
    if (!cantonSelect) return;

    const cantons = (ecuadorGeography[regionName] && ecuadorGeography[regionName][provinceName]) 
        ? Object.keys(ecuadorGeography[regionName][provinceName]) 
        : [];
    
    cantonSelect.innerHTML = cantons.map(c => `<option value="${c}">${c}</option>`).join('');
    if (cantons.length > 0) window.onCantonChange(cantons[0]);
};

window.onCantonChange = function(cantonName) {
    const regionName = document.getElementById('adminTopRegion')?.value || 'Costa';
    const provinceName = document.getElementById('adminTopProvince')?.value || 'Guayas';
    const sectorSelect = document.getElementById('adminTopSector');
    if (!sectorSelect) return;

    const sectors = (ecuadorGeography[regionName] && ecuadorGeography[regionName][provinceName] && ecuadorGeography[regionName][provinceName][cantonName])
        ? ecuadorGeography[regionName][provinceName][cantonName]
        : [cantonName];

    sectorSelect.innerHTML = sectors.map(s => `<option value="${s}">${s}</option>`).join('');
};

document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('adminTopRegion')) {
        window.onRegionChange('Costa');
    }
});

// ==========================================
// 10. GESTIÓN DEL TOP VIP CON BADGE DE VERIFICACIÓN
// ==========================================
window.loadAdminTopBuyers = function() {
    if (!db) return;
    
    const selectedFilter = document.getElementById('adminTopCityFilter')?.value.trim() || 'Sabanilla';
    const cleanKey = selectedFilter.replace(/\s+/g, '_');
    const topRef = doc(db, 'artifacts', appId, 'config', `top_ranking_${cleanKey}`);
    
    onSnapshot(topRef, async (docSnap) => {
        const tableBody = document.getElementById('adminTopBuyersTableBody');
        if (!tableBody) return;

        if (!docSnap.exists() || !docSnap.data().buyers || docSnap.data().buyers.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-gray-500">No hay registros para <strong>${selectedFilter}</strong>.</td></tr>`;
            return;
        }

        const buyers = docSnap.data().buyers;
        const medals = ["🥇", "🥈", "🥉"];
        let html = '';

        buyers.forEach((buyer, index) => {
            const verifiedBadge = buyer.verified ? `<i class="fa-solid fa-circle-check text-cyan-400 ml-1" title="Verificado"></i>` : '';
            
            html += `
                <tr class="border-b border-cyber-border hover:bg-cyber-dark/40 transition-colors text-xs">
                    <td class="p-3 font-bold text-amber-400 text-sm">${medals[index] || `#${index + 1}`}</td>
                    <td class="p-3 font-bold text-white flex items-center">${buyer.name} ${verifiedBadge}</td>
                    <td class="p-3 text-[10px] text-gray-300 font-mono">${buyer.sector}</td>
                    <td class="p-3 font-orbitron font-bold text-cyber-neonGreen">$${parseFloat(buyer.total || 0).toFixed(2)}</td>
                    <td class="p-3 text-center">
                        <button onclick="removeBuyerFromTop('${buyer.name}', '${selectedFilter}')" class="px-3 py-1.5 rounded-lg bg-red-600/20 border border-red-500/40 text-red-400 hover:bg-red-600 hover:text-white transition-all text-xs font-bold">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        });
        tableBody.innerHTML = html;
    });
};

window.addOrUpdateTopBuyer = async function() {
    const name = document.getElementById('adminTopName')?.value.trim().toUpperCase() || '';
    const region = document.getElementById('adminTopRegion')?.value || 'Costa';
    const province = document.getElementById('adminTopProvince')?.value || 'Guayas';
    const canton = document.getElementById('adminTopCanton')?.value || 'Pedro Carbo';
    const sector = document.getElementById('adminTopSector')?.value || 'Sabanilla';
    const amount = parseFloat(document.getElementById('adminTopAmount')?.value || 0);
    const verified = document.getElementById('adminTopVerified')?.checked || false;

    if (!name || isNaN(amount) || amount <= 0) {
        alert("Ingresa un nombre de usuario y un valor válido.");
        return;
    }

    const keyName = sector.replace(/\s+/g, '_');

    try {
        const topRef = doc(db, 'artifacts', appId, 'config', `top_ranking_${keyName}`);
        const docSnap = await getDoc(topRef);
        
        let currentBuyers = docSnap.exists() && docSnap.data().buyers ? docSnap.data().buyers : [];

        const existingIndex = currentBuyers.findIndex(b => b.name.toUpperCase() === name);
        if (existingIndex !== -1) {
            currentBuyers[existingIndex] = { name, region, province, canton, sector, total: amount, verified };
        } else {
            currentBuyers.push({ name, region, province, canton, sector, total: amount, verified });
        }

        currentBuyers.sort((a, b) => b.total - a.total);

        await setDoc(topRef, { locationKey: sector, canton, province, region, buyers: currentBuyers }, { merge: true });

        document.getElementById('adminTopName').value = '';
        document.getElementById('adminTopAmount').value = '';
        document.getElementById('adminTopVerified').checked = false;

        const filterInput = document.getElementById('adminTopCityFilter');
        if (filterInput) {
            filterInput.value = sector;
            loadAdminTopBuyers();
        }

        if (typeof showNotification === 'function') {
            showNotification("¡Guardado!", `VIP registrado con verificación en ${sector}.`, "success");
        }
    } catch (e) {
        console.error("Error guardando Top VIP:", e);
    }
};

window.removeBuyerFromTop = async function(userName, locationKey) {
    if (!confirm(`¿Remover a ${userName} de ${locationKey}?`)) return;

    try {
        const cleanKey = locationKey.replace(/\s+/g, '_');
        const topRef = doc(db, 'artifacts', appId, 'config', `top_ranking_${cleanKey}`);
        const docSnap = await getDoc(topRef);

        if (!docSnap.exists()) return;

        let currentBuyers = docSnap.data().buyers || [];
        currentBuyers = currentBuyers.filter(b => b.name.toUpperCase() !== userName.toUpperCase());

        await setDoc(topRef, { buyers: currentBuyers }, { merge: true });
        if (typeof showNotification === 'function') showNotification("Removido", "Usuario borrado del ranking.", "info");
    } catch (e) {
        console.error(e);
    }
};

// ==========================================
// CONTROL DE APAGADO Y ENCENDIDO REMOTO (ADMIN)
// ==========================================
window.toggleWebsitePower = async function(turnOn) {
    if (!auth || !auth.currentUser) {
        showNotification("Acceso Denegado", "Debes iniciar sesión como administrador.", "error");
        return;
    }

    try {
        const statusRef = doc(db, 'artifacts', appId, 'settings', 'status');
        const customMessage = document.getElementById('admin-maintenance-msg')?.value || "HOLA ESTIMADO USUARIO ESTA PAGINA WEB ESTA EN MATENIMIENTO O CERRADO POR HORA LA PAGINA SE ABRE SI EL ADMINISTRADOR LO DESEA";

        await setDoc(statusRef, {
            status: turnOn ? 'on' : 'off',
            closed: !turnOn,
            message: customMessage,
            updatedAt: new Date().toISOString(),
            updatedBy: auth.currentUser.email
        }, { merge: true });

        if (turnOn) {
            showNotification("¡Sistema Encendido!", "La página web está operando con normalidad.", "success");
        } else {
            showNotification("¡Sistema Apagado!", "La página web ha sido puesta en mantenimiento.", "error");
        }
    } catch (err) {
        console.error("Error al cambiar estado de la web:", err);
        showNotification("Error", "No se pudo actualizar el estado de la web.", "error");
    }
};

// ==========================================
// GESTIÓN DE USUARIOS CON PANTALLA DE CARGA ACTIVA
// ==========================================
window.loadAdminActiveLoadingUsers = async function() {
    const tableBody = document.getElementById('admin-active-loading-table-body');
    if (!tableBody || !db) return;

    tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-gray-400"><i class="fa-solid fa-spinner fa-spin text-cyan-400 mr-2"></i>Buscando órdenes pendientes...</td></tr>`;

    try {
        const querySnapshot = await getDocs(collectionGroup(db, 'orders'));
        let activeOrders = [];

        querySnapshot.forEach(docSnap => {
            const data = docSnap.data();
            const status = (data.status || '').toLowerCase();
            if (status.includes('pendiente') || status.includes('verificaci') || status.includes('recargando')) {
                const segs = docSnap.ref.path.split('/');
                const uIdx = segs.indexOf('users');
                let userId = uIdx !== -1 && segs[uIdx + 1] ? segs[uIdx + 1] : 'unknown';
                activeOrders.push({ id: docSnap.id, userId, refPath: docSnap.ref.path, ...data });
            }
        });

        if (activeOrders.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-gray-500">No hay usuarios con pantalla de carga activa en este momento.</td></tr>`;
            return;
        }

        let html = '';
        activeOrders.forEach(ord => {
            const rowId = `row-order-${ord.id}`;
            html += `
                <tr id="${rowId}" class="border-b border-cyber-border hover:bg-cyber-dark/40 transition-colors">
                    <td class="p-3 text-white font-mono text-[10px]">
                        <span class="font-bold text-cyber-neonCyan block">${ord.userEmail || 'Cliente Zenith'}</span>
                        <span class="text-gray-500">UID: ${ord.userId.substring(0, 8)}...</span>
                    </td>
                    <td class="p-3">
                        <span class="font-bold text-white block">${ord.product}</span>
                        <span class="text-[10px] text-gray-400">${ord.game} ($${(ord.price || 0).toFixed(2)})</span>
                    </td>
                    <td class="p-3 font-mono text-amber-400 font-bold">${ord.playerId || 'N/A'}</td>
                    <td class="p-3">
                        <input type="text" id="reason-${ord.id}" placeholder="Escribe el motivo..." value="¡Tu recarga ha sido verificada con éxito!" class="w-full bg-cyber-dark border border-cyber-border rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-cyber-neonCyan">
                    </td>
                    <td class="p-3 text-center space-x-2 whitespace-nowrap">
                        <button onclick="resolveActiveLoadingOrder('${ord.refPath}', '${ord.id}', 'Verificada')" class="px-3 py-2 rounded-xl bg-green-600/20 border border-green-500/40 text-green-400 hover:bg-green-600 hover:text-black font-bold text-xs transition-all">
                            <i class="fa-solid fa-check mr-1"></i> Aceptar
                        </button>
                        <button onclick="resolveActiveLoadingOrder('${ord.refPath}', '${ord.id}', 'Rechazada')" class="px-3 py-2 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400 hover:bg-red-600 hover:text-black font-bold text-xs transition-all">
                            <i class="fa-solid fa-xmark mr-1"></i> Rechazar
                        </button>
                    </td>
                </tr>
            `;
        });
        tableBody.innerHTML = html;
    } catch (e) {
        console.error(e);
        tableBody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-red-400">Error al cargar la lista de órdenes activas.</td></tr>`;
    }
};

window.resolveActiveLoadingOrder = async function(docPath, orderId, decision) {
    if (!db) return;
    const reasonInput = document.getElementById(`reason-${orderId}`);
    const customReason = reasonInput ? reasonInput.value.trim() : (decision === 'Verificada' ? "¡Tu recarga ha sido acreditada con éxito!" : "Comprobante no válido o ID incorrecto.");

    try {
        const orderRef = doc(db, docPath);
        const orderSnap = await getDoc(orderRef);
        let targetUid = 'anonymous-user';

        if (orderSnap.exists()) {
            const segs = orderRef.path.split('/');
            const uIdx = segs.indexOf('users');
            if (uIdx !== -1 && segs[uIdx + 1]) targetUid = segs[uIdx + 1];
        }

        await updateDoc(orderRef, {
            status: decision,
            reason: customReason
        });

        const notifCol = collection(db, 'artifacts', appId, 'notifications');
        await addDoc(notifCol, {
            target: targetUid,
            category: decision === 'Verificada' ? 'success' : 'failed',
            title: decision === 'Verificada' ? '🎉 ¡Recarga Verificada!' : '❌ Recarga No Verificada',
            body: customReason,
            timestamp: new Date().toISOString()
        });

        showNotification("¡Orden Actualizada!", `El pedido fue marcado como ${decision}.`, decision === 'Verificada' ? 'success' : 'warning');
        loadAdminActiveLoadingUsers();
    } catch (e) {
        console.error(e);
        showNotification("Error", "No se pudo procesar la orden.", "error");
    }
};

// ==========================================
// GESTIÓN DE MODERADORES Y SALDOS EN ADMIN
// ==========================================
window.handleCreateModerator = async function(event) {
    if (event) event.preventDefault();

    const usernameInput = document.getElementById('adminModUsername');
    const passwordInput = document.getElementById('adminModPassword');
    const nameInput = document.getElementById('adminModName');
    const initDepositInput = document.getElementById('adminModInitDeposit');

    const username = usernameInput ? usernameInput.value.trim().toLowerCase() : '';
    const password = passwordInput ? passwordInput.value.trim() : '';
    const name = nameInput ? nameInput.value.trim() : '';
    const depositBalance = parseFloat(initDepositInput ? initDepositInput.value : 0) || 0;

    if (!username || !password || !name) {
        if (typeof showNotification === 'function') {
            showNotification("Atención", "Por favor completa todos los campos del moderador.", "warning");
        }
        return;
    }

    try {
        const database = getDb();
        if (!database) throw new Error("Base de datos no disponible.");

        const modRef = doc(database, 'artifacts', appId, 'moderators', username);
        await setDoc(modRef, {
            password: password,
            name: name,
            active: true,
            depositBalance: depositBalance,
            purchaseBalance: 0,
            totalWithdrawals: 0,
            createdAt: new Date().toISOString()
        });

        if (typeof showNotification === 'function') {
            showNotification("¡Éxito!", `Moderador @${username} creado con un Saldo de Depósito de $${depositBalance.toFixed(2)}.`, "success");
        }

        const form = document.getElementById('adminAddModeratorForm');
        if (form) form.reset();
        loadAdminModerators();
    } catch (e) {
        console.error("Error creando moderador:", e);
        if (typeof showNotification === 'function') {
            showNotification("Error", "No se pudo registrar el moderador.", "error");
        }
    }
};

window.loadAdminModerators = function() {
    const tableBody = document.getElementById('adminModeratorsTableBody');
    if (!tableBody) return;

    const database = getDb();
    if (!database) return;

    const modCol = collection(database, 'artifacts', appId, 'moderators');
    onSnapshot(modCol, (snapshot) => {
        let mods = [];
        snapshot.forEach(docSnap => {
            mods.push({ id: docSnap.id, ...docSnap.data() });
        });

        if (mods.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-gray-500">No hay moderadores registrados.</td></tr>`;
            return;
        }

        let html = '';
        mods.forEach(m => {
            const dBal = Number(m.depositBalance || 0);
            const pBal = Number(m.purchaseBalance || 0);
            const wBal = Number(m.totalWithdrawals || 0);

            const statusBadge = m.active !== false 
                ? `<span class="px-2 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 font-bold text-[10px]">Activo</span>`
                : `<span class="px-2 py-1 rounded-full bg-red-500/20 text-red-400 border border-red-500/30 font-bold text-[10px]">Inactivo</span>`;

            html += `
                <tr class="border-b border-cyber-border hover:bg-cyber-dark/45 transition-colors">
                    <td class="p-3">
                        <span class="font-mono font-bold text-cyber-neonCyan block">@${m.id}</span>
                        <span class="text-white font-semibold text-[11px]">${m.name || 'N/A'}</span>
                    </td>
                    <td class="p-3 font-mono text-gray-300">${m.password}</td>
                    <td class="p-3 font-orbitron font-bold text-amber-400">$${dBal.toFixed(2)}</td>
                    <td class="p-3 font-orbitron font-bold text-cyber-neonGreen">$${pBal.toFixed(2)}</td>
                    <td class="p-3 font-orbitron font-bold text-pink-400">$${wBal.toFixed(2)}</td>
                    <td class="p-3">${statusBadge}</td>
                    <td class="p-3 text-center space-x-1 whitespace-nowrap">
                        <button onclick="editAdminModeratorBalances('${m.id}', ${dBal}, ${pBal}, ${wBal})" class="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyber-neonCyan hover:bg-cyber-neonCyan hover:text-black transition-all text-[11px] font-bold border border-cyan-500/40" title="Editar Saldos">
                            <i class="fa-solid fa-wallet mr-1"></i> Saldos
                        </button>
                        <button onclick="toggleAdminModeratorStatus('${m.id}', ${m.active !== false})" class="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-400 hover:bg-amber-500 hover:text-black transition-all text-[11px] font-bold border border-amber-500/30">
                            ${m.active !== false ? 'Pausar' : 'Activar'}
                        </button>
                        <button onclick="deleteAdminModerator('${m.id}')" class="px-2.5 py-1.5 rounded-lg bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white transition-all text-[11px] font-bold border border-red-500/40">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        });
        tableBody.innerHTML = html;
    }, (error) => {
        console.error("Error cargando moderadores:", error);
    });
};

window.editAdminModeratorBalances = async function(username, currentDeposit, currentPurchase, currentWithdrawals) {
    const newDepositStr = prompt(`Editar SALDO DE DEPÓSITO para @${username} ($ USD):`, currentDeposit.toFixed(2));
    if (newDepositStr === null) return;

    const newPurchaseStr = prompt(`Editar SALDO DE COMPRA DE USUARIO para @${username} ($ USD):`, currentPurchase.toFixed(2));
    if (newPurchaseStr === null) return;

    const newWithdrawalStr = prompt(`Editar RETIRO TOTAL para @${username} ($ USD):`, currentWithdrawals.toFixed(2));
    if (newWithdrawalStr === null) return;

    const depositBalance = parseFloat(newDepositStr);
    const purchaseBalance = parseFloat(newPurchaseStr);
    const totalWithdrawals = parseFloat(newWithdrawalStr);

    if (isNaN(depositBalance) || isNaN(purchaseBalance) || isNaN(totalWithdrawals)) {
        if (typeof showNotification === 'function') {
            showNotification("Error", "Ingresa valores numéricos válidos.", "error");
        }
        return;
    }

    try {
        const database = getDb();
        if (!database) return;

        const modRef = doc(database, 'artifacts', appId, 'moderators', username);
        await updateDoc(modRef, {
            depositBalance: depositBalance,
            purchaseBalance: purchaseBalance,
            totalWithdrawals: totalWithdrawals
        });

        if (typeof showNotification === 'function') {
            showNotification("Saldos Actualizados", `Se actualizaron los montos de @${username}.`, "success");
        }
    } catch (e) {
        console.error("Error actualizando saldos:", e);
        if (typeof showNotification === 'function') {
            showNotification("Error", "No se pudieron guardar los saldos.", "error");
        }
    }
};

window.toggleAdminModeratorStatus = async function(username, currentStatus) {
    try {
        const database = getDb();
        if (!database) return;
        const modRef = doc(database, 'artifacts', appId, 'moderators', username);
        await updateDoc(modRef, { active: !currentStatus });
        if (typeof showNotification === 'function') {
            showNotification("Estado Actualizado", `Moderador @${username} cambiado.`, "info");
        }
    } catch (e) {
        console.error(e);
    }
};

window.deleteAdminModerator = async function(username) {
    if (!confirm(`¿Estás seguro de eliminar al moderador @${username}?`)) return;
    try {
        const database = getDb();
        if (!database) return;
        await deleteDoc(doc(database, 'artifacts', appId, 'moderators', username));
        if (typeof showNotification === 'function') {
            showNotification("Eliminado", `Moderador @${username} borrado.`, "success");
        }
    } catch (e) {
        console.error(e);
        if (typeof showNotification === 'function') {
            showNotification("Error", "No se pudo eliminar el moderador.", "error");
        }
    }
};