// «Palio con gli amici»: qui i dispositivi si PRESENTANO e basta. Il gioco poi
// viaggia direttamente da un computer all'altro (WebRTC, vedi ../stanza.js): da
// questo server passano solo le due "lettere di presentazione" (sdp) di ogni amico.
// Store: stesso Redis REST di api/account.js, tutto con scadenza.
//
// Azioni (POST con body JSON { azione: ... }), risposta { ok:true, ... } o { ok:false, errore }:
//   · apri     {}                                  → { codice, gettone }
//   · offri    { codice, id, nome, sdp, giro? }    → l'ospite lascia la sua offerta
//   · ritira   { codice, gettone, rinnova? }       → { offerte:[{ id, nome, sdp, giro }] } (solo il padrone)
//   · rispondi { codice, gettone, id, sdp, giro? } → risposta per l'ospite (oppure rifiuto:"piena" al posto di sdp)
//   · risposta { codice, id, giro? }               → { sdp } oppure { rifiuto } oppure { attesa:true }
//   · chiudi   { codice, gettone }
// `giro` è l'etichetta di UN tentativo: chi ricarica la pagina o si ricollega non
// deve ricevere la risposta destinata al tentativo di prima (non funzionerebbe).
//
// Il gettone non si salva mai in chiaro (solo il suo hash) e sdp e gettoni non
// finiscono mai nei log.

const crypto = require("crypto");

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const VITA_STANZA = 3 * 60 * 60;   // la stanza vive 3 ore, rinnovate da "ritira"
const VITA_OFFERTA = 120;          // l'ospite aspetta al massimo 45 s: oltre e' roba vecchia
const OFFERTA_FRESCA = 60 * 1000;
const VITA_RISPOSTA = 120;
const SDP_MAX = 12 * 1024;
const CODA_MAX = 40;
// Niente vocali (cosi' non escono parole, tantomeno parolacce) e niente lettere che si confondono.
const LETTERE = "BCDFGHJKLMNPRSTVWXZ";

const kStanza = (c) => `palio:stanza:${c}`;                       // hash del gettone
const kOfferte = (c) => `palio:stanza:${c}:offerte`;              // LISTA di offerte
const kRisposta = (c, id, giro) => `palio:stanza:${c}:r:${id}:${giro}`;

