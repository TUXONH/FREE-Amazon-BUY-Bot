# Amazon MX StockWatcher

A Tampermonkey userscript that watches Amazon México product pages, alerts you and adds the item to the cart when it is in stock at or below a max price. **Checkout is always confirmed manually.**

Fork of [kkapuria3/Best-Amazon-Bot](https://github.com/kkapuria3/Best-Amazon-Bot) (MIT), rewritten for `amazon.com.mx`.

> Automating Amazon may violate its Terms of Service and can get your account flagged. Use at your own risk.

## How it works

| Page state | Action |
|---|---|
| In stock, price ≤ `maxPrice` | Beep + desktop notification, clicks **Agregar al carrito**, stops refreshing |
| Pre-order, price ≤ `maxPrice` | Beep + notification only (reserve it manually) |
| Out of stock / price above max | Reloads every 60–90 s (random jitter) |
| Captcha interstitial ("Continuar a Compras") | Submits the form |
| Image captcha | Solves it with the local captcha server; after 3 failures, alerts you to solve it manually |

Once a product is added to the cart, the script stores an `added_<ASIN>` flag and stops watching it. Delete that value in the Tampermonkey script storage to watch it again.

The script makes no external requests: the only network calls are to Amazon and to the local captcha server.

## Requirements

- [Tampermonkey](https://www.tampermonkey.net/) browser extension
- Docker with Docker Compose (for the captcha server)

## Setup

### 1. Captcha server

```sh
docker compose up -d
```

The server listens on `http://127.0.0.1:8765` (localhost only). It exposes:

- `GET /`: health check
- `POST /solve` with `{"url": "<captcha image url>"}`: returns the solution as text. Only HTTPS URLs from Amazon image hosts (`*.ssl-images-amazon.com`, `*.media-amazon.com`) are accepted.

Useful commands:

```sh
docker compose logs -f   # follow logs
docker compose down      # stop
```

The image uses Python 3.11 because `amazoncaptcha` requires `pillow<9.6`, which does not build on Python 3.12+.

### 2. Userscript

1. Create a new script in the Tampermonkey dashboard and paste the contents of [`free-amazon-bot.js`](free-amazon-bot.js).
2. Edit the config at the top:

   ```js
   const PRODUCTS = [
           { asin: "B0H77XNKKK", maxPrice: 3750 }, // price in MXN
   ];
   const REFRESH_SECONDS = 60;
   ```

3. Save. Allow notifications and the `localhost` connection when Tampermonkey asks.

## Running

1. Make sure the captcha server is running (`docker compose ps`).
2. Open `https://www.amazon.com.mx/dp/<ASIN>` and leave the tab open.
3. Click once on the page: browsers block audio until the page gets a user interaction.
4. When the bot adds the item, go to the cart and complete checkout yourself.

## Changelog

- **3.0**: Rewritten for amazon.com.mx. Stock watching with add-to-cart under a max price, pre-order alerts, captcha interstitial handling, local beep and notifications, no external assets. Captcha server fixed (duplicated filename in the image URL), restricted to Amazon image hosts, and dockerized.
- **2.0**: Original bot for amazon.com with a local Gunicorn captcha server.

## License

MIT, see [LICENSE](LICENSE).
