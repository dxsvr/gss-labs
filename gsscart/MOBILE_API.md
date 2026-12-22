# GSSCart mobile API

Everything a native app (Android, iOS, Flutter, React Native) needs to talk to the GSSCart server. All responses below are real output from the running server.

> GSSCart is an intentionally vulnerable training lab. Use test data only. The flaws that affect the API are listed at the end.

## 1. Basics

| | |
|---|---|
| **Base URL** | `https://<your-hostname>` (always `https`: an `http` request is redirected, and many clients drop headers when they follow a redirect) |
| **Format** | JSON requests and responses. Send `Content-Type: application/json` on every POST. |
| **Money** | JSON numbers in dollars, e.g. `129`, `18.75`. Format them in the app (`"$%.2f"`). |
| **Dates** | `created_at`: `"2026-12-22 12:28:07"` (UTC, no timezone marker). `expires_at`: ISO 8601, `"2026-12-23T00:28:09.404Z"`. |
| **Field names** | `snake_case`, exactly as shown. A request with a different spelling (for example `productId`) is not understood. |

### Headers

| Header | When | Value |
|---|---|---|
| `X-Lab-Key` | **Every request**, including login | The lab password, from `lab-credentials.txt` on the server |
| `Authorization` | Endpoints marked 🔒 | `Bearer <token>` (the token from login or register) |
| `Content-Type` | POST requests | `application/json` |
| `X-User-Role` | Admin endpoints only | `admin` (see "Admin", and the flaws section) |

`GET /healthz` is the only request that needs no headers.

### Typical flow
1. `POST /api/login`, then save `token`.
2. Send `X-Lab-Key` and `Authorization: Bearer <token>` on every later request.
3. When any request returns **401**, clear the saved token and show the login screen.

Tokens last **12 hours**. They also stop working whenever the server restarts or updates, because the database is rebuilt from the seed data.

### Errors

Every error is JSON: `{"error": "<message>"}`.

| Status | Meaning |
|---|---|
| 400 | Invalid input. The message says what is wrong. Also returned for a request body that is not valid JSON. |
| 401 | `Lab access required: send the X-Lab-Key header.` (lab key missing or wrong), `Login required` (no token, a bad token or an expired token), or `Invalid email or password` (login only) |
| 403 | `Admins only` |
| 404 | `Not found` (unknown route), `Product not found`, `Order not found`, `User not found` |
| 500 | `Something went wrong.` |

## 2. Account

### POST `/api/register`
Creates an account and logs in. Passwords need 8 or more characters.
```json
{
  "first_name": "Test",
  "last_name": "User",
  "email": "t@x.com",
  "password": "password1",
  "phone": "555-0100",
  "address": "1 Main Street"
}
```
`phone` and `address` are optional. **201:**
```json
{
  "token": "QzoPczHYoHh5EETR3alwL5EM1KoJNrx25xNP59ijdeE",
  "token_type": "Bearer",
  "expires_at": "2026-12-23T00:28:09.511Z",
  "user": { "id": 4, "email": "t@x.com", "first_name": "Test", "last_name": "User", "role": "customer" }
}
```
**400:** `First and last name are required.`, `A valid email is required.`, `Password must be at least 8 characters.`, `An account with that email already exists.`

### POST `/api/login`
```json
{ "email": "alice@example.com", "password": "Customer123!" }
```
**200:** same shape as the register response. **401:** `{"error": "Invalid email or password"}`.

There is no redirect. The app has to read the token and open its own main screen.

### POST `/api/logout` 🔒
No body. **200:** `{"ok": true}`. The token stops working immediately.

### GET `/api/me` 🔒
**200:**
```json
{
  "user": {
    "id": 2, "email": "alice@example.com", "first_name": "Alice", "last_name": "Anderson",
    "phone": "555-0101", "address": "12 Maple Street, Springfield",
    "role": "customer", "created_at": "2026-12-22 12:28:07"
  }
}
```

