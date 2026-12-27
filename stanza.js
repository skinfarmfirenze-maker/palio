// ══════════════════════════════════════════════════════════════════════════════
// «PALIO CON GLI AMICI» — IL COLLEGAMENTO
// ──────────────────────────────────────────────────────────────────────────────
// Un padrone (chi apre la stanza, sul suo computer gira tutto il palio) e fino a
// 7 ospiti, collegati DIRETTAMENTE fra loro con WebRTC. Il server (api/stanza.js)
// serve solo a presentarli: poi non ci passa piu' niente.
//
// Due canali per ogni ospite:
//   · "ordini"  affidabile e in ordine: messaggi JSON
//   · "foto"    veloce, chi si perde si perde: binario (posizioni, comandi)
// Sul filo: in "ordini" ogni messaggio e' un testo che comincia con
//   "=" messaggio del gioco · "+" pezzo di un messaggio lungo · "!" cosa interna.
// In "foto" il binario e' del gioco, il testo e' sempre interno (battito).
// Le cose interne (saluto, battito, ping) non arrivano mai al gioco.
//
// Niente da qui lancia mai eccezioni verso il gioco, e niente finisce nei log.
//
// MOTIVI di onChiusa (ospite): "inesistente", "nessuna-risposta", "collegamento",
//   "padrone-uscito", "io", e in piu' "piena" (gia' 7 ospiti), "espulso" (mandato
//   via dal padrone), "doppio" (stessa stanza riaperta altrove con lo stesso id),
//   "troppi-tentativi" (troppe prove di fila).
// CODICI di onErrore (padrone): "occupata" (un altro ha appena aperto quella stanza),
//   "webrtc" (browser che non puo'), "rete", "troppi-tentativi", "no-store", "server"
//   = la stanza non si e' aperta; "stanza-scaduta" = mezz'ora senza nessuno, o la
//   stanza l'ha presa un altro mentre noi eravamo senza rete.
//
// Le stanze sono otto, da 1 a 8, uguali per tutti (Simone 27/12): `codice` e' il numero.
// ══════════════════════════════════════════════════════════════════════════════

const API = "/api/stanza";
const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
const MAX_OSPITI = 7;
const MAX_PROVE = 8;             // connessioni in prova insieme sul padrone: le altre offerte aspettano
const ATTESA_ICE = 2500;          // raccolta degli indirizzi: al massimo questo
const BATTITO = 1000;             // l'ospite si fa sentire ogni secondo
const SILENZIO_OSPITE = 4000;     // il padrone lo da' per uscito
const SILENZIO_GUARDA = 20000;    // chi guarda e basta: nessuno aspetta lui, e mentre carica la Piazza tace per secondi
const SILENZIO_PADRONE = 5000;    // l'ospite da' la linea per persa
// Quando la linea non sta dietro le foto si buttano, non si accodano: in fila al
// massimo una decina (mezzo secondo), mai piu' di 64 KB. Con 64 KB fissi e foto da
// 200 byte ci starebbero in fila piu' di dieci secondi di corsa gia' vecchia.
const FILA_FOTO = 64 * 1024, FILA_FOTO_MIN = 2048;
const FILA_ORDINI = 4 * 1024 * 1024;
const PEZZO = 16000;              // caratteri per pezzo: sotto i 64 KB anche con gli accenti
const LUNGO_MAX = 2 * 1024 * 1024;
const LENTO = 5000;               // passo delle richieste quando non succede niente
const DA_SOLO = 30 * 60 * 1000;    // le stanze sono otto per tutti: una aperta senza nessuno si libera
const RINNOVO = 40000;            // sul server la stanza dura 2 minuti: si rinnova ben prima

