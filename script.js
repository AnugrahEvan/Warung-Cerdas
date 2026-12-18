
/* ==========================================
   DATABASE PRODUK
========================================== */

const products = [
    {
        id: 1,
        name: "Bakso",
        price: 1000,
        category: "makanan",
        image: "images/products/bakso.jpg",
        initialStock: 30
    },
    {
        id: 2,
        name: "Baslit",
        price: 1000,
        category: "makanan",
        image: "images/products/baslit.jpg",
        initialStock: 25
    },
    {
        id: 3,
        name: "Sosrol",
        price: 1000,
        category: "makanan",
        image: "images/products/sosrol.jpg",
        initialStock: 20
    },
    {
        id: 4,
        name: "Nugget Mie",
        price: 1000,
        category: "makanan",
        image: "images/products/17.jpg",
        initialStock: 30
    },
    {
        id: 5,
        name: "Mie Gelas",
        price: 2000,
        category: "makanan",
        image: "images/products/1.jpg",
        initialStock: 20
    },
    {
        id: 6,
        name: "Jasjus",
        price: 1000,
        category: "minuman",
        image: "images/products/19.jpg",
        variants: ["Apel", "Jeruk", "Mangga", "Jambu", "Anggur"],
        initialStock: 50
    }
];

/* ==========================================
   KONFIGURASI
========================================== */

const WHATSAPP_NUMBER = "6282364424985";

const CART_STORAGE_KEY = "warungCerdasCart";
const STOCK_STORAGE_KEY = "warungCerdasStock";
const STOCK_DATE_KEY = "warungCerdasStockDate";

let cart = [];
let stockData = {};

let activeCategory = "semua";
let searchKeyword = "";
let toastTimer = null;

const selectedVariants = {};

/* ==========================================
   FORMAT RUPIAH
========================================== */

function rupiah(number) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(number);
}

/* ==========================================
   TANGGAL INDONESIA (WIB)
========================================== */

function getTodayWIB() {
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const year = parts.find(part => part.type === "year").value;
    const month = parts.find(part => part.type === "month").value;
    const day = parts.find(part => part.type === "day").value;

    return `${year}-${month}-${day}`;
}

/* ==========================================
   SISTEM STOK
========================================== */

function getInitialStock() {
    const stock = {};

    products.forEach(product => {
        stock[product.id] = product.initialStock;
    });

    return stock;
}

function saveStock() {
    try {
        localStorage.setItem(
            STOCK_STORAGE_KEY,
            JSON.stringify(stockData)
        );

        localStorage.setItem(
            STOCK_DATE_KEY,
            getTodayWIB()
        );
    } catch (error) {
        console.error("Gagal menyimpan stok:", error);
    }
}

function resetDailyStock(showMessage = false) {
    stockData = getInitialStock();

    // Kosongkan keranjang hari sebelumnya
    cart = [];

    try {
        localStorage.removeItem(CART_STORAGE_KEY);
        saveStock();
    } catch (error) {
        console.error("Gagal mereset stok:", error);
    }

    renderProducts();
    updateCart();

    if (showMessage) {
        showToast("Stok harian berhasil diperbarui.");
    }
}

function loadStock() {
    const savedDate = localStorage.getItem(STOCK_DATE_KEY);
    const today = getTodayWIB();

    // Reset jika tanggal sudah berubah
    if (savedDate !== today) {
        resetDailyStock(false);
        return;
    }

    try {
        const savedStock = JSON.parse(
            localStorage.getItem(STOCK_STORAGE_KEY) || "{}"
        );

        stockData = getInitialStock();

        products.forEach(product => {
            const savedValue = Number(savedStock[product.id]);

            if (
                Number.isInteger(savedValue) &&
                savedValue >= 0
            ) {
                stockData[product.id] = Math.min(
                    savedValue,
                    product.initialStock
                );
            }
        });

        saveStock();

    } catch (error) {
        console.error("Gagal membaca stok:", error);
        resetDailyStock(false);
    }
}

function getStock(productId) {
    return Number(stockData[productId] ?? 0);
}

function decreaseStock(productId, quantity = 1) {
    const currentStock = getStock(productId);

    if (currentStock < quantity) {
        return false;
    }

    stockData[productId] = currentStock - quantity;

    saveStock();

    return true;
}

function increaseStock(productId, quantity = 1) {
    const product = products.find(
        item => item.id === productId
    );

    if (!product) return;

    stockData[productId] = Math.min(
        getStock(productId) + quantity,
        product.initialStock
    );

    saveStock();
}