### GET `/api/profile` 🔒
The profile together with the order history. **200:**
```json
{
  "profile": { "id": 2, "email": "alice@example.com", "first_name": "Alice", "last_name": "Anderson",
               "phone": "555-0101", "address": "12 Maple Street, Springfield",
               "role": "customer", "created_at": "2026-12-22 12:28:07" },
  "orders": [
    { "id": 3, "total": 116.1, "status": "Pending", "created_at": "2026-12-22 12:28:09" },
    { "id": 1, "total": 116.1, "status": "Shipped", "created_at": "2026-12-22 12:28:07" }
  ]
}
```
Optional query `?id=<userId>` (see the flaws section). **404:** `User not found`.

## 3. Catalog

### GET `/api/categories`
**200:**
```json
{ "categories": [
  { "id": 1, "name": "Apparel" }, { "id": 4, "name": "Books" },
  { "id": 2, "name": "Electronics" }, { "id": 3, "name": "Home & Kitchen" } ] }
```

### GET `/api/products`
Query parameters, both optional: `q` (search text) and `category` (a category id). **200:**
```json
{
  "query": "",
  "products": [
    {
      "id": 11,
      "name": "Web Security Fundamentals",
      "description": "A practical introduction to securing web applications.",
      "price": 42,
      "category_id": 4,
      "category": "Books",
      "image_url": "https://evincepub.com/wp-content/uploads/2023/03/9789356731110-Fundamentals-Of-Cyber-Security-Front-Cover-Copy.jpg",
      "rating_avg": 4.5,
      "review_count": 2
    }
  ]
}
```
`rating_avg` (0 to 5, one decimal) and `review_count` are what the website shows as stars on each product. Both are `0` for a product with no reviews.

Example: `GET /api/products?q=coffee&category=3`. An empty result is `{"query": "...", "products": []}`.

### GET `/api/products/{id}`
**200:**
```json
{
  "product": {
    "id": 6, "name": "Mechanical Keyboard",
    "description": "Hot-swappable switches, RGB backlight, aluminium frame.",
    "price": 129, "stock": 100, "category_id": 2, "category": "Electronics",
    "image_url": "https://urx.co.in/cdn/shop/files/black-1_02a5590f-56df-435a-b4f0-f793f5785e88.png?v=1790938152",
    "rating_avg": 4, "review_count": 1
  },
  "reviews": [
    { "id": 2, "rating": 4, "body": "Lovely to type on, a little loud for the office.",
      "created_at": "2026-12-22 12:28:07", "first_name": "Bob", "last_name": "Brown" }
  ]
}
```
**404:** `Product not found`. Reviews are newest first.

`image_url` is a picture hosted on another website (not on this server); the URLs are set in `lib/images.js`. Products added later (id 13 and up) get a placeholder photo. The app loads it directly, for example with Coil or Glide. Every product gets one, but declare the field as nullable in the app anyway, in case an older server version doesn't send it.

### POST `/api/products/{id}/reviews` 🔒
```json
{ "rating": 5, "body": "Great" }
```
`rating` is 1 to 5 (default 5). `body` is required and is cut to 2000 characters. **201:** `{"reviews": [ ... ]}`, the updated list, newest first. **400:** `Review text is required.` **404:** `Product not found`.

## 4. Cart and checkout

The cart lives on the server, per user. Every cart endpoint returns the **cart** object:
```json
{
  "items": [
    { "product_id": 6, "quantity": 1, "name": "Mechanical Keyboard", "price": 129,
      "category": "Electronics", "image_url": "https://urx.co.in/cdn/shop/files/black-1_02a5590f-56df-435a-b4f0-f793f5785e88.png?v=1790938152" }
  ],
  "subtotal": 129,
  "promo": { "code": "SAVE10", "kind": "percent", "value": 10 },
  "discount": 12.9,
  "total": 116.1,
  "shipping_name": "Alice Anderson",
  "shipping_address": "12 Maple Street, Springfield"
}
```
`promo` is `null` when no code is applied. `kind` is `percent` or `fixed`. `shipping_name` and `shipping_address` are the user's saved name and address, the same values the website pre-fills in its checkout form. Use them to pre-fill the checkout screen, and let the user change them.

### GET `/api/cart` 🔒
Returns the cart. An empty cart is `{"items": [], "subtotal": 0, "promo": null, "discount": 0, "total": 0}`.

