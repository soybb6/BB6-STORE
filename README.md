
# BB6 OAuth Store 👽

Tienda digital con login por **Discord/Google**, sistema de **keys** de un solo uso (asignadas al primer usuario que las redime), categorías (Roblox, MTA, Spoofers) y página de soporte.

## Requisitos
- Node.js 18+
- (Opcional) Docker
- Cuenta en Discord Developer Portal y Google Cloud Console (para OAuth)

## Variables de entorno
Crea `.env` desde `.env.example` y completa tus credenciales. Importante ajustar `DB_PATH` a `/data/bb6.sqlite` si montas un disco persistente en Render/Railway.

## Uso local
```bash
npm install
npm run seed:keys   # genera 30 keys
npm start
# http://localhost:3000
```

## Deploy en Render (recomendado)
1. Sube este repo a GitHub.
2. En Render > New > Web Service > Conecta tu repo.
3. Build: `npm install` — Start: `npm start`
4. Añade **Disk** (1GB) con mount path `/data`.
5. Variables de entorno:
   - `NODE_ENV=production`
   - `SESSION_SECRET=...`
   - `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`
   - `DISCORD_CALLBACK_URL=https://TU_DOMINIO/auth/discord/callback`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_CALLBACK_URL=https://TU_DOMINIO/auth/google/callback`
   - `DB_PATH=/data/bb6.sqlite`
   - `DISCORD_SUPPORT_INVITE=https://discord.gg/ruKZgaynUg`
6. Deploy y abre la URL pública.
7. Corre una vez: **Shell >** `npm run seed:keys` (o `Render One-off job`) para generar las keys.

## Deploy en Railway
1. Sube este repo a GitHub.
2. Railway > New Project > Deploy from GitHub.
3. Añade un **Volume** y móntalo en `/data`.
4. Variables de entorno: igual que Render (usa `DB_PATH=/data/bb6.sqlite`).
5. Deploy. Luego ejecuta una **Command**: `npm run seed:keys` para crear las keys.

## Cambios rápidos
- Reemplaza archivos reales en `public/downloads/*.txt`.
- Estilos en `public/style.css`.
- Vistas en `views/*`.

---

> Nota: Este proyecto guarda usuarios y keys en **SQLite**. En producción, monta un disco persistente para que la base no se pierda al redeploy.
