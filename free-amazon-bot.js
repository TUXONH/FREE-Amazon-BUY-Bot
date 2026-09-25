// ==UserScript==
// @name         Amazon-MX-StockWatcher
// @match        https://www.amazon.com.mx/*
// @version      v3.0
// @description  Watches Amazon MX products, alerts and adds to cart when in stock under a max price. Checkout stays manual.
// @author       Karan Kapuria (original), updated for amazon.com.mx
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_notification
// @grant        GM_xmlhttpRequest
// @connect      localhost
// ==/UserScript==

// Version Changelog
// 3.0 - Rewritten for amazon.com.mx
// - Watches the product page on an interval and adds to cart when price <= maxPrice
// - Pre-orders only alert (the buy-now button goes straight to checkout)
// - Captcha pages are sent to the local captcha server (capcha_server.py);
//   after MAX_CAPTCHA_ATTEMPTS failures it falls back to a manual alert
// - Checkout is always confirmed manually

"use strict";

//________________________________________________________________________

//  CONFIG
//________________________________________________________________________

const PRODUCTS = [
        { asin: "B0H77XNKKK", maxPrice: 3750 }, // Pokémon TCG 30th Celebration UPC - Night (MXN)
];

// Base refresh interval. A random jitter of up to 50% is added to each reload.
const REFRESH_SECONDS = 60;

// Local captcha server (docker compose up -d)
const CAPTCHA_SERVER_URL = "http://localhost:8765/solve";
const MAX_CAPTCHA_ATTEMPTS = 3;

//________________________________________________________________________

//  HELPERS
//________________________________________________________________________

const PRICE_SELECTORS = [
        "#corePrice_feature_div .a-price .a-offscreen",
        "#corePriceDisplay_desktop_feature_div .a-price .a-offscreen",
        "#buybox .a-price .a-offscreen",
];

// Local beep via Web Audio API (no external requests)
function playAlert() {
        try {
                const ctx = new AudioContext();
                const osc = ctx.createOscillator();
                osc.frequency.value = 880;
                osc.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.5);
        } catch (e) {
                console.log("[StockWatcher] Audio blocked:", e);
        }
}

function notify(text) {
        playAlert();
        document.title = "🔔 " + text;
        GM_notification({ title: "Amazon MX StockWatcher", text: text, timeout: 0 });
}

function showBadge(lines) {
        let $badge = document.getElementById("stockwatcher-badge");
        if (!$badge) {
                $badge = document.createElement("div");
                $badge.id = "stockwatcher-badge";
                $badge.style.cssText = "position:fixed;left:0;bottom:0;z-index:99999;padding:8px 12px;background:black;color:white;border:1px solid #FFF;font:13px monospace;white-space:pre";
                document.body.appendChild($badge);
        }
        $badge.innerText = "Amazon MX StockWatcher v3.0\n" + lines.join("\n");
}

// "$3,749.00" -> 3749
function parsePrice(text) {
        const value = parseFloat(text.replace(/[^\d.]/g, ""));
        return Number.isFinite(value) ? value : null;
}

function readPrice() {
        for (const selector of PRICE_SELECTORS) {
                const $el = document.querySelector(selector);
                if ($el && $el.textContent.trim()) {
                        return parsePrice($el.textContent);
                }
        }
        return null;
}

function scheduleReload(product) {
        const seconds = Math.round(REFRESH_SECONDS * (1 + Math.random() * 0.5));
        setTimeout(() => {
                location.href = "https://www.amazon.com.mx/dp/" + product.asin;
        }, seconds * 1000);
        return seconds;
}

function addedKey(asin) {
        return "added_" + asin;
}

//________________________________________________________________________

//  CAPTCHA PAGE: solve with the local server, manual fallback
//________________________________________________________________________

function captchaManualFallback(reason) {
        notify("Captcha detected - solve it manually");
        showBadge(["CAPTCHA: " + reason, "Solve it manually; watching resumes afterwards."]);
}

function solveCaptcha($form) {
        const attempts = GM_getValue("captcha_attempts", 0);
        const $img = $form.querySelector("img");
        const $input = document.getElementById("captchacharacters");

        if (attempts >= MAX_CAPTCHA_ATTEMPTS) {
                return captchaManualFallback(attempts + " automatic attempts failed");
        }
        GM_setValue("captcha_attempts", attempts + 1);

        // Interstitial without image: only a "Continuar a Compras" button
        if (!$img && !$input) {
                showBadge(["CAPTCHA interstitial detected. Continuing..."]);
                return $form.submit();
        }
        if (!$img || !$input) {
                return captchaManualFallback("captcha image or input not found");
        }

        showBadge(["CAPTCHA detected. Solving with local server (attempt " + (attempts + 1) + "/" + MAX_CAPTCHA_ATTEMPTS + ")..."]);

        GM_xmlhttpRequest({
                method: "POST",
                url: CAPTCHA_SERVER_URL,
                headers: { "Content-Type": "application/json" },
                data: JSON.stringify({ url: $img.src }),
                timeout: 30000,
                onload: (response) => {
                        const solution = response.responseText.trim();
                        if (response.status !== 200 || !solution) {
                                return captchaManualFallback("server answered " + response.status + " (" + solution + ")");
                        }
                        console.log("[StockWatcher] Captcha solution:", solution);
                        $input.value = solution;
                        $form.submit();
                },
                onerror: () => captchaManualFallback("captcha server not reachable at " + CAPTCHA_SERVER_URL),
                ontimeout: () => captchaManualFallback("captcha server timed out"),
        });
}

const $captchaForm = document.querySelector('form[action*="validateCaptcha"]');

if ($captchaForm) {
        solveCaptcha($captchaForm);
}

//________________________________________________________________________

//  PRODUCT PAGE
//________________________________________________________________________

else {
        // Any non-captcha page means the last captcha (if any) was accepted
        GM_setValue("captcha_attempts", 0);

        const product = PRODUCTS.find((p) => location.pathname.includes("/dp/" + p.asin));

        if (product) {
                const price = readPrice();
                const $addToCart = document.querySelector('input#add-to-cart-button[name="submit.add-to-cart"]');
                const $buyNow = document.getElementById("buy-now-button");
                const priceText = price === null ? "n/a" : "$" + price;
                const header = "ASIN: " + product.asin + " | MAX: $" + product.maxPrice + " | PRICE: " + priceText;

                console.log("[StockWatcher]", header);

                if (GM_getValue(addedKey(product.asin), false)) {
                        // Already added in a previous run: stop refreshing to avoid adding it again.
                        showBadge([header, "Already added to cart. Delete the '" + addedKey(product.asin) + "' value in Tampermonkey to watch again."]);
                } else if (price !== null && price <= product.maxPrice && $addToCart) {
                        GM_setValue(addedKey(product.asin), true);
                        notify("In stock for $" + price + " - adding to cart");
                        showBadge([header, "IN STOCK. Adding to cart... Confirm checkout manually."]);
                        $addToCart.click();
                } else if (price !== null && price <= product.maxPrice && $buyNow) {
                        // Pre-order: only "buy now" exists and it goes straight to checkout, so alert only.
                        notify("Pre-order available for $" + price + " - reserve it manually");
                        showBadge([header, "PRE-ORDER available. Reserve it manually."]);
                } else {
                        const status = price !== null && price > product.maxPrice ? "Price above max" : "Out of stock";
                        const seconds = scheduleReload(product);
                        showBadge([header, status + ". Refreshing in " + seconds + "s..."]);
                }
        }
}