### POST `/api/cart/add` 🔒
```json
{ "product_id": 6, "quantity": 1 }
```
`quantity` is optional (1 to 99; adding a product that is already in the cart increases its quantity). **200:** the cart. **404:** `Product not found`. This is also what you get when the body has no `product_id`, for example when the app sends `productId`.

### POST `/api/cart/remove` 🔒
```json
{ "product_id": 6 }
```
**200:** the cart.

### POST `/api/cart/update` 🔒
Sets an exact quantity for an item already in the cart. `quantity` 0 removes the item; the maximum is 99.
```json
{ "product_id": 6, "quantity": 3 }
```
**200:** the cart. **400:** `Quantity must be a number, 0 or more.` **404:** `That item is not in your cart.` (use `/api/cart/add` to add a new item).

### POST `/api/cart/promo` 🔒
```json
{ "code": "SAVE10" }
```
Codes: `SAVE10` (10% off) and `WELCOME5` ($5 off), not case sensitive. **200:** the cart with `promo` and `discount` filled in. **400:** `That promo code is not valid.` (an invalid code also clears any code that was applied).

### POST `/api/cart/promo/remove` 🔒
No body. Removes the applied promo code. **200:** the cart, with `promo` `null` and `discount` 0.

### POST `/api/checkout` 🔒
Places a mock order. No payment is taken.
```json
{
  "items": [ { "product_id": 6, "price": 129, "quantity": 1 } ],
  "discount": 12.9,
  "shipping_name": "Alice Anderson",
  "shipping_address": "12 Maple Street, Springfield"
}
```
Send `items` and `discount` exactly as the last cart response had them: copy `product_id`, `price` and `quantity` from each cart item, and `discount` from the cart. The server uses these values as given (see the flaws section). **201:**
```json
{ "order_id": 3, "total": 116.1 }
```
**400:** `Your cart is empty or the shipping details are missing.` After a successful order the cart is emptied.

## 5. Orders

### GET `/api/orders` 🔒
Your orders, newest first. **200:**
```json
{ "orders": [ { "id": 3, "total": 116.1, "status": "Pending", "created_at": "2026-12-22 12:28:09" } ] }
```
`status` is `Pending` or `Shipped`.

### GET `/api/orders/{id}` 🔒
**200:**
```json
{
  "order": {
    "id": 1, "user_id": 2,
    "subtotal": 129, "discount": 12.9, "total": 116.1, "promo_code": "SAVE10",
    "shipping_name": "Alice Anderson", "shipping_address": "12 Maple Street, Springfield",
    "status": "Shipped", "created_at": "2026-12-22 12:28:07",
    "email": "alice@example.com", "first_name": "Alice", "last_name": "Anderson",
    "items": [
      { "product_id": 6, "name": "Mechanical Keyboard", "price": 129, "quantity": 1,
        "category": "Electronics", "image_url": "https://urx.co.in/cdn/shop/files/black-1_02a5590f-56df-435a-b4f0-f793f5785e88.png?v=1790938152" }
    ]
  }
}
```
`promo_code` is `null` when no code was used. **404:** `Order not found`.

## 6. Admin

