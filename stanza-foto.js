// ═══════════════════════════════════════════════════════════════════════════
// PALIO CON GLI AMICI — LE POSIZIONI SUL FILO
// ───────────────────────────────────────────────────────────────────────────
// Il padrone simula tutto e 20 volte al secondo scatta una "foto" dei cavalli
// (scriviFoto); l'ospite la legge (leggiFoto) e la infila nel nastro
// (creaNastro), che la rimostra fluida a ogni fotogramma con un piccolo ritardo.
// Modulo puro: niente DOM, niente THREE, gira anche in node.
// ═══════════════════════════════════════════════════════════════════════════

export const BIT = {
  chiamato: 1, entra: 2, scosso: 4, caduto: 8,
  fermo: 16,          // launching: ritardo di reazione al via
  scivola: 32, frena: 64,
  spinge: 128,        // boosting
  stanco: 256, canape: 512, gira: 1024, distratto: 2048,
  // bit 12-13 = fianca (0 niente, 1 perfetta, 2 anticipo, 3 altro); 14-15 liberi
};

// ── Formato (little-endian) ────────────────────────────────────────────────
// testa 26 byte: versione u8 · segni u8 · numero cavalli u8 · taglio u8 · seq u16
//   · rin i8 · riserva u8 · t f64 · corsaT f32 · mossaT f32 · controllo u16
// cavallo 12 byte: p f32 · l i16 · y i16 · v u8 · f u16 · nerv u8
//   (+5 solo alla mossa: rr ry rp rj i8 · muso i8)
// mio 31 byte: stamina staminaMax f32 · marcia effettiva nerv nerbate u8 · ack u16
//   · p l h vel f32 · pilota u8
const VERSIONE = 1;
const TESTA = 26, CAVALLO = 12, REAZIONI = 5, MIO = 31, CONTROLLO = 24;
const MAX_CAVALLI = 10;
const FASE_MOSSA = 1;
const SEGNO_FALSO = 4, SEGNO_TENSIONE = 8, SEGNO_MIO = 16;   // i primi 2 bit sono la fase
const GIRO = Math.PI * 2;
const PASSO_Y = Math.PI / 32767;
const GRANDE = 1e9;                 // limite dei campi f32: mai infinito sul filo

// Numero sempre buono: NaN, undefined e roba strana diventano 0, il resto sta nei limiti.
function num(x, min, max) {
  if (typeof x !== "number" || x !== x) return 0;
  return x < min ? min : x > max ? max : x;
}
// Contatori (seq, taglio, ack…): oltre il limite ricominciano da capo, non si piantano.
function conta(x, maschera) {
  return typeof x === "number" && Number.isFinite(x) ? Math.round(x) & maschera : 0;
}
// Angolo riportato fra −π e π.
function angolo(a) {
  if (typeof a !== "number" || !Number.isFinite(a)) return 0;
  return a >= -Math.PI && a <= Math.PI ? a : a - GIRO * Math.round(a / GIRO);
}
const indice = (x) => (typeof x === "number" && x >= 0 && x < 127 ? Math.round(x) : -1);

// Somma di controllo (Fletcher 16) su tutto tranne i suoi due byte.
function controllo(vista, lunga) {
  let a = 1, b = 0;
  for (let i = 0; i < lunga; i++) {
    if (i === CONTROLLO || i === CONTROLLO + 1) continue;
    a = (a + vista.getUint8(i)) % 255;
    b = (b + a) % 255;
  }
  return (b << 8) | a;
}

const VUOTO = {};

