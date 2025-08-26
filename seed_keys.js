
import db from "./db.js";

function randomKey(len=12){
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let out = "";
  for(let i=0;i<len;i++) out += letters[Math.floor(Math.random()*letters.length)];
  return out;
}

const stmt = db.prepare("INSERT OR IGNORE INTO keys (code) VALUES (?)");
let pool = [];
for (let i=0;i<30;i++){
  const k = randomKey();
  pool.push(k);
  stmt.run(k);
}
console.log("✅ Keys creadas:", pool.join(", "));