const ora = () => performance.now();
const dormi = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Batte anche a pagina nascosta. Li' il browser rallenta i conti alla rovescia normali (Safari
// fino a 30 s fra un colpo e l'altro) e chi ha aperto la stanza non rispondeva a chi voleva
// entrare: «Aspetto chi ha aperto la stanza…» restava fermo mezzo minuto (Simone 27/12).
function battito(f, ms) {
  let w = null;
  const t = setInterval(f, ms);
  try {
    const u = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: "text/javascript" }));
    w = new Worker(u); URL.revokeObjectURL(u);
    w.onmessage = () => { if (nascosta()) f(); };
  } catch (e) { /* resta quello normale */ }
  return () => { clearInterval(t); if (w) w.terminate(); };
}
const nascosta = () => typeof document !== "undefined" && document.hidden === true;
const ascolta = (chi, cosa, f) => { chi.addEventListener(cosa, f); return () => chi.removeEventListener(cosa, f); };
function chiama(f, ...a) {
  if (typeof f !== "function") return;
  try { f(...a); } catch (e) { console.error("[stanza] errore nel gioco:", e); }
}
function casuale(n) {
  const L = "abcdefghijkmnpqrstuvwxyz23456789", b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => L[x % L.length]).join("");
}
const pulisciCodice = (c) => (/^[1-8]$/.test(String(c)) ? String(c) : "");
function nuovoGettone() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
// Chi c'e' nelle otto stanze: [{ n, stato, nome, giocatori }], o null se il server non risponde.
export async function elencoStanze() {
  const stop = typeof AbortController === "undefined" ? null : new AbortController();
  const t = setTimeout(() => stop && stop.abort(), 6000);
  try {
    const j = await (await fetch(API, { cache: "no-store", signal: stop ? stop.signal : undefined })).json();
    return j && j.ok && Array.isArray(j.stanze) ? j.stanze : null;
  } catch (e) { return null; } finally { clearTimeout(t); }
}

// Una domanda al server. Torna sempre un oggetto: se la rete manca, errore "rete".
async function chiedi(corpo) {
  const stop = typeof AbortController === "undefined" ? null : new AbortController();
  const t = setTimeout(() => stop && stop.abort(), 8000);
  try {
    const r = await fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
      body: JSON.stringify(corpo), signal: stop ? stop.signal : undefined,
    });
    const j = await r.json();
    return j && typeof j === "object" ? j : { ok: false, errore: "rete" };
  } catch (e) { return { ok: false, errore: "rete" }; } finally { clearTimeout(t); }
}