export function scriviFoto(testa, cavalli, mio) {
  const T = testa || VUOTO;
  const n = Array.isArray(cavalli) ? Math.min(cavalli.length, MAX_CAVALLI) : 0;
  const fase = Math.round(num(T.fase, 0, 3));
  const mossa = fase === FASE_MOSSA;
  const lunga = TESTA + n * (CAVALLO + (mossa ? REAZIONI : 0)) + (mio ? MIO : 0);
  const buf = new ArrayBuffer(lunga);
  const d = new DataView(buf);
  d.setUint8(0, VERSIONE);
  d.setUint8(1, fase | (T.falso ? SEGNO_FALSO : 0) | (T.tensione ? SEGNO_TENSIONE : 0) | (mio ? SEGNO_MIO : 0));
  d.setUint8(2, n);
  d.setUint8(3, conta(T.taglio, 255));
  d.setUint16(4, conta(T.seq, 65535), true);
  d.setInt8(6, indice(T.rin));
  d.setFloat64(8, num(T.t, -1e12, 1e12), true);
  d.setFloat32(16, num(T.corsaT, -GRANDE, GRANDE), true);
  d.setFloat32(20, num(T.mossaT, -GRANDE, GRANDE), true);
  let o = TESTA;
  for (let i = 0; i < n; i++) {
    const c = cavalli[i] || VUOTO;
    d.setFloat32(o, num(c.p, -GRANDE, GRANDE), true);
    d.setInt16(o + 4, Math.round(num(c.l, -32, 32) * 1000), true);
    d.setInt16(o + 6, Math.round(angolo(c.y) / PASSO_Y), true);
    d.setUint8(o + 8, Math.round(num(c.v, 0, 12) * 20));
    d.setUint16(o + 9, conta(c.f, 65535), true);
    d.setUint8(o + 11, Math.round(num(c.nerv, 0, 1) * 255));
    o += CAVALLO;
    if (!mossa) continue;
    d.setInt8(o, Math.round(num(c.rr, -0.63, 0.63) * 200));
    d.setInt8(o + 1, Math.round(num(c.ry, -0.63, 0.63) * 200));
    d.setInt8(o + 2, Math.round(num(c.rp, -0.63, 0.63) * 200));
    d.setInt8(o + 3, Math.round(num(c.rj, -0.63, 0.63) * 200));
    d.setInt8(o + 4, indice(c.muso));
    o += REAZIONI;
  }
  if (mio) {
    d.setFloat32(o, num(mio.stamina, -GRANDE, GRANDE), true);
    d.setFloat32(o + 4, num(mio.staminaMax, -GRANDE, GRANDE), true);
    d.setUint8(o + 8, Math.round(num(mio.marcia, 0, 255)));
    d.setUint8(o + 9, Math.round(num(mio.effettiva, 0, 255)));
    d.setUint8(o + 10, Math.round(num(mio.nerv, 0, 1) * 255));
    d.setUint8(o + 11, conta(mio.nerbate, 255));
    d.setUint16(o + 12, conta(mio.ack, 65535), true);
    d.setFloat32(o + 14, num(mio.p, -GRANDE, GRANDE), true);
    d.setFloat32(o + 18, num(mio.l, -GRANDE, GRANDE), true);
    d.setFloat32(o + 22, num(mio.h, -GRANDE, GRANDE), true);
    d.setFloat32(o + 26, num(mio.vel, -GRANDE, GRANDE), true);
    d.setUint8(o + 30, mio.pilota ? 1 : 0);
  }
  d.setUint16(CONTROLLO, controllo(d, lunga), true);
  return buf;
}