/* ==========================================
   CEK RESET STOK OTOMATIS
========================================== */

function checkDailyStockReset() {
    const savedDate = localStorage.getItem(STOCK_DATE_KEY);
    const today = getTodayWIB();

    if (savedDate !== today) {
        resetDailyStock(true);
    }
}

// Periksa saat pengguna kembali membuka halaman
window.addEventListener("focus", checkDailyStockReset);

document.addEventListener(
    "visibilitychange",
    () => {
        if (!document.hidden) {
            checkDailyStockReset();
        }
    }
);

// Periksa setiap 60 detik agar tab yang tetap terbuka
// juga mendeteksi pergantian hari
setInterval(checkDailyStockReset, 60000);

/* ==========================================
   LOCAL STORAGE KERANJANG
========================================== */

function saveCart() {
    try {
        localStorage.setItem(
            CART_STORAGE_KEY,
            JSON.stringify(cart)
        );
    } catch (error) {
        console.error("Gagal menyimpan keranjang:", error);
        showToast("Keranjang gagal disimpan.");
    }
}

function loadCart() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(CART_STORAGE_KEY) || "[]"
        );

        if (!Array.isArray(saved)) {
            cart = [];
            return;
        }

        cart = saved.map(item => {
            const product = products.find(
                p => p.id === Number(item.id)
            );

            const qty = Number(item.qty ?? item.quantity);

            if (!product || !Number.isInteger(qty) || qty <= 0) {
                return null;
            }

            let variant = null;

            if (product.variants) {
                variant = product.variants.includes(item.variant)
                    ? item.variant
                    : null;

                if (!variant) return null;
            }

            return {
                id: product.id,
                qty,
                variant
            };
        }).filter(Boolean);

    } catch (error) {
        console.error("Gagal membaca keranjang:", error);
        cart = [];
    }
}

/* ==========================================
   PILIH VARIAN RASA
========================================== */

function chooseVariant(productId, variant) {
    const product = products.find(
        p => p.id === productId
    );

    if (!product || !product.variants?.includes(variant)) {
        return;
    }

    selectedVariants[productId] = variant;

    const container = document.getElementById(
        `variant-${productId}`
    );

    if (!container) return;

    container.querySelectorAll(".variant-option").forEach(button => {
        const selected = button.dataset.variant === variant;

        button.classList.toggle("active", selected);
        button.setAttribute("aria-pressed", String(selected));
    });
}

/* ==========================================
   RENDER PRODUK
========================================== */