These endpoints need the header `X-User-Role: admin` (and the lab key). **403:** `Admins only` without it.

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/api/admin/users` | none | `{"users": [{id, email, first_name, last_name, role, created_at}]}` |
| GET | `/api/admin/products` | none | `{"products": [ ...same as /api/products ]}`, newest first |
| POST | `/api/admin/products` | `{"name", "description", "price", "category_id"}` | **201** `{"product": {...}}` |

The create request:
```json
{ "name": "New", "description": "A new product", "price": 5, "category_id": 1 }
```
**400:** `Name, description, a valid price and a category are required.`

## 7. Other

| Method | Route | Response |
|---|---|---|
| GET | `/api` | A JSON list of all endpoints |
| GET | `/healthz` | `ok` (plain text, no headers needed) |

## 8. Reference data (seeded)

**Accounts:** `alice@example.com` and `bob@example.com`, password `Customer123!`. The admin is `admin@gsscart.local`; its password is in `lab-credentials.txt`.

**Categories and products:**

| Category | id | Products (id, price) |
|---|---|---|
| Apparel | 1 | 1 Classic Cotton T-Shirt 19.99, 2 Waterproof Rain Jacket 89.00, 3 Merino Wool Socks (3 pack) 24.50 |
| Electronics | 2 | 4 Wireless Earbuds 59.99, 5 USB-C Fast Charger 65W 39.00, 6 Mechanical Keyboard 129.00, 7 27" 4K Monitor 349.99 |
| Home & Kitchen | 3 | 8 Pour-Over Coffee Set 34.95, 9 Cast Iron Skillet 10" 29.99, 10 Bamboo Cutting Board 22.00 |
| Books | 4 | 11 Web Security Fundamentals 42.00, 12 The Pragmatic Cook 18.75 |

The data is rebuilt on every server restart, so anything created through the API (accounts, reviews, orders, admin products) is gone afterwards. The first product added through the admin API gets id 13.

## 9. Kotlin: models and Retrofit interface

```kotlin
// ---- Models ----
data class User(val id: Int, val email: String, val first_name: String, val last_name: String,
                val role: String, val phone: String? = null, val address: String? = null,
                val created_at: String? = null)
data class AuthResponse(val token: String, val token_type: String, val expires_at: String, val user: User)

data class Product(val id: Int, val name: String, val description: String, val price: Double,
                   val category_id: Int, val category: String, val image_url: String?,
                   val rating_avg: Double = 0.0, val review_count: Int = 0,
                   val stock: Int? = null)
data class Category(val id: Int, val name: String)
data class Review(val id: Int, val rating: Int, val body: String, val created_at: String,
                  val first_name: String, val last_name: String)

data class CartItem(val product_id: Int, val quantity: Int, val name: String, val price: Double,
                    val category: String?, val image_url: String?)
data class Promo(val code: String, val kind: String, val value: Double)
data class Cart(val items: List<CartItem>, val subtotal: Double, val promo: Promo?,
                val discount: Double, val total: Double,
                val shipping_name: String = "", val shipping_address: String = "")

data class OrderSummary(val id: Int, val total: Double, val status: String, val created_at: String)
data class OrderDetail(val id: Int, val user_id: Int, val subtotal: Double, val discount: Double,
                       val total: Double, val promo_code: String?, val shipping_name: String,
                       val shipping_address: String, val status: String, val created_at: String,
                       val email: String, val first_name: String, val last_name: String,
                       val items: List<CartItem>)

// ---- Responses ----
data class ProductsResponse(val query: String, val products: List<Product>)
data class ProductDetailResponse(val product: Product, val reviews: List<Review>)
data class CategoriesResponse(val categories: List<Category>)
data class ReviewsResponse(val reviews: List<Review>)
data class ProfileResponse(val profile: User, val orders: List<OrderSummary>)
data class OrdersResponse(val orders: List<OrderSummary>)
data class OrderResponse(val order: OrderDetail)
data class MeResponse(val user: User)
data class CheckoutResponse(val order_id: Int, val total: Double)
data class OkResponse(val ok: Boolean)

// ---- Requests (the @SerializedName values are what the server expects) ----
data class LoginRequest(val email: String, val password: String)
data class RegisterRequest(
    @SerializedName("first_name") val firstName: String,
    @SerializedName("last_name") val lastName: String,
    val email: String, val password: String,
    val phone: String? = null, val address: String? = null)
data class AddToCartRequest(@SerializedName("product_id") val productId: Int, val quantity: Int = 1)
data class ProductIdRequest(@SerializedName("product_id") val productId: Int)
data class UpdateCartRequest(@SerializedName("product_id") val productId: Int, val quantity: Int)
data class PromoRequest(val code: String)
data class ReviewRequest(val rating: Int, val body: String)
data class CheckoutItem(@SerializedName("product_id") val productId: Int, val price: Double, val quantity: Int)
data class CheckoutRequest(
    val items: List<CheckoutItem>, val discount: Double,
    @SerializedName("shipping_name") val shippingName: String,
    @SerializedName("shipping_address") val shippingAddress: String)