export function leggiFoto(buf) {
  let d;
  if (buf instanceof ArrayBuffer) d = new DataView(buf);
  else if (ArrayBuffer.isView(buf)) d = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  else return null;
  const lunga = d.byteLength;
  if (lunga < TESTA || d.getUint8(0) !== VERSIONE) return null;
  const segni = d.getUint8(1);
  const fase = segni & 3;
  const mossa = fase === FASE_MOSSA;
  const conMio = (segni & SEGNO_MIO) !== 0;
  const n = d.getUint8(2);
  if (n > MAX_CAVALLI) return null;
  if (lunga !== TESTA + n * (CAVALLO + (mossa ? REAZIONI : 0)) + (conMio ? MIO : 0)) return null;
  if (d.getUint16(CONTROLLO, true) !== controllo(d, lunga)) return null;
  const t = d.getFloat64(8, true);
  if (!Number.isFinite(t)) return null;
  const testa = {
    seq: d.getUint16(4, true), t, fase,
    falso: (segni & SEGNO_FALSO) !== 0,
    taglio: d.getUint8(3),
    tensione: (segni & SEGNO_TENSIONE) !== 0,
    corsaT: d.getFloat32(16, true),
    mossaT: d.getFloat32(20, true),
    rin: d.getInt8(6),
  };
  const cavalli = new Array(n);
  let o = TESTA;
  for (let i = 0; i < n; i++) {
    const c = {
      p: d.getFloat32(o, true),
      l: d.getInt16(o + 4, true) / 1000,
      y: d.getInt16(o + 6, true) * PASSO_Y,
      v: d.getUint8(o + 8) / 20,
      f: d.getUint16(o + 9, true),
      rr: 0, ry: 0, rp: 0, rj: 0, muso: -1,
      nerv: d.getUint8(o + 11) / 255,
    };
    if (!Number.isFinite(c.p)) return null;
    o += CAVALLO;
    if (mossa) {
      c.rr = d.getInt8(o) / 200;
      c.ry = d.getInt8(o + 1) / 200;
      c.rp = d.getInt8(o + 2) / 200;
      c.rj = d.getInt8(o + 3) / 200;
      c.muso = d.getInt8(o + 4);
      o += REAZIONI;
    }
    cavalli[i] = c;
  }
  let mio = null;
  if (conMio) {
    mio = {
      stamina: d.getFloat32(o, true),
      staminaMax: d.getFloat32(o + 4, true),
      marcia: d.getUint8(o + 8),
      effettiva: d.getUint8(o + 9),
      nerv: d.getUint8(o + 10) / 255,
      nerbate: d.getUint8(o + 11),
      ack: d.getUint16(o + 12, true),
      p: d.getFloat32(o + 14, true),
      l: d.getFloat32(o + 18, true),
      h: d.getFloat32(o + 22, true),
      vel: d.getFloat32(o + 26, true),
      pilota: d.getUint8(o + 30) === 1,
    };
  }
  return { testa, cavalli, mio };
}

// ═══════════════════════════════════════════════════════════════════════════
// IL NASTRO — rimette in fila le foto e le mostra fluide
// ═══════════════════════════════════════════════════════════════════════════
const ALLUNGO = 0.2;        // senza foto nuove si va avanti in linea retta al massimo per tanto (s)
const SCARTO_SALTO = 0.6;   // oltre questo ritardo dall'orologio giusto si salta
const CORREZIONE = 0.12;    // quanto può accelerare o rallentare per rimettersi in pari
const BUCO = 0.35;          // silenzio dopo il quale il passo del padrone si rimisura da capo
const MAX_FOTO = 48;        // foto tenute al massimo (2,4 s)
const MAX_ARRIVI = 24;      // arrivi usati per stimare l'ora del padrone
const MEMORIA = 0.5;        // peso degli arrivi vecchi (s)
const FIDUCIA = 0.8;        // quanti secondi di arrivi servono per credere al passo misurato
const RICUCI = 0.15;        // in quanto si riassorbe lo scarto quando una foto corregge la rotta (s)
const INDIETRO = 0.3;       // riassorbendo, un cavallo non arretra mai più in fretta di così (unità/s)
const LISCIA_VL = 0.07;     // smorzamento della velocità laterale (s)

// Pendenza nel punto fra due tratti (cubica monotona, "pchip"): se il cavallo si
// ferma o torna indietro vale 0, quindi la curva non sorpassa mai le foto.
function pendenza(d0, h0, d1, h1) {
  if (d0 * d1 <= 0) return 0;
  const a = 2 * h1 + h0, b = h1 + 2 * h0;
  return (a + b) / (a / d0 + b / d1);
}