function renderProducts() {
    const container = document.getElementById("productList");

    if (!container) {
        console.error("Elemen #productList tidak ditemukan.");
        return;
    }

    const filtered = products.filter(product => {
        const matchCategory =
            activeCategory === "semua" ||
            product.category === activeCategory;

        const matchSearch =
            product.name.toLowerCase().includes(searchKeyword);

        return matchCategory && matchSearch;
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <p style="grid-column:1/-1;text-align:center;padding:40px;color:#858d86">
                Produk tidak ditemukan.
            </p>
        `;
        return;
    }

    container.innerHTML = filtered.map(product => {
        const hasVariants = Array.isArray(product.variants);
        const currentStock = getStock(product.id);
        const isOutOfStock = currentStock <= 0;

        if (hasVariants && !selectedVariants[product.id]) {
            selectedVariants[product.id] = product.variants[0];
        }

        const currentVariant = selectedVariants[product.id];

        return `
            <article class="product">

                <div class="product-image">
                    <img
                        src="${product.image}"
                        alt="${product.name}"
                        loading="lazy"
                        onerror="this.style.display='none'"
                    >
                </div>

                <div class="product-info">

                    <span class="product-category">
                        ${product.category === "makanan" ? "Makanan" : "Minuman"}
                    </span>

                    <h3>${product.name}</h3>

                    <div class="price">
                        ${rupiah(product.price)}
                    </div>

                    <p class="stock-info ${isOutOfStock ? "stock-empty" : ""}">
                        ${isOutOfStock
                            ? "Stok habis"
                            : `Stok: <strong>${currentStock}</strong>`
                        }
                    </p>

                    ${
                        hasVariants ? `
                            <div class="product-variants">

                                <span class="variant-label">
                                    Pilih rasa:
                                </span>

                                <div class="variant-options" id="variant-${product.id}">
                                    ${product.variants.map(variant => `
                                        <button
                                            type="button"
                                            class="variant-option ${currentVariant === variant ? "active" : ""}"
                                            data-variant="${variant}"
                                            aria-pressed="${currentVariant === variant}"
                                            onclick="chooseVariant(${product.id}, '${variant}')"
                                        >
                                            ${variant}
                                        </button>
                                    `).join("")}
                                </div>

                            </div>
                        ` : ""
                    }

                    <button
                        class="add-btn"
                        onclick="addToCart(${product.id})"
                        type="button"
                        ${isOutOfStock ? "disabled" : ""}
                    >
                        ${isOutOfStock ? "Stok Habis" : "+ Tambah"}
                    </button>

                </div>

            </article>
        `;
    }).join("");
}

/* ==========================================
   FILTER PRODUK
========================================== */

function filterProducts(category, button) {
    activeCategory = category;

    document.querySelectorAll(".filter-btn").forEach(btn => {
        btn.classList.remove("active");
    });

    if (button) {
        button.classList.add("active");
    }

    renderProducts();
}

/* ==========================================
   PENCARIAN PRODUK
========================================== */

const searchInput = document.getElementById("searchInput");

if (searchInput) {
    searchInput.addEventListener("input", function () {
        searchKeyword = this.value.toLowerCase().trim();
        renderProducts();
    });
}

/* ==========================================
   TAMBAH KE KERANJANG
========================================== */

function addToCart(id) {
    checkDailyStockReset();

    const product = products.find(p => p.id === id);

    if (!product) {
        showToast("Produk tidak ditemukan.");
        return;
    }

    const variant = product.variants
        ? selectedVariants[id]
        : null;

    if (product.variants && !variant) {
        showToast("Silakan pilih rasa terlebih dahulu.");
        return;
    }

    if (getStock(id) <= 0) {
        showToast("Stok produk sudah habis.");
        renderProducts();
        return;
    }

    const existing = cart.find(item =>
        item.id === id && item.variant === variant
    );

    if (!decreaseStock(id, 1)) {
        showToast("Stok produk tidak mencukupi.");
        return;
    }

    if (existing) {
        existing.qty++;
    } else {
        cart.push({
            id,
            qty: 1,
            variant
        });
    }

    updateCart();
    renderProducts();

    showToast(
        product.name +
        (variant ? " rasa " + variant : "") +
        " ditambahkan."
    );
}

/* ==========================================
   UBAH JUMLAH PRODUK
========================================== */

function changeQuantity(id, change, variant = null) {
    checkDailyStockReset();

    const item = cart.find(item =>
        item.id === id && item.variant === variant
    );

    if (!item) return;

    if (change > 0) {
        if (!decreaseStock(id, change)) {
            showToast("Stok produk tidak mencukupi.");
            return;
        }

        item.qty += change;

    } else if (change < 0) {
        const amount = Math.abs(change);

        if (item.qty < amount) return;

        item.qty -= amount;
        increaseStock(id, amount);

        if (item.qty <= 0) {
            cart = cart.filter(current =>
                !(current.id === id && current.variant === variant)
            );
        }
    }

    updateCart();
    renderProducts();
}

/* ==========================================
   HAPUS PRODUK
========================================== */

function removeFromCart(id, variant = null) {
    const item = cart.find(item =>
        item.id === id && item.variant === variant
    );

    if (item) {
        increaseStock(id, item.qty);
    }

    cart = cart.filter(item =>
        !(item.id === id && item.variant === variant)
    );

    updateCart();
    renderProducts();

    showToast("Produk dihapus dari keranjang.");
}

/* ==========================================
   HITUNG TOTAL
========================================== */

function calculateTotal() {
    return cart.reduce((total, item) => {
        const product = products.find(p => p.id === item.id);

        if (!product) return total;

        return total + product.price * item.qty;
    }, 0);
}

/* ==========================================
   UPDATE KERANJANG
========================================== */

function updateCart() {
    const cartCount = document.getElementById("cartCount");
    const cartItems = document.getElementById("cartItems");

    if (!cartCount || !cartItems) return;

    const totalItems = cart.reduce(
        (total, item) => total + item.qty,
        0
    );

    cartCount.textContent = totalItems;

    if (cart.length === 0) {
        cartItems.innerHTML = `
            <div style="text-align:center;padding:45px 10px;color:#858d86">
                <h3>Keranjang masih kosong</h3>
                <p style="font-size:12px;margin-top:8px">
                    Tambahkan produk untuk mulai berbelanja.
                </p>
            </div>
        `;
    } else {
        cartItems.innerHTML = cart.map(item => {
            const product = products.find(p => p.id === item.id);

            if (!product) return "";

            const variantText = item.variant
                ? ` <span style="color:#858d86">(${item.variant})</span>`
                : "";

            const variantArgument = JSON.stringify(item.variant);

            return `
                <div class="cart-item">

                    <div>
                        <h4>${product.name}${variantText}</h4>

                        <p>${rupiah(product.price * item.qty)}</p>

                        <button
                            type="button"
                            onclick='removeFromCart(${item.id}, ${variantArgument})'
                            style="margin-top:7px;border:0;background:none;color:#c44;font-size:11px;cursor:pointer"
                        >
                            Hapus
                        </button>
                    </div>

                    <div class="quantity">

                        <button
                            type="button"
                            onclick='changeQuantity(${item.id}, -1, ${variantArgument})'
                        >
                            −
                        </button>

                        <strong>${item.qty}</strong>

                        <button
                            type="button"
                            onclick='changeQuantity(${item.id}, 1, ${variantArgument})'
                        >
                            +
                        </button>

                    </div>

                </div>
            `;
        }).join("");
    }

    const total = rupiah(calculateTotal());

    const cartTotal = document.getElementById("cartTotal");
    const qrisTotal = document.getElementById("qrisTotal");

    if (cartTotal) cartTotal.textContent = total;
    if (qrisTotal) qrisTotal.textContent = total;

    saveCart();
}

/* ==========================================
   BUKA KERANJANG
========================================== */

function openCart() {
    checkDailyStockReset();

    document.getElementById("cartOverlay")?.classList.add("show");
    document.body.style.overflow = "hidden";
}

/* ==========================================
   TUTUP KERANJANG
========================================== */

function closeCart() {
    document.getElementById("cartOverlay")?.classList.remove("show");
    document.body.style.overflow = "";
}

function overlayClick(event) {
    if (event.target.id === "cartOverlay") {
        closeCart();
    }
}

/* ==========================================
   QRIS
========================================== */

function openQRIS() {
    if (cart.length === 0) {
        showToast("Keranjang masih kosong.");
        return;
    }

    document.getElementById("qrisModal")?.classList.add("show");
}

function closeQRIS() {
    document.getElementById("qrisModal")?.classList.remove("show");
}

/* ==========================================
   FORMAT PESAN WHATSAPP
========================================== */

function createOrderMessage() {
    let message = "Halo kak, saya ingin memesan:\n\n";

    cart.forEach(item => {
        const product = products.find(p => p.id === item.id);

        if (!product) return;

        const variantText = item.variant
            ? ` (${item.variant})`
            : "";

        message +=
            `- ${product.name}${variantText} x${item.qty} = ` +
            `${rupiah(product.price * item.qty)}\n`;
    });

    message += `\nTotal: ${rupiah(calculateTotal())}`;

    return message;
}

/* ==========================================
   CHECKOUT WHATSAPP
========================================== */

function checkoutWhatsApp() {
    checkDailyStockReset();

    if (cart.length === 0) {
        showToast("Keranjang masih kosong.");
        return;
    }

    const message = createOrderMessage();

    const url =
        `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

    window.open(url, "_blank", "noopener,noreferrer");
}

/* ==========================================
   KONFIRMASI PEMBAYARAN
========================================== */

function confirmPayment() {
    checkDailyStockReset();

    if (cart.length === 0) {
        showToast("Keranjang masih kosong.");
        return;
    }

    const message =
        "Halo kak, saya sudah melakukan pembayaran QRIS.\n\n" +
        createOrderMessage() +
        "\n\nSaya akan mengirimkan bukti pembayaran.";

    const url =
        `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

    window.open(url, "_blank", "noopener,noreferrer");
}

/* ==========================================
   TOAST
========================================== */

function showToast(message) {
    const toast = document.getElementById("toast");

    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2200);
}

/* ==========================================
   KEYBOARD
========================================== */

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeCart();
        closeQRIS();
    }
});

/* ==========================================
   SINKRONISASI ANTAR TAB
========================================== */

window.addEventListener("storage", event => {
    if (
        event.key === STOCK_STORAGE_KEY ||
        event.key === STOCK_DATE_KEY
    ) {
        loadStock();
        loadCart();
        renderProducts();
        updateCart();
    }
});

/* ==========================================
   INITIALIZATION
========================================== */

loadStock();
loadCart();
renderProducts();
updateCart();
