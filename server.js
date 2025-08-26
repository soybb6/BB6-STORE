
import dotenv from "dotenv";
dotenv.config();

import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import slowDown from "express-slow-down";
import cookieSession from "cookie-session";
import csrf from "csurf";
import passport from "passport";
import DiscordStrategy from "passport-discord";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";

import db from "./db.js";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Security & middleware
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan("tiny"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const limiter = rateLimit({ windowMs: 60*1000, max: 100, standardHeaders: true, legacyHeaders: false });
app.use(limiter);
const speedLimiter = slowDown({ windowMs: 60*1000, delayAfter: 80, delayMs: 200 });
app.use(speedLimiter);

app.use(cookieSession({
  name: "bb6_sid",
  keys: [process.env.SESSION_SECRET || "dev_secret"],
  maxAge: 1000*60*60*24*30,
  sameSite: "lax",
  secure: (process.env.NODE_ENV === "production")
}));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

const csrfProtection = csrf();
app.use(csrfProtection);

// Passport session
passport.serializeUser((user, done)=> done(null, user.id));
passport.deserializeUser((id, done)=>{
  try{
    const row = db.prepare("SELECT * FROM users WHERE id=?").get(id);
    done(null, row || null);
  }catch(e){ done(e); }
});

// Discord strategy
if (process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET){
  passport.use(new DiscordStrategy(
    {
      clientID: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
      callbackURL: process.env.DISCORD_CALLBACK_URL,
      scope: ["identify","email"]
    },
    (accessToken, refreshToken, profile, done)=>{
      try {
        const existing = db.prepare("SELECT * FROM users WHERE provider=? AND providerId=?").get("discord", profile.id);
        if (existing) return done(null, existing);
        const username = profile.username + (profile.discriminator ? ("#" + profile.discriminator) : "");
        const email = profile.email || null;
        const info = db.prepare("INSERT INTO users (provider, providerId, username, email, avatar) VALUES (?,?,?,?,?)")
          .run("discord", profile.id, username, email, profile.avatar || null);
        const created = db.prepare("SELECT * FROM users WHERE id=?").get(info.lastInsertRowid);
        done(null, created);
      } catch (e){ done(e); }
    }
  ));
}

// Google strategy
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET){
  passport.use(new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL
    },
    (accessToken, refreshToken, profile, done)=>{
      try {
        const existing = db.prepare("SELECT * FROM users WHERE provider=? AND providerId=?").get("google", profile.id);
        if (existing) return done(null, existing);
        const email = (profile.emails && profile.emails[0] && profile.emails[0].value) || null;
        const username = profile.displayName || email || "google_user";
        const info = db.prepare("INSERT INTO users (provider, providerId, username, email, avatar) VALUES (?,?,?,?,?)")
          .run("google", profile.id, username, email, null);
        const created = db.prepare("SELECT * FROM users WHERE id=?").get(info.lastInsertRowid);
        done(null, created);
      } catch (e){ done(e); }
    }
  ));
}

app.use(passport.initialize());
app.use(passport.session());

// Helpers & locals
function requireAuth(req,res,next){ if(req.user) return next(); res.redirect("/login"); }
app.use((req,res,next)=>{
  res.locals.user = req.user || null;
  res.locals.csrfToken = req.csrfToken();
  res.locals.supportInvite = process.env.DISCORD_SUPPORT_INVITE || "#";
  next();
});

// Routes
app.get("/", (req,res)=> res.render("home"));
app.get("/login", (req,res)=> res.render("login"));
app.get("/logout", (req,res)=>{ req.session = null; res.redirect("/"); });

// OAuth routes
if (passport._strategies.discord){
  app.get("/auth/discord", passport.authenticate("discord"));
  app.get("/auth/discord/callback",
    passport.authenticate("discord", { failureRedirect: "/login" }),
    (req,res)=> res.redirect("/dashboard"));
}
if (passport._strategies.google){
  app.get("/auth/google", passport.authenticate("google", { scope: ["profile","email"] }));
  app.get("/auth/google/callback",
    passport.authenticate("google", { failureRedirect: "/login" }),
    (req,res)=> res.redirect("/dashboard"));
}

// Redeem key
app.post("/redeem", requireAuth, (req,res)=>{
  const code = String(req.body.code||"").toUpperCase().replace(/[^A-Z]/g,"");
  if (!code) return res.render("redeem", { error: "Ingresa una key válida", success: null });
  const row = db.prepare("SELECT * FROM keys WHERE code=?").get(code);
  if (!row) return res.render("redeem", { error: "Key inválida", success: null });
  if (row.ownerUserId && row.ownerUserId !== req.user.id){
    return res.render("redeem", { error: "Esa key ya está asociada a otro usuario", success: null });
  }
  if (!row.ownerUserId){
    db.prepare("UPDATE keys SET ownerUserId=? WHERE id=?").run(req.user.id, row.id);
  }
  return res.render("redeem", { error: null, success: "Key añadida a tu cuenta. ¡Ya puedes descargar!" });
});

// Dashboard & categories
app.get("/dashboard", requireAuth, (req,res)=>{
  const ownedKeys = db.prepare("SELECT code FROM keys WHERE ownerUserId=?").all(req.user.id);
  const downloads = db.prepare("SELECT * FROM downloads WHERE userId=? ORDER BY id DESC LIMIT 20").all(req.user.id);
  res.render("dashboard", { ownedKeys, downloads });
});

app.get("/category/:name", requireAuth, (req,res)=>{
  const name = req.params.name;
  if (!["roblox","mta","spoofers"].includes(name)) return res.status(404).send("No existe");
  res.render("category", { name });
});

// Downloads
app.get("/download/:product", requireAuth, (req,res)=>{
  const hasKey = db.prepare("SELECT 1 FROM keys WHERE ownerUserId=? LIMIT 1").get(req.user.id);
  if (!hasKey) return res.status(403).send("Necesitas una key asociada a tu cuenta");
  const product = req.params.product;
  if (!["roblox","mta","spoofers"].includes(product)) return res.status(404).send("No existe");
  const filePath = path.join(__dirname, "public", "downloads", `${product}.txt`);
  if (!fs.existsSync(filePath)) return res.status(404).send("Archivo no disponible");
  db.prepare("INSERT INTO downloads (userId, product) VALUES (?,?)").run(req.user.id, product);
  res.download(filePath, `${product}.txt`);
});

app.get("/support", (req,res)=> res.render("support"));
app.get("/redeem", requireAuth, (req,res)=> res.render("redeem", { error: null, success: null }));

// Errors
app.use((err, req, res, next)=>{
  console.error(err);
  res.status(500).render("error", { message: "Error del servidor" });
});

app.listen(PORT, ()=> console.log(`✅ BB6 OAuth Store en http://0.0.0.0:${PORT}`));