export function creaNastro({ ritardo = 0.11 } = {}) {
  const foto = [];              // in ordine: { n: seq srotolata, t, taglio, testa, cavalli, mio }
  let ultimaN = 0;              // seq srotolata della foto più nuova
  let primaN = 0;               // sotto questa le foto sono di prima di un azzeramento
  let mio = null;
  let ora = 0;                  // tempo vero dell'ospite, somma dei dt
  let orologio = 0;             // tempo di gioco che si sta mostrando
  let partito = false;
  let nuove = false;            // è arrivata roba dall'ultimo fotogramma
  let daSegnare = false;        // la foto più nuova è cambiata: al prossimo fotogramma se ne segna l'arrivo
  let mostrati = 0;             // cavalli nella vista
  let taglioMostrato = -1;
  let ritmo = 1;                // secondi di gioco del padrone per secondo vero
  let ritmoPrima = 1;           // com'era quando si è ricominciato a misurare
  let centroT = 0, centroA = 0; // retta stimata: t = centroT + ritmo × (ora − centroA)
  const arrT = new Float64Array(MAX_ARRIVI), arrA = new Float64Array(MAX_ARRIVI);
  let arrivi = 0, arrivoPos = 0;

  // posizioni "grezze" all'orologio attuale e scarti da riassorbire
  const gp = new Float64Array(MAX_CAVALLI), gl = new Float64Array(MAX_CAVALLI), gy = new Float64Array(MAX_CAVALLI);
  const gvl = new Float64Array(MAX_CAVALLI);
  const vp = new Float64Array(MAX_CAVALLI), vl = new Float64Array(MAX_CAVALLI), vy = new Float64Array(MAX_CAVALLI);
  const sp = new Float64Array(MAX_CAVALLI), sl = new Float64Array(MAX_CAVALLI), sy = new Float64Array(MAX_CAVALLI);
  let base = 0;                 // indice della foto già raggiunta dall'orologio
  let quota = 0;                // 0..1 fra la foto raggiunta e la prossima
  let tenuta = false;           // tratto con un taglio in mezzo: si sta fermi

  const conti = { arrivate: 0, doppie: 0, vecchie: 0, salti: 0, tagli: 0, fotogrammi: 0, allungati: 0, perse: 0 };

  const pool = [];
  for (let i = 0; i < MAX_CAVALLI; i++) {
    pool.push({ p: 0, l: 0, y: 0, v: 0, f: 0, rr: 0, ry: 0, rp: 0, rj: 0, muso: -1, nerv: 0, vl: 0 });
  }
  const vista = { t: 0, testa: null, cavalli: [], mio: null };

  function svuota() {
    foto.length = 0;
    mio = null;
    partito = false; nuove = false; daSegnare = false;
    mostrati = 0; taglioMostrato = -1;
    ritmo = ritmoPrima = 1; arrivi = 0; arrivoPos = 0;
    base = 0; quota = 0; tenuta = false;
    sp.fill(0); sl.fill(0); sy.fill(0);
    vista.testa = null; vista.mio = null; vista.cavalli.length = 0;
  }

  // ── l'ora del padrone, dagli arrivi ──────────────────────────────────────
  function segnaArrivo(t, quando) {
    // silenzio lungo: si riparte a misurare
    if (arrivi && quando - arrA[(arrivoPos + MAX_ARRIVI - 1) % MAX_ARRIVI] > BUCO) arrivi = 0;
    if (!arrivi) ritmoPrima = ritmo;
    arrT[arrivoPos] = t; arrA[arrivoPos] = quando;
    arrivoPos = (arrivoPos + 1) % MAX_ARRIVI;
    if (arrivi < MAX_ARRIVI) arrivi++;
    stimaOra();
  }
  function stimaOra() {
    const ult = (arrivoPos + MAX_ARRIVI - 1) % MAX_ARRIVI;
    let w = 0, st = 0, sa = 0;
    const t0 = arrT[ult], a0 = arrA[ult];
    for (let k = 0; k < arrivi; k++) {
      const j = (ult + MAX_ARRIVI - k) % MAX_ARRIVI;
      const q = Math.exp((arrA[j] - a0) / MEMORIA);
      w += q; st += q * (arrT[j] - t0); sa += q * (arrA[j] - a0);
    }
    const mt = st / w, ma = sa / w;
    const prima = arrA[(ult + MAX_ARRIVI - arrivi + 1) % MAX_ARRIVI];
    if (arrivi >= 6) {
      let saa = 0, sat = 0;
      for (let k = 0; k < arrivi; k++) {
        const j = (ult + MAX_ARRIVI - k) % MAX_ARRIVI;
        const q = Math.exp((arrA[j] - a0) / MEMORIA);
        const da = arrA[j] - a0 - ma;
        saa += q * da * da; sat += q * da * (arrT[j] - t0 - mt);
      }
      // Di solito il padrone va a tempo vero: gli scarti piccoli sono solo rumore della rete.
      const e = num(sat / (saa + 1e-9), 0, 3) - 1;
      // E finché gli arrivi sono pochi (o ammucchiati dopo un intoppo) ci si fida poco.
      const fiducia = Math.min(1, (a0 - prima) / FIDUCIA) ** 2;
      ritmo = ritmoPrima + (1 + e * (e * e) / (e * e + 0.0025) - ritmoPrima) * fiducia;
    }
    centroT = t0 + mt; centroA = a0 + ma;
  }

  // ── arrivo di una foto ───────────────────────────────────────────────────
  function aggiungi(f) {
    if (!f || !f.testa || !f.cavalli) return;
    const T = f.testa;
    conti.arrivate++;
    let n = T.seq;
    if (foto.length) {
      // seq u16 srotolata: la differenza più corta rispetto all'ultima (giro a 65535)
      const passo = ((T.seq - ultimaN + 32768) & 65535) - 32768;
      n = ultimaN + passo;
      if (passo < -200) {                                       // il padrone ha ricominciato a contare
        svuota(); n = T.seq;
      } else if (passo > 0 && T.t < foto[foto.length - 1].t - 1e-6) {
        svuota();                                               // il suo orologio è tornato indietro: si riparte da qui
      }
    }
    if (!foto.length) {
      foto.push({ n, t: T.t, taglio: T.taglio, testa: T, cavalli: f.cavalli });
      ultimaN = primaN = n; mio = f.mio || null;
      nuove = daSegnare = true;
      return;
    }
    if (n < primaN) { conti.vecchie++; return; }
    if (n > ultimaN) conti.perse += n - ultimaN - 1;
    let i = foto.length;
    while (i > 0 && foto[i - 1].n > n) i--;
    if (i > 0 && foto[i - 1].n === n) { conti.doppie++; return; }
    if (n < ultimaN && conti.perse > 0) conti.perse--;           // non era persa, solo in ritardo
    if (i === 0 && partito) { conti.vecchie++; return; }         // già passata
    if ((i > 0 && foto[i - 1].t > T.t) || (i < foto.length && foto[i].t < T.t)) { conti.vecchie++; return; }
    const nuova = { n, t: T.t, taglio: T.taglio, testa: T, cavalli: f.cavalli };
    const sotto = i > 0 ? foto[i - 1] : null;
    if (i === foto.length) {
      ultimaN = n; mio = f.mio || null;
      // orologio del padrone fermo (pausa): la foto nuova prende il posto della vecchia
      if (sotto.t === T.t && sotto.taglio === T.taglio) foto[i - 1] = nuova;
      else foto.push(nuova);
      if (foto.length > MAX_FOTO) foto.shift();
      daSegnare = true;
    } else if (!(sotto && sotto.t === T.t) && foto[i].t !== T.t) foto.splice(i, 0, nuova);
    nuove = true;
  }

  // ── posizioni all'istante t ──────────────────────────────────────────────
  function cerca(t) {
    let i = foto.length - 1;
    while (i > 0 && foto[i].t > t) i--;
    base = i;
  }
  function misura(t) {
    cerca(t);
    const A = foto[base], ca = A.cavalli;
    const n = Math.min(ca.length, MAX_CAVALLI);
    let B = foto[base + 1] || null;
    quota = 0;
    tenuta = false;
    if (B && B.taglio !== A.taglio) { B = null; tenuta = true; }   // teletrasporto: si tiene A fino a B
    if (t < A.t) { B = null; tenuta = true; }                      // prima della prima foto
    let P = base > 0 ? foto[base - 1] : null;
    if (P && (P.taglio !== A.taglio || P.t >= A.t)) P = null;
    const h0 = P ? A.t - P.t : 1;
    if (B) {
      const h = B.t - A.t, u = (t - A.t) / h;
      quota = u;
      let C = foto[base + 2] || null;
      if (C && (C.taglio !== B.taglio || C.t <= B.t)) C = null;
      const h1 = C ? C.t - B.t : 1;
      const u2 = u * u, u3 = u2 * u;
      const k0 = u3 - 2 * u2 + u, k1 = u3 - u2, k = 3 * u2 - 2 * u3;
      const g0 = 3 * u2 - 4 * u + 1, g1 = 3 * u2 - 2 * u, g = 6 * (u - u2);
      const cb = B.cavalli, cp = P && P.cavalli, cc = C && C.cavalli;
      for (let i = 0; i < n; i++) {
        const a = ca[i], b = cb[i];
        if (!b) { gp[i] = a.p; gl[i] = a.l; gy[i] = a.y; gvl[i] = 0; continue; }
        const o = cp && cp[i], c = cc && cc[i];
        let d = (b.p - a.p) / h;
        let m0 = o ? pendenza((a.p - o.p) / h0, h0, d, h) : d;
        let m1 = c ? pendenza(d, h, (c.p - b.p) / h1, h1) : d;
        gp[i] = a.p + h * (d * k + m0 * k0 + m1 * k1);
        d = (b.l - a.l) / h;
        m0 = o ? pendenza((a.l - o.l) / h0, h0, d, h) : d;
        m1 = c ? pendenza(d, h, (c.l - b.l) / h1, h1) : d;
        gl[i] = a.l + h * (d * k + m0 * k0 + m1 * k1);
        gvl[i] = d * g + m0 * g0 + m1 * g1;
        d = angolo(b.y - a.y) / h;
        m0 = o ? pendenza(angolo(a.y - o.y) / h0, h0, d, h) : d;
        m1 = c ? pendenza(d, h, angolo(c.y - b.y) / h1, h1) : d;
        gy[i] = a.y + h * (d * k + m0 * k0 + m1 * k1);
      }
    } else {
      const s = tenuta || !P ? 0 : Math.min(t - A.t, ALLUNGO) / h0;   // allungo in linea retta
      for (let i = 0; i < n; i++) {
        const a = ca[i], o = s > 0 ? P.cavalli[i] : null;
        if (!o) { gp[i] = a.p; gl[i] = a.l; gy[i] = a.y; gvl[i] = 0; continue; }
        gp[i] = a.p + (a.p - o.p) * s;
        gl[i] = a.l + (a.l - o.l) * s;
        gy[i] = a.y + angolo(a.y - o.y) * s;
        gvl[i] = (a.l - o.l) / h0;
      }
    }
    return n;
  }

  // ── un fotogramma ────────────────────────────────────────────────────────
  function avanza(dt) {
    dt = num(dt, 0, 3600);
    ora += dt;
    if (!foto.length) return null;
    const ultima = foto[foto.length - 1];
    if (dt > BUCO) { arrivi = 0; segnaArrivo(ultima.t, ora); }    // pagina rimasta addormentata
    else if (daSegnare) segnaArrivo(ultima.t, ora - dt / 2);      // arrivata fra un fotogramma e l'altro
    daSegnare = false;

    let azzera = false;
    if (!partito) {
      partito = true; azzera = true;
      orologio = ultima.t - ritardo;
    } else {
      // Foto nuove possono cambiare la rotta nel punto in cui siamo: lo scarto non si
      // vede di colpo, si riassorbe piano.
      if (nuove && mostrati) {
        const n = misura(orologio);
        if (foto[base].taglio === taglioMostrato) {
          for (let i = 0; i < n && i < mostrati; i++) {
            sp[i] += vp[i] - gp[i];
            sl[i] += vl[i] - gl[i];
            sy[i] = angolo(sy[i] + vy[i] - gy[i]);
          }
        }
      }
      // Il ritardo è in secondi veri: col padrone al rallentatore sono meno secondi di gioco.
      const tetto = ultima.t + ALLUNGO;
      const giusto = Math.min(centroT + ritmo * (ora - centroA) - ritardo * ritmo, tetto);
      const scarto = giusto - orologio;
      if (scarto > SCARTO_SALTO) {
        orologio = giusto; azzera = true; conti.salti++;
      } else {
        let passo = ritmo + num(scarto * 1.5, -CORREZIONE, CORREZIONE);
        // Padrone in pausa: si arriva comunque fino alla sua ultima foto.
        if (ritmo < 0.05 && scarto > 0) passo = Math.max(passo, 0.05);
        // Oltre l'ultima foto si frena sempre di più, fino a fermarsi a fine allungo.
        const oltre = (orologio - ultima.t) / ALLUNGO;
        if (oltre > 0) passo *= Math.max(0, 1 - oltre * oltre);
        orologio = Math.min(orologio + Math.max(0, passo) * dt, Math.max(orologio, tetto));
      }
    }
    nuove = false;

    const n = misura(orologio);
    const A = foto[base], B = quota > 0 ? foto[base + 1] : null;
    if (A.taglio !== taglioMostrato) {
      if (taglioMostrato >= 0) conti.tagli++;
      taglioMostrato = A.taglio; azzera = true;
    }
    if (azzera) { sp.fill(0); sl.fill(0); sy.fill(0); }
    const cala = tenuta ? 1 : Math.exp(-dt / RICUCI);
    const segue = azzera ? 1 : 1 - Math.exp(-dt / LISCIA_VL);
    const cav = vista.cavalli;
    if (cav.length !== n) { cav.length = 0; for (let i = 0; i < n; i++) cav.push(pool[i]); }
    for (let i = 0; i < n; i++) {
      if (i >= mostrati) { sp[i] = sl[i] = sy[i] = 0; pool[i].vl = gvl[i]; }
      vp[i] = gp[i]; vl[i] = gl[i]; vy[i] = gy[i];
      const a = A.cavalli[i], b = (B && B.cavalli[i]) || a, c = cav[i];
      let calo = sp[i] * (cala - 1);
      // Mostrato troppo avanti (si è fermato di colpo): non cammina all'indietro, aspetta.
      if (sp[i] > 0) calo = Math.max(calo, -INDIETRO * dt - Math.max(0, gp[i] - (c.p - sp[i])));
      sp[i] += calo; sl[i] *= cala; sy[i] *= cala;
      c.p = gp[i] + sp[i];
      c.l = gl[i] + sl[i];
      c.y = angolo(gy[i] + sy[i]);
      c.vl += (gvl[i] - c.vl) * segue;
      c.v = a.v + (b.v - a.v) * quota;
      c.rr = a.rr + (b.rr - a.rr) * quota;
      c.ry = a.ry + (b.ry - a.ry) * quota;
      c.rp = a.rp + (b.rp - a.rp) * quota;
      c.rj = a.rj + (b.rj - a.rj) * quota;
      c.nerv = a.nerv + (b.nerv - a.nerv) * quota;
      c.f = a.f;
      c.muso = a.muso;
    }
    mostrati = n;
    vista.t = orologio;
    vista.testa = A.testa;
    vista.mio = mio;
    conti.fotogrammi++;
    if (orologio > ultima.t) conti.allungati++;
    // Le foto passate non servono più: se ne tiene una prima di quella raggiunta.
    if (base > 1) { foto.splice(0, base - 1); base = 1; }
    return vista;
  }

  function stat() {
    return {
      arrivate: conti.arrivate, doppie: conti.doppie, vecchie: conti.vecchie,
      perse: conti.perse,
      salti: conti.salti, tagli: conti.tagli,
      inCoda: foto.length,
      ritmo,
      ritardo: foto.length && partito ? centroT + ritmo * (ora - centroA) - orologio : 0,   // rispetto all'ultima foto
      allungo: conti.fotogrammi ? conti.allungati / conti.fotogrammi : 0,                    // quota di fotogrammi senza foto davanti
    };
  }

  return { aggiungi, avanza, svuota, stat };
}