// ---- Retrofit ----
interface GssCartApi {
    @POST("api/register") suspend fun register(@Body b: RegisterRequest): Response<AuthResponse>
    @POST("api/login") suspend fun login(@Body b: LoginRequest): Response<AuthResponse>
    @POST("api/logout") suspend fun logout(): Response<OkResponse>
    @GET("api/me") suspend fun me(): Response<MeResponse>
    @GET("api/profile") suspend fun profile(): Response<ProfileResponse>

    @GET("api/categories") suspend fun categories(): Response<CategoriesResponse>
    @GET("api/products") suspend fun products(
        @Query("q") q: String? = null, @Query("category") category: Int? = null
    ): Response<ProductsResponse>
    @GET("api/products/{id}") suspend fun product(@Path("id") id: Int): Response<ProductDetailResponse>
    @POST("api/products/{id}/reviews") suspend fun addReview(
        @Path("id") id: Int, @Body b: ReviewRequest): Response<ReviewsResponse>

    @GET("api/cart") suspend fun cart(): Response<Cart>
    @POST("api/cart/add") suspend fun addToCart(@Body b: AddToCartRequest): Response<Cart>
    @POST("api/cart/remove") suspend fun removeFromCart(@Body b: ProductIdRequest): Response<Cart>
    @POST("api/cart/update") suspend fun updateCart(@Body b: UpdateCartRequest): Response<Cart>
    @POST("api/cart/promo") suspend fun applyPromo(@Body b: PromoRequest): Response<Cart>
    @POST("api/cart/promo/remove") suspend fun removePromo(): Response<Cart>
    @POST("api/checkout") suspend fun checkout(@Body b: CheckoutRequest): Response<CheckoutResponse>

    @GET("api/orders") suspend fun orders(): Response<OrdersResponse>
    @GET("api/orders/{id}") suspend fun order(@Path("id") id: Int): Response<OrderResponse>
}

// ---- OkHttp: adds the lab key and the token to every request ----
val client = OkHttpClient.Builder()
    .addInterceptor { chain ->
        val request = chain.request().newBuilder()
            .header("X-Lab-Key", LAB_KEY)
            .apply { token?.let { header("Authorization", "Bearer $it") } }
            .build()
        chain.proceed(request)
    }
    .build()

val api = Retrofit.Builder()
    .baseUrl("https://<your-hostname>/")
    .client(client)
    .addConverterFactory(GsonConverterFactory.create())
    .build()
    .create(GssCartApi::class.java)
```

## 10. curl examples

```sh
H='X-Lab-Key: <lab password>'
BASE=https://<your-hostname>

# Log in and keep the token
TOKEN=$(curl -s $BASE/api/login -H "$H" -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"Customer123!"}' | jq -r .token)

# Browse
curl -s "$BASE/api/products?category=2" -H "$H"
curl -s $BASE/api/products/6 -H "$H"

# Cart
curl -s $BASE/api/cart/add -H "$H" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"product_id":6,"quantity":1}'
curl -s $BASE/api/cart -H "$H" -H "Authorization: Bearer $TOKEN"
```

## 11. Deliberate flaws that affect the API

These are the training exercises. The app and the website share the same server code, so each one works from both.

| Flaw | Endpoint | How to trigger |
|---|---|---|
| SQL injection (login) | `POST /api/login` | Email `' OR 1=1 --` with any password logs in as the admin. |
| SQL injection (search) | `GET /api/products?q=` | `q=') UNION SELECT id, email, password_hash, 0, 0, role FROM users --` returns user emails and password hashes as "products". |
| IDOR (profile) | `GET /api/profile?id=` | Use another user's id, for example `?id=1`. |
| IDOR (orders) | `GET /api/orders/{id}` | Read an order that belongs to someone else, for example `/api/orders/1` as bob. |
| Broken access control | `/api/admin/*` | The `X-User-Role: admin` header is enough. No admin login is checked. |
| Price manipulation | `POST /api/checkout` | Change `price` or `discount` in the body. The server uses the values the app sends. |
| Stored XSS | `POST /api/products/{id}/reviews` | Review text is stored and returned unchanged. It runs script if the app shows it as HTML, for example in a WebView. A plain text view shows it as text and is safe. |
