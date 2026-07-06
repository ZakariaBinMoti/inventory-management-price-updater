# 📦 Installation & Deployment Guide
## Inventory Management & Price Updater — Shopify App

This guide walks you through setting up, developing, deploying, and installing your Shopify app.

---

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [Step 1: Create a Shopify Partner Account & App](#step-1-create-a-shopify-partner-account--app)
3. [Step 2: Set Up the Database (Neon PostgreSQL)](#step-2-set-up-the-database-neon-postgresql)
4. [Step 3: Configure Environment Variables](#step-3-configure-environment-variables)
5. [Step 4: Local Development](#step-4-local-development)
6. [Step 5: Deploy to Vercel](#step-5-deploy-to-vercel)
7. [Step 6: Connect Vercel to Shopify](#step-6-connect-vercel-to-shopify)
8. [Step 7: Install on Your Client's Store](#step-7-install-on-your-clients-store)
9. [How the App Works](#how-the-app-works)
10. [Troubleshooting](#troubleshooting)

---

## Prerequisites

Before you begin, make sure you have:
- **Node.js 18+** installed — [Download](https://nodejs.org/)
- **npm** or **yarn** package manager
- **Git** installed — [Download](https://git-scm.com/)
- **Shopify CLI** installed:
  ```bash
  npm install -g @shopify/cli @shopify/app
  ```
- A **GitHub account** (for Vercel deployment)
- A **Vercel account** — [Sign up](https://vercel.com)

---

## Step 1: Create a Shopify Partner Account & App

### 1.1 — Create Partner Account
1. Go to [partners.shopify.com](https://partners.shopify.com)
2. Click **"Join now"** and fill in your details
3. Once logged in, you'll see the Partner Dashboard

### 1.2 — Create a New App
1. In the Partner Dashboard, go to **Apps** → **Create app**
2. Choose **"Create app manually"**
3. Fill in:
   - **App name**: `Inventory Management & Price Updater`
   - **App URL**: `https://localhost` (we'll update this later)
4. Click **Create app**
5. You'll see your **API Key** and **API Secret Key** — save these!

### 1.3 — Configure API Scopes
1. Go to your app's settings → **Configuration**
2. Under **Access scopes**, add:
   - `read_products`
   - `write_products`
   - `read_inventory`
   - `write_inventory`
   - `read_locations`
3. Save changes

### 1.4 — Create a Development Store (for testing)
1. In Partner Dashboard → **Stores** → **Add store**
2. Choose **"Development store"**
3. Fill in store details and create it
4. Add some test products with variants and inventory

---

## Step 2: Set Up the Database (Neon PostgreSQL)

Vercel is serverless, so we need a cloud database instead of SQLite.

### 2.1 — Create Neon Account
1. Go to [neon.tech](https://neon.tech) and sign up (free tier available)
2. Create a new **project** (e.g., "shopify-inventory-app")
3. Create a new **database** (default is fine)

### 2.2 — Get Connection String
1. In your Neon dashboard, click **"Connection details"**
2. Copy the **connection string** — it looks like:
   ```
   postgresql://username:password@ep-xxxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```
3. Save this — you'll need it for your `.env` file

---

## Step 3: Configure Environment Variables

### 3.1 — Create `.env` File
In your project root, copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

### 3.2 — Fill in Values
Edit `.env` with your actual values:
```env
# From Shopify Partner Dashboard → Your App → API credentials
SHOPIFY_API_KEY=your_actual_api_key
SHOPIFY_API_SECRET=your_actual_api_secret

# For local dev, this will be set automatically by shopify app dev
# For production, this will be your Vercel URL
SHOPIFY_APP_URL=https://your-app.vercel.app

# API scopes
SCOPES=read_products,write_products,read_inventory,write_inventory,read_locations

# Your Neon PostgreSQL connection string
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require

# Generate a random string for this (e.g., use a password generator)
SESSION_SECRET=your-random-secret-string-here
```

---

## Step 4: Local Development

### 4.1 — Install Dependencies
```bash
cd "Inventory Management Tool and Price Updater"
npm install
```

### 4.2 — Set Up Database
```bash
npx prisma generate
npx prisma db push
```
This creates the Session table in your Neon database.

### 4.3 — Update shopify.app.toml
Edit `shopify.app.toml` and replace `YOUR_CLIENT_ID_HERE` with your actual **Client ID** from the Shopify Partner Dashboard (this is the same as your API Key).

### 4.4 — Start Development Server
```bash
shopify app dev
```
This will:
1. Start a local dev server
2. Create an ngrok tunnel
3. Update your app URLs automatically
4. Open your dev store with the app installed

### 4.5 — Test the App
- Navigate to **Dashboard** — see product stats
- Go to **Inventory Management** — edit quantities in the spreadsheet
- Go to **Price Updater** — preview and apply price changes
- Test all filter types (collection, tags, title, etc.)

---

## Step 5: Deploy to Vercel

### 5.1 — Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit: Inventory Management & Price Updater app"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

### 5.2 — Import to Vercel
1. Go to [vercel.com/new](https://vercel.com/new)
2. Click **"Import Git Repository"**
3. Select your GitHub repo
4. Vercel will auto-detect it as a Remix project

### 5.3 — Set Environment Variables
In the Vercel import wizard (or later in Project Settings → Environment Variables), add:

| Variable | Value |
|:---|:---|
| `SHOPIFY_API_KEY` | Your API key from Partner Dashboard |
| `SHOPIFY_API_SECRET` | Your API secret from Partner Dashboard |
| `SHOPIFY_APP_URL` | `https://your-app-name.vercel.app` (your Vercel URL) |
| `SCOPES` | `read_products,write_products,read_inventory,write_inventory,read_locations` |
| `DATABASE_URL` | Your Neon PostgreSQL connection string |
| `SESSION_SECRET` | A random secret string |

### 5.4 — Deploy
Click **"Deploy"** — Vercel will build and deploy your app.

### 5.5 — Disable Deployment Protection
**IMPORTANT**: This step is critical for embedded Shopify apps!
1. Go to your Vercel project → **Settings** → **Deployment Protection**
2. Turn **OFF** "Vercel Authentication"
3. This prevents 401 errors when Shopify tries to load your app in its iframe

---

## Step 6: Connect Vercel to Shopify

### 6.1 — Update App URLs in Partner Dashboard
1. Go to [partners.shopify.com](https://partners.shopify.com) → **Apps** → Your App
2. Click **"Configuration"** (or **"App setup"**)
3. Update these fields:
   - **App URL**: `https://your-app-name.vercel.app/app`
   - **Allowed redirection URL(s)**:
     ```
     https://your-app-name.vercel.app/auth/callback
     https://your-app-name.vercel.app/auth/shopify/callback
     https://your-app-name.vercel.app/api/auth/callback
     ```
4. Save changes

### 6.2 — Update shopify.app.toml
Update your `shopify.app.toml` with the production URL:
```toml
application_url = "https://your-app-name.vercel.app"

[auth]
redirect_urls = [
  "https://your-app-name.vercel.app/auth/callback",
  "https://your-app-name.vercel.app/auth/shopify/callback",
  "https://your-app-name.vercel.app/api/auth/callback"
]
```

Then push the config:
```bash
shopify app config push
```

---

## Step 7: Install on Your Client's Store

### Option A: Install via Partner Dashboard (Recommended for custom apps)
1. In your Partner Dashboard → **Apps** → Your App
2. Click **"Select store"** or **"Test on store"**
3. Enter your client's store URL (e.g., `my-client-store.myshopify.com`)
4. You'll be redirected to the OAuth consent screen
5. Your client clicks **"Install app"**
6. The app will appear in their Shopify Admin sidebar under **Apps**

### Option B: Generate Install Link
Share this URL with your client:
```
https://your-client-store.myshopify.com/admin/oauth/authorize?client_id=YOUR_API_KEY&scope=read_products,write_products,read_inventory,write_inventory,read_locations&redirect_uri=https://your-app-name.vercel.app/auth/callback
```
Replace `your-client-store`, `YOUR_API_KEY`, and `your-app-name` with actual values.

### Option C: Direct Install from Shopify Admin
1. Your client logs into their Shopify Admin
2. Goes to **Settings** → **Apps and sales channels** → **Develop apps** (if custom) or searches in App Store
3. Installs the app and approves permissions

---

## How the App Works

### Architecture Flow
```
Client's Browser → Shopify Admin → Your App (embedded iframe on Vercel)
                                        ↓
                                  Shopify Admin API (GraphQL)
                                        ↓
                                  Product & Inventory Data
```

1. **Authentication**: When the app loads, Shopify's App Bridge handles authentication via session tokens. The `@shopify/shopify-app-remix` package validates these tokens automatically.

2. **Inventory Management**: 
   - Fetches products with inventory data via GraphQL API
   - Displays in an Excel-like spreadsheet with inline editing
   - When you save, it calls `inventorySetQuantities` to set absolute values
   - Supports filtering by collection, tags, title, type, vendor, SKU

3. **Price Updater**:
   - Fetches products matching your filter criteria
   - Calculates new prices based on your chosen action (%, fixed, etc.)
   - Preview shows before/after prices
   - Apply calls `productVariantsBulkUpdate` for each product's variants
   - Supports both main price and compare-at price

### API Rate Limits
- Shopify's GraphQL API uses a point-based throttle (1,000 points/second)
- The app batches inventory updates (250 items per call)
- Price updates are batched per product automatically

---

## Troubleshooting

### Blank Screen / App Won't Load
- **Check**: Is "Vercel Authentication" disabled? (Project Settings → Deployment Protection)
- **Check**: Does `SHOPIFY_APP_URL` match your actual Vercel URL?
- **Check**: Are all redirect URLs configured in both `shopify.app.toml` and Partner Dashboard?

### 401 Unauthorized Errors
- Disable Vercel's Deployment Protection
- Ensure `SHOPIFY_API_KEY` and `SHOPIFY_API_SECRET` are correct in Vercel env vars
- Clear browser cache and try again

### Database Connection Errors
- Verify your `DATABASE_URL` is correct
- Make sure it includes `?sslmode=require` for Neon
- Run `npx prisma db push` to ensure the schema is deployed

### "App not found" Error
- Make sure `client_id` in `shopify.app.toml` matches your app's API Key
- Run `shopify app config push` to sync settings

### Products Not Loading
- Verify API scopes include `read_products` and `read_inventory`
- Your client may need to re-install the app if scopes were changed
- Check Vercel function logs for GraphQL errors

### Prices Not Updating
- Verify `write_products` scope is granted
- Check if products are "active" — draft products may behave differently
- Look for `userErrors` in the Vercel function logs

---

## Quick Reference

| Resource | URL |
|:---|:---|
| Shopify Partner Dashboard | [partners.shopify.com](https://partners.shopify.com) |
| Neon Database | [console.neon.tech](https://console.neon.tech) |
| Vercel Dashboard | [vercel.com/dashboard](https://vercel.com/dashboard) |
| Shopify Admin API Docs | [shopify.dev/docs/api/admin-graphql](https://shopify.dev/docs/api/admin-graphql) |
| Polaris Components | [polaris.shopify.com](https://polaris.shopify.com) |