// ── UN FILO fra due dispositivi (uguale dalle due parti) ─────────────────────
// eventi: suMsg(obj) gioco · suVeloce(ArrayBuffer) · suInterno(obj) · suAperto() · suCaduto()
function creaFilo(ev) {
  const pc = new RTCPeerConnection({ iceServers: STUN });
  // Canali concordati in anticipo: nessuna delle due parti deve aspettare che
  // l'altra glieli annunci, e non si perdono i primi messaggi.
  const ordini = pc.createDataChannel("ordini", { negotiated: true, id: 0, ordered: true });
  const foto = pc.createDataChannel("foto", { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  ordini.binaryType = "arraybuffer"; foto.binaryType = "arraybuffer";
  let finito = false, lungo = "";

  const interno = (testo) => {
    let m = null;
    try { m = JSON.parse(testo); } catch (e) { return; }
    if (m && typeof m === "object") ev.suInterno(m);
  };
  ordini.onmessage = (e) => {
    if (finito || typeof e.data !== "string") return;
    const tipo = e.data[0], resto = e.data.slice(1);
    if (tipo === "!") { interno(resto); return; }
    if (tipo === "+") { lungo = lungo.length + resto.length > LUNGO_MAX ? "" : lungo + resto; return; }
    if (tipo !== "=") return;
    let m;
    try { m = JSON.parse(lungo + resto); } catch (err) { lungo = ""; return; }
    lungo = "";
    ev.suMsg(m);
  };
  foto.onmessage = (e) => {
    if (finito) return;
    if (typeof e.data === "string") interno(e.data);
    else if (e.data instanceof ArrayBuffer) ev.suVeloce(e.data);
  };
  const caduto = () => { if (!finito) { filo.chiudi(); ev.suCaduto(); } };
  ordini.onopen = () => { if (!finito) ev.suAperto(); };
  ordini.onclose = caduto;
  // "disconnected" puo' riprendersi da solo: a quello pensa il conto del silenzio.
  const stato = () => {
    const s = pc.connectionState || pc.iceConnectionState;
    if (s === "failed" || s === "closed" || pc.iceConnectionState === "failed") caduto();
  };
  pc.onconnectionstatechange = stato; pc.oniceconnectionstatechange = stato;

  const spedisci = (canale, dato) => {
    if (finito || canale.readyState !== "open") return false;
    try { canale.send(dato); return true; } catch (e) { return false; }
  };
  const filo = {
    pc,
    get finito() { return finito; },
    get aperto() { return !finito && ordini.readyState === "open"; },
    manda(obj) {
      if (!filo.aperto || ordini.bufferedAmount > FILA_ORDINI) return false;
      let t;
      try { t = JSON.stringify(obj); } catch (e) { return false; }
      if (t === undefined) return false;
      while (t.length > PEZZO) {
        if (!spedisci(ordini, "+" + t.slice(0, PEZZO))) return false;
        t = t.slice(PEZZO);
      }
      return spedisci(ordini, "=" + t);
    },
    interno: (m) => spedisci(ordini, "!" + JSON.stringify(m)),
    internoVeloce: (m) => spedisci(foto, JSON.stringify(m)),
    veloce(buf) {
      if (finito || foto.readyState !== "open" || !buf || !(buf.byteLength > 0)) return false;
      if (foto.bufferedAmount > Math.min(FILA_FOTO, Math.max(FILA_FOTO_MIN, buf.byteLength * 8))) return false;
      return spedisci(foto, buf);
    },
    // Offerta (o risposta) completa: si aspettano gli indirizzi, poi si manda tutto insieme.
    async descrizione(tipo) {
      await pc.setLocalDescription(tipo === "offer" ? await pc.createOffer() : await pc.createAnswer());
      if (pc.iceGatheringState !== "complete") {
        await new Promise((ok) => {
          const da = ora(), basta = () => { ferma(); ok(); };
          const ferma = battito(() => { if (ora() - da >= ATTESA_ICE) basta(); }, 250);
          pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") basta(); });
        });
      }
      return pc.localDescription.sdp;
    },
    chiudi() {
      if (finito) return;
      finito = true;
      try { pc.close(); } catch (e) { /* gia' chiuso */ }
    },
    // Ultima parola e poi chiude: un attimo di respiro, se no la parola non parte.
    saluta(m) {
      if (finito) return;
      filo.interno(m);
      finito = true;
      setTimeout(() => { try { pc.close(); } catch (e) { /* gia' chiuso */ } }, 300);
    },
  };
  return filo;
}

// ══════════════════════════════════════════════════════════════════════════════
// IL PADRONE
// ──────────────────────────────────────────────────────────────────────────────
// cerca(ms) dice ogni quanto si guarda se c'e' gente nuova (0 = mai). Anche con 0,
// se un ospite e' caduto senza salutare si continua a cercare LUI (ogni 2 s per il
// primo minuto, poi ogni 5 s, al massimo per 10 minuti): se no chi ricarica la
// pagina o perde la linea a corsa iniziata non potrebbe mai rientrare. Chi e'
// nuovo in quel momento resta fuori finche' non si torna a cercare.
// ══════════════════════════════════════════════════════════════════════════════
export function apriStanza({ codice: numero, info, guarda: soloGuarda, onCodice, onEntra, onEsce, onMsg, onVeloce, onErrore } = {}) {
  const ospiti = new Map();      // id → { id, nome, filo, pag, dentro, visto, nascosto, ping, perso }
  const prove = new Set();       // fili non ancora aperti
  const stop = [];               // cosa smontare alla chiusura
  let codice = null, gettone = null, chiusa = false;
  let passo = 2000, novita = ora(), ultimaRichiesta = -1e9, rinnovo = 0, chiedendo = false, assente = 0;
  let annuncio = info || null, daDire = false;   // cosa si legge nell'elenco delle stanze
  let sospese = [];              // offerte di gente nuova arrivate con cerca(0)
  let rinviate = [];             // offerte arrivate con gia' MAX_PROVE connessioni in prova
  // In fila una sola offerta per persona, la piu' recente; chi e' gia' stato dentro passa davanti.
  function rinvia(o) {
    rinviate = rinviate.filter((r) => r.o.id !== o.id);
    const r = { o, t: ora() };
    if (ospiti.has(String(o.id))) rinviate.unshift(r); else rinviate.push(r);
    if (rinviate.length > 20) rinviate = rinviate.slice(0, 20);
  }

  const contaDentro = (tranne) => [...ospiti.values()].filter((g) => g.dentro && g.id !== tranne).length;

  function esce(g, perso) {
    g.perso = perso ? ora() : 0;
    if (!g.dentro) return;
    g.dentro = false;
    if (!chiusa) chiama(onEsce, g.id);
  }
  function entra(g) {
    g.perso = 0; g.visto = ora(); g.nascosto = false;
    if (g.dentro || chiusa) return;
    g.dentro = true;
    chiama(onEntra, g.id, g.nome);
  }
  // Si e' fatto sentire. Se la sua pagina e' nascosta conta solo il battito vero.
  function sentito(g) {
    if (g.nascosto) return;
    if (g.dentro) { g.visto = ora(); return; }
    if (contaDentro() < MAX_OSPITI) { entra(g); return; }
    g.filo.saluta({ t: "fuori", m: "piena" }); g.filo = null;   // il posto intanto l'ha preso un altro
  }

  async function accogli(o) {
    const id = String(o.id), nome = String(o.nome || "Amico");
    // Qualcuno manda offerte a raffica (o ha un ciclo di riprova sbagliato): non si
    // aprono decine di connessioni a gara in corso, si aspetta che se ne liberi una.
    if (prove.size >= MAX_PROVE) { rinvia(o); return; }
    const base = { azione: "rispondi", codice, gettone, id, giro: o.giro };
    if (contaDentro(id) >= MAX_OSPITI) { await chiedi({ ...base, rifiuto: "piena" }); return; }
    let g = null;    // si riempie al saluto
    let filo = null;
    const mio = () => g && g.filo === filo;
    try {
      filo = creaFilo({
        suAperto() {},
        suInterno(m) {
          if (chiusa) return;
          if (m.t === "saluto" && !g) { g = benvenuto(filo, id, nome, String(m.pag || "")); return; }
          if (!mio()) return;
          if (m.t === "b") {
            g.nascosto = false; sentito(g);
            if (typeof m.r === "number" && isFinite(m.r)) g.ping = Math.round(m.r);
            if (m.n !== undefined) filo.internoVeloce({ t: "p", n: m.n });
          } else if (m.t === "nascosto") g.nascosto = true;
          else if (m.t === "ciao") { filo.chiudi(); g.filo = null; esce(g, m.m !== "io"); }
        },
        suMsg(m) { if (!chiusa && mio()) { sentito(g); if (g.dentro && mio()) chiama(onMsg, id, m); } },
        suVeloce(b) { if (!chiusa && mio()) { sentito(g); if (g.dentro && mio()) chiama(onVeloce, id, b); } },
        suCaduto() { prove.delete(filo); if (!chiusa && mio()) { g.filo = null; esce(g, true); } },
      });
      prove.add(filo);
      await filo.pc.setRemoteDescription({ type: "offer", sdp: o.sdp });
      const sdp = await filo.descrizione("answer");
      for (let i = 0; i < 3 && !chiusa; i += 1) {
        const r = await chiedi({ ...base, sdp });
        if (r.ok || r.errore !== "rete") break;
        await dormi(700);
      }
      // Se non si apre (l'ospite se n'e' andato, o le reti non si parlano) si butta.
      setTimeout(() => { if (prove.delete(filo)) filo.chiudi(); }, 25000);
    } catch (e) { if (filo) { prove.delete(filo); filo.chiudi(); } }
  }

  // Il primo saluto sul filo aperto: da qui l'ospite e' dentro.
  function benvenuto(filo, id, nome, pag) {
    prove.delete(filo);
    if (contaDentro(id) >= MAX_OSPITI) { filo.saluta({ t: "fuori", m: "piena" }); return null; }
    let g = ospiti.get(id);
    if (!g) { g = { id, nome, filo: null, pag, dentro: false, visto: 0, nascosto: false, ping: null, perso: 0 }; ospiti.set(id, g); }
    const vecchio = g.filo;
    if (vecchio) {   // e' tornato prima che ci accorgessimo che era caduto
      if (g.pag !== pag) vecchio.saluta({ t: "fuori", m: "doppio" }); else vecchio.chiudi();
      esce(g, false);
      if (chiusa) { filo.chiudi(); return null; }
      ospiti.set(id, g);
    }
    g.filo = filo; g.nome = nome; g.pag = pag; g.ping = null;
    filo.interno({ t: "benvenuto" });
    entra(g);
    return g;
  }

  // ── cercare gente ──
  // (chi ha solo nascosto la pagina ha ancora il filo buono: non serve il server)
  const persi = () => [...ospiti.values()].filter((g) => g.perso && ora() - g.perso < 600000 && !(g.nascosto && g.filo));
  function passoAdesso() {
    let p = passo;
    const quieto = ora() - novita;
    if (p && quieto > 600000) p = Math.max(p, LENTO);
    for (const g of persi()) { const q = ora() - g.perso < 60000 ? 2000 : LENTO; p = p ? Math.min(p, q) : q; }
    // Con cerca(0) la stanza va comunque tenuta viva sul server, se no la apre un altro.
    if (daDire) return 1000;
    return p ? Math.min(p, RINNOVO) : RINNOVO;
  }
  async function guarda() {
    chiedendo = true; ultimaRichiesta = ora();
    const rinnova = !rinnovo || ora() - rinnovo > RINNOVO - 5000;
    const dico = daDire || rinnova ? annuncio : null; daDire = false;
    const r = await chiedi({ azione: "ritira", codice, gettone, rinnova, info: dico || undefined });
    chiedendo = false;
    if (chiusa) return;
    if (r.ok) {
      assente = 0; if (rinnova) rinnovo = ora();
      const offerte = Array.isArray(r.offerte) ? r.offerte.filter((o) => o && o.id && o.sdp) : [];
      if (offerte.length) novita = ora();
      for (const o of offerte) {
        const noto = ospiti.get(String(o.id));
        if (passo || (noto && (noto.dentro || noto.perso))) accogli(o);
        else sospese.push({ o, t: ora() });
      }
      sospese = sospese.slice(-10);
    } else if (r.errore === "stanza-inesistente" || r.errore === "non-autorizzato") {
      // La stanza sul server non c'e' piu' (siamo rimasti senza rete piu' di 2 minuti): se e'
      // ancora libera la riprendiamo. Se intanto l'ha aperta un altro, chi e' gia' collegato
      // con noi resta collegato, ma nuovi non ne entrano.
      assente += 1;
      const q = await chiedi({ azione: "apri", codice, gettone, info: annuncio || undefined });
      if (chiusa) { if (q.ok) lascia(); return; }
      if (q.ok) { assente = 0; rinnovo = ora(); return; }
      if (q.errore === "occupata" && assente > 1) { const soli = !contaDentro(); gettone = null; if (soli) chiama(onErrore, "stanza-scaduta"); }
    }
  }

  // ── il giro di controllo ──
  let ultimoGiro = ora();
  function giro() {
    const t = ora(), buco = t - ultimoGiro; ultimoGiro = t;
    for (const g of ospiti.values()) {
      // Se ci siamo bloccati NOI (caricamento, computer che dormiva) il silenzio non e' colpa loro.
      if (buco > 2000) g.visto += buco;
      if (g.dentro && t - g.visto > (soloGuarda && soloGuarda(g.id) ? SILENZIO_GUARDA : SILENZIO_OSPITE)) esce(g, true);
    }
    // Le offerte rimandate entrano appena si libera un posto, finche' sono fresche
    // (l'ospite aspetta la risposta al massimo 45 s).
    if (rinviate.length && !chiusa) {
      rinviate = rinviate.filter((r) => t - r.t < 30000);
      while (rinviate.length && prove.size < MAX_PROVE) accogli(rinviate.shift().o);
    }
    if (!gettone || chiedendo) return;
    if (t - novita > DA_SOLO && !contaDentro()) { lascia(); chiama(onErrore, "stanza-scaduta"); return; }   // dimenticata aperta
    const p = passoAdesso();
    if (t - ultimaRichiesta >= p - 60) guarda();
  }

  // La stanza torna libera per tutti.
  function lascia() {
    if (!codice || !gettone) return;
    const corpo = JSON.stringify({ azione: "chiudi", codice, gettone });
    gettone = null;
    try {   // sendBeacon parte anche se la pagina si sta chiudendo
      if (!navigator.sendBeacon || !navigator.sendBeacon(API, new Blob([corpo], { type: "application/json" }))) chiedi(JSON.parse(corpo));
    } catch (e) { /* scadra' da sola */ }
  }

  async function apri() {
    if (typeof RTCPeerConnection === "undefined") { await dormi(0); if (!chiusa) chiama(onErrore, "webrtc"); return; }
    let r = null;
    const n = pulisciCodice(numero), mio = nuovoGettone();
    for (let i = 0; i < 3 && !chiusa; i += 1) {
      if (i) await dormi(1000);
      r = await chiedi({ azione: "apri", codice: n, gettone: mio, info: annuncio || undefined });
      if (r.ok || r.errore === "occupata" || r.errore === "troppi-tentativi" || r.errore === "no-store") break;
    }
    if (chiusa) { if (r && r.ok) chiedi({ azione: "chiudi", codice: n, gettone: mio }); return; }
    if (!r || !r.ok) { chiama(onErrore, (r && r.errore) || "server"); return; }
    codice = n; gettone = mio; novita = rinnovo = ora();
    stop.push(battito(giro, 500));
    chiama(onCodice, codice);
  }

  function chiudi() {
    if (chiusa) return;
    chiusa = true;
    for (const f of stop) f();
    for (const g of ospiti.values()) if (g.filo) g.filo.saluta({ t: "ciao" });
    for (const f of prove) f.chiudi();
    prove.clear(); ospiti.clear(); sospese = []; rinviate = [];
    lascia();
  }
  if (typeof window !== "undefined") stop.push(ascolta(window, "pagehide", chiudi));
  apri();

  return {
    get codice() { return codice; },
    manda(id, obj) { const g = ospiti.get(id); return !!(g && g.filo && g.filo.manda(obj)); },
    mandaTutti(obj) { for (const g of ospiti.values()) if (g.filo) g.filo.manda(obj); },
    // true se e' partita, false se scartata (ospite fuori, o fila piena)
    foto(id, buf) { const g = ospiti.get(id); return !!(g && g.dentro && g.filo && g.filo.veloce(buf)); },
    espelli(id) {
      const g = ospiti.get(id);
      if (!g) return;
      if (g.filo) { g.filo.saluta({ t: "fuori", m: "espulso" }); g.filo = null; }
      ospiti.delete(id);
      esce(g, false);
    },
    cerca(ms) {
      passo = ms > 0 ? Math.max(1000, Number(ms)) : 0;
      novita = ora();
      if (passo) { for (const s of sospese) if (ora() - s.t < 35000) accogli(s.o); sospese = []; }
    },
    // Quello che gli altri leggono nell'elenco: { nome, giocatori, stato }. Parte alla prossima domanda.
    annuncia(dati) { if (JSON.stringify(dati) !== JSON.stringify(annuncio)) { annuncio = dati; daDire = true; } },
    collegati: () => [...ospiti.values()].filter((g) => g.dentro).map((g) => ({ id: g.id, nome: g.nome, ping: g.ping })),
    chiudi,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// L'OSPITE
// ──────────────────────────────────────────────────────────────────────────────
// onAperta una volta sola, la prima volta che e' dentro. Se poi la linea cade e
// torna arriva solo onStato("Di nuovo collegato"); dalla parte del padrone
// scattano onEsce e poi onEntra con lo stesso id, quindi e' lui che rimanda tutto.
// Con la pagina nascosta il battito si ferma: dopo 4 s il padrone passa il cavallo
// al computer, e lo ridà appena la pagina torna in vista.
// ══════════════════════════════════════════════════════════════════════════════
const CHIAVE_ID = "palio.stanzaId";
function idStabile() {
  try {
    const v = sessionStorage.getItem(CHIAVE_ID);
    if (v && /^[A-Za-z0-9_-]{4,40}$/.test(v)) return v;
  } catch (e) { /* navigazione privata: si va avanti senza */ }
  const n = casuale(16);
  try { sessionStorage.setItem(CHIAVE_ID, n); } catch (e) { /* pazienza */ }
  return n;
}

export function entraStanza({ codice, nome, id, onAperta, onMsg, onFoto, onChiusa, onStato } = {}) {
  id = id && /^[A-Za-z0-9_-]{4,40}$/.test(String(id)) ? String(id) : idStabile();
  codice = pulisciCodice(codice);
  const pag = casuale(10);       // questa pagina, non questa persona: distingue un ricollegamento da un doppione
  const stop = [];
  let stato = "entrando";        // entrando → aperta ⇄ persa → chiusa
  let filo = null, prova = null; // quello in uso, quello che si sta provando
  let visto = ora(), ultimoBattito = -1e9, ping = null, scadenza = 0, ricollegando = false, giaAperta = false;

  const dico = (t) => { if (stato !== "chiusa") chiama(onStato, t); };

  function fine(motivo) {
    if (stato === "chiusa") return;
    stato = "chiusa";
    for (const f of stop) f();
    if (filo) filo.chiudi();
    if (prova) prova.chiudi();
    filo = prova = null;
    chiama(onChiusa, motivo);
  }

  function batti() {
    ultimoBattito = ora();
    // Doppio: quello veloce non resta mai in coda dietro ad altro, quello
    // affidabile arriva anche se la linea perde colpi.
    filo.internoVeloce({ t: "b", n: Math.round(ultimoBattito * 10) / 10, r: ping === null ? undefined : ping });
    filo.interno({ t: "b" });
  }
  function sentito() {
    visto = ora();
    if (stato !== "persa") return;
    // La linea vecchia si e' ripresa da sola: si butta il tentativo in corso.
    stato = "aperta";
    if (prova) { prova.chiudi(); prova = null; }
    dico("Di nuovo collegato");
  }

  // Un giro completo: offerta → risposta → canale aperto. Torna "ok" o il motivo.
  async function tenta(limite) {
    const giro = casuale(8);
    let mio = null, esito = null;
    const aperto = new Promise((ok) => { esito = ok; });
    const mollato = () => stato === "chiusa" || prova !== mio || mio.finito;
    try {
      mio = creaFilo({
        suAperto() { mio.interno({ t: "saluto", pag }); if (nascosta()) mio.interno({ t: "nascosto" }); },
        suInterno(m) {
          if (stato === "chiusa") return;
          if (m.t === "benvenuto" && prova === mio) {
            if (filo) filo.chiudi();
            filo = mio; prova = null; visto = ora(); ping = null;
            stato = "aperta";
            if (!nascosta()) batti();
            esito("ok");
            if (giaAperta) dico("Di nuovo collegato");
            else { giaAperta = true; dico("Collegato"); chiama(onAperta); }
            return;
          }
          if (m.t === "fuori" && prova === mio) { esito(m.m === "piena" ? "piena" : "collegamento"); return; }
          if (filo !== mio) return;
          if (m.t === "p") {
            const x = ora() - Number(m.n);
            if (x >= 0 && x < 60000) ping = ping === null ? x : ping * 0.7 + x * 0.3;
            sentito();
          } else if (m.t === "ciao") fine("padrone-uscito");
          else if (m.t === "fuori") fine(["piena", "espulso", "doppio"].includes(m.m) ? m.m : "espulso");
        },
        suMsg(m) { if (filo === mio && stato !== "chiusa") { sentito(); chiama(onMsg, m); } },
        suVeloce(b) { if (filo === mio && stato !== "chiusa") { sentito(); chiama(onFoto, b); } },
        suCaduto() {
          esito("collegamento");
          if (filo === mio) { filo = null; if (stato === "aperta") ricollega(); }
        },
      });
      prova = mio;
      const sdp = await mio.descrizione("offer");
      let r = null;
      while (!mollato()) {
        r = await chiedi({ azione: "offri", codice, id, nome: String(nome || ""), sdp, giro });
        if (r.ok || (r.errore !== "rete" && r.errore !== "server") || ora() > limite) break;
        if (stato === "persa") return "collegamento";     // senza rete l'offerta e' gia' vecchia: se ne fa un'altra
        await dormi(1200);
      }
      if (mollato()) return "mollato";
      if (!r.ok) return r.errore === "stanza-inesistente" ? "inesistente" : r.errore === "troppi-tentativi" ? "troppi-tentativi" : "collegamento";
      if (stato === "entrando") dico("Aspetto chi ha aperto la stanza…");
      const da = ora(); let detto = false;
      for (r = null; !mollato() && ora() < limite;) {
        await dormi(1200);
        if (mollato()) break;
        if (stato === "entrando" && !detto && ora() - da > 12000) { detto = true; dico("Chi ha aperto la stanza non risponde ancora: deve tenere la pagina aperta e in primo piano."); }
        r = await chiedi({ azione: "risposta", codice, id, giro });
        if (r.ok && (r.sdp || r.rifiuto)) break;
        r = null;
      }
      if (mollato()) return "mollato";
      if (!r) return "nessuna-risposta";
      if (r.rifiuto) return "piena";
      if (stato === "entrando") dico("Mi collego…");
      await mio.pc.setRemoteDescription({ type: "answer", sdp: r.sdp });
      return await Promise.race([aperto, dormi(12000).then(() => "collegamento")]);
    } catch (e) {
      return mio && mollato() ? "mollato" : "collegamento";
    } finally {
      if (mio && filo !== mio) { mio.chiudi(); if (prova === mio) prova = null; }
    }
  }

  async function entra() {
    await dormi(0);              // prima il gioco riceve l'oggetto, poi cominciano gli avvisi
    if (stato === "chiusa") return;
    if (typeof RTCPeerConnection === "undefined") { fine("collegamento"); return; }
    if (!codice) { fine("inesistente"); return; }
    dico("Cerco la stanza…");
    let e = await tenta(ora() + 45000);
    if (e === "collegamento" && stato === "entrando") e = await tenta(ora() + 20000);   // una seconda possibilita'
    if (stato === "entrando") fine(e === "ok" || e === "mollato" ? "collegamento" : e);
  }

  async function ricollega() {
    if (ricollegando || stato === "chiusa") return;
    ricollegando = true;
    stato = "persa"; scadenza = ora() + 30000;
    dico("Linea persa: mi ricollego…");
    let assente = 0;
    while (stato === "persa" && ora() < scadenza) {
      // A pagina nascosta non si gioca: si aspetta che torni in vista e i 30 s ripartono.
      if (nascosta()) { scadenza = ora() + 30000; await dormi(500); continue; }
      const e = await tenta(Math.min(scadenza, ora() + 15000));
      if (stato !== "persa") break;
      if (e === "inesistente") { assente += 1; if (assente > 1) { fine("padrone-uscito"); break; } }
      if (e === "piena") { fine("piena"); break; }
      await dormi(1000);
    }
    ricollegando = false;
    if (stato === "persa") fine("collegamento");
  }

  // ── il giro di controllo ──
  let ultimoGiro = ora();
  const batte = setInterval(() => {
    const t = ora(), buco = t - ultimoGiro; ultimoGiro = t;
    if (buco > 2000) visto = Math.max(visto, t - 1000);   // eravamo fermi noi: non e' la linea
    if (stato === "aperta" && !filo) { ricollega(); return; }
    if (!filo || nascosta()) return;
    if (t - ultimoBattito >= BATTITO - 60) batti();       // anche a linea persa: se risponde, si e' ripresa
    if (stato === "aperta" && t - visto > SILENZIO_PADRONE) ricollega();
  }, 250);
  stop.push(() => clearInterval(batte));

  if (typeof document !== "undefined") {
    stop.push(ascolta(document, "visibilitychange", () => {
      if (stato !== "aperta" || !filo) return;
      if (nascosta()) filo.interno({ t: "nascosto" });
      else { visto = ora(); batti(); }
    }));
  }
  function esci(perche, motivo) {
    if (stato === "chiusa") return;
    if (filo) filo.saluta({ t: "ciao", m: perche });
    fine(motivo);
  }
  // Pagina chiusa o ricaricata: si avvisa subito, ma da ricaricata si puo' tornare.
  if (typeof window !== "undefined") stop.push(ascolta(window, "pagehide", () => esci("pagina", "io")));

  entra();
  return {
    id,
    manda: (obj) => !!(filo && stato !== "chiusa" && filo.manda(obj)),
    veloce: (buf) => !!(filo && stato === "aperta" && filo.veloce(buf)),
    ping: () => (ping === null ? null : Math.round(ping)),
    chiudi: () => esci("io", "io"),
  };
}