async function redisPipeline(commands) {
  const res = await fetch(`${REDIS_URL}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error("redis " + res.status);
  return res.json(); // [{ result: ... }, ...]
}

// ── PROTEZIONI (come in api/account.js: si contano i tentativi per indirizzo IP) ──
const RL_FINESTRA = 15 * 60;
const MAX_APERTURE = 20;       // stanze aperte per IP in 15 minuti
const MAX_SBAGLIATI = 40;      // codici o gettoni sbagliati per IP in 15 minuti
const kAperture = (ip) => `palio:rl:stanza-apri:${ip}`;
const kSbagliati = (ip) => `palio:rl:stanza-cod:${ip}`;
const MAX_OFFERTE = 60;        // offerte per IP in 15 minuti (ogni tentativo di entrare ne fa una)
const kOfferteIp = (ip) => `palio:rl:stanza-offri:${ip}`;
function ipDi(req) {
  const h = (req && req.headers) || {};
  return String(h["x-forwarded-for"] || h["x-real-ip"] || "").split(",")[0].trim().slice(0, 64) || "sconosciuto";
}
// Conta un tentativo e dice a quanti siamo; la scadenza nasce insieme al contatore.
async function segnaTentativo(chiave) {
  const out = await redisPipeline([["SET", chiave, "0", "EX", RL_FINESTRA, "NX"], ["INCR", chiave]]);
  return Number(out[1] && out[1].result) || 0;
}
const impronta = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
// Confronto a tempo costante fra il gettone ricevuto e l'hash salvato.
function gettoneGiusto(gettone, salvato) {
  if (typeof gettone !== "string" || !gettone || typeof salvato !== "string") return false;
  const a = Buffer.from(impronta(gettone)), b = Buffer.from(salvato);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── PULIZIA DI QUELLO CHE ARRIVA ─────────────────────────────────────────────
function codiceDi(b) {
  const c = String(b.codice || "").toUpperCase().replace(/[^A-Z]/g, "");
  return c.length === 4 ? c : null;
}
const idDi = (b) => (typeof b.id === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(b.id) ? b.id : null);
const giroDi = (b) => (typeof b.giro === "string" && /^[A-Za-z0-9]{1,16}$/.test(b.giro) ? b.giro : "0");
const sdpDi = (b) => (typeof b.sdp === "string" && b.sdp.startsWith("v=0") && b.sdp.length <= SDP_MAX ? b.sdp : null);
function nomeDi(b) {
  const n = String(b.nome || "").slice(0, 200).replace(/[^\p{L}\p{M}\p{N} .'’_-]/gu, "").replace(/\s+/g, " ").trim();
  return [...n].slice(0, 16).join("").trim() || "Amico";
}

const no = (res, stato, errore) => { res.status(stato).json({ ok: false, errore }); };
const si = (res, dati) => { res.status(200).json({ ok: true, ...dati }); };

// Legge la stanza (hash del gettone) e i tentativi sbagliati di chi chiama, in un
// comando solo. Redis ogni tanto risponde vuoto: prima di dire che la stanza non
// c'e' si riprova una volta. Se qualcosa non va risponde lei e torna null.
// Chi ha il gettone giusto passa sempre, anche se dal suo indirizzo hanno sbagliato in tanti.
async function leggiStanza(codice, ip, res, gettone) {
  if (!codice) { no(res, 404, "stanza-inesistente"); return null; }
  for (let giro = 0; giro < 2; giro += 1) {
    if (giro) await new Promise((ok) => setTimeout(ok, 250));
    const out = await redisPipeline([["MGET", kStanza(codice), kSbagliati(ip)]]);
    const [salvato, sbagliati] = (out[0] && out[0].result) || [];
    if (gettone && gettoneGiusto(gettone, salvato)) return salvato;
    if (Number(sbagliati) >= MAX_SBAGLIATI) { no(res, 429, "troppi-tentativi"); return null; }
    if (salvato) return String(salvato);
  }
  await segnaTentativo(kSbagliati(ip));
  no(res, 404, "stanza-inesistente");
  return null;
}
async function soloPadrone(b, codice, ip, res) {
  const salvato = await leggiStanza(codice, ip, res, b.gettone);
  if (!salvato) return false;
  if (gettoneGiusto(b.gettone, salvato)) return true;
  await segnaTentativo(kSbagliati(ip));
  no(res, 403, "non-autorizzato");
  return false;
}

// ── AZIONI ───────────────────────────────────────────────────────────────────
async function apri(ip, res) {
  if ((await segnaTentativo(kAperture(ip))) > MAX_APERTURE) return no(res, 429, "troppi-tentativi");
  const gettone = crypto.randomBytes(24).toString("hex");
  for (let i = 0; i < 6; i += 1) {
    let codice = "";
    for (let k = 0; k < 4; k += 1) codice += LETTERE[crypto.randomInt(LETTERE.length)];
    const out = await redisPipeline([["SET", kStanza(codice), impronta(gettone), "EX", VITA_STANZA, "NX"]]);
    if (out[0] && out[0].result === "OK") return si(res, { codice, gettone });
  }
  return no(res, 503, "riprova");
}

async function offri(b, codice, ip, res) {
  const id = idDi(b), sdp = sdpDi(b);
  if (!id || !sdp) return no(res, 400, "dati-non-validi");
  if ((await segnaTentativo(kOfferteIp(ip))) > MAX_OFFERTE) return no(res, 429, "troppi-tentativi");
  if (!(await leggiStanza(codice, ip, res))) return undefined;
  const offerta = JSON.stringify({ id, nome: nomeDi(b), sdp, giro: giroDi(b), t: Date.now() });
  // Oltre 40 in coda restano le piu' recenti (le vecchie sono di chi ha gia' smesso di aspettare).
  await redisPipeline([
    ["RPUSH", kOfferte(codice), offerta],
    ["LTRIM", kOfferte(codice), -CODA_MAX, -1],
    ["EXPIRE", kOfferte(codice), VITA_OFFERTA],
  ]);
  return si(res, {});
}

async function ritira(b, codice, ip, res) {
  if (!(await soloPadrone(b, codice, ip, res))) return undefined;
  const cmds = [["LPOP", kOfferte(codice), CODA_MAX]];
  // Il gioco chiede ogni pochi secondi: con rinnova:false risparmia un comando
  // quando ha gia' rinnovato da poco.
  if (b.rinnova !== false) cmds.push(["EXPIRE", kStanza(codice), VITA_STANZA]);
  const out = await redisPipeline(cmds);
  const righe = out[0] && out[0].result;
  const perId = new Map();   // di ogni ospite conta solo l'ultima offerta
  for (const r of Array.isArray(righe) ? righe : righe ? [righe] : []) {
    let o = null;
    try { o = typeof r === "string" ? JSON.parse(r) : r; } catch (e) { o = null; }
    if (!o || !o.id || !o.sdp || Date.now() - Number(o.t || 0) > OFFERTA_FRESCA) continue;
    perId.delete(o.id);
    perId.set(o.id, { id: o.id, nome: o.nome, sdp: o.sdp, giro: o.giro });
  }
  return si(res, { offerte: [...perId.values()] });
}

async function rispondi(b, codice, ip, res) {
  const id = idDi(b), sdp = sdpDi(b);
  const rifiuto = b.rifiuto === "piena" ? "piena" : null;
  if (!id || (!sdp && !rifiuto)) return no(res, 400, "dati-non-validi");
  if (!(await soloPadrone(b, codice, ip, res))) return undefined;
  await redisPipeline([["SET", kRisposta(codice, id, giroDi(b)), sdp || "no:" + rifiuto, "EX", VITA_RISPOSTA]]);
  return si(res, {});
}

async function risposta(b, codice, res) {
  const id = idDi(b);
  if (!codice || !id) return no(res, 400, "dati-non-validi");
  const out = await redisPipeline([["GET", kRisposta(codice, id, giroDi(b))]]);
  const r = out[0] && out[0].result;
  if (!r) return si(res, { attesa: true });
  if (String(r).startsWith("no:")) return si(res, { rifiuto: String(r).slice(3) });
  return si(res, { sdp: String(r) });
}

async function chiudi(b, codice, ip, res) {
  if (!(await soloPadrone(b, codice, ip, res))) return undefined;
  await redisPipeline([["DEL", kStanza(codice), kOfferte(codice)]]);
  return si(res, {});
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!REDIS_URL || !REDIS_TOKEN) return no(res, 503, "no-store");
  if (req.method !== "POST") return no(res, 405, "metodo");

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== "object") return no(res, 400, "dati-non-validi");
  const ip = ipDi(req), codice = codiceDi(b);

  try {
    if (b.azione === "apri") return await apri(ip, res);
    if (b.azione === "offri") return await offri(b, codice, ip, res);
    if (b.azione === "ritira") return await ritira(b, codice, ip, res);
    if (b.azione === "rispondi") return await rispondi(b, codice, ip, res);
    if (b.azione === "risposta") return await risposta(b, codice, res);
    if (b.azione === "chiudi") return await chiudi(b, codice, ip, res);
    return no(res, 400, "azione-sconosciuta");
  } catch (e) {
    console.error("[stanza] errore", String(b.azione).slice(0, 20), e && e.message);
    return no(res, 500, "server");
  }
};
