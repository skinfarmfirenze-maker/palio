// ── PALIO CON GLI AMICI: LE SCHERMATE ────────────────────────────────────────
// Solo DOM: qui non si importa niente dal gioco e non si parla con la rete. Chi
// apre una schermata passa i dati e le funzioni da chiamare; la schermata torna
// indietro un piccolo comando per aggiornarla e chiuderla.
//
//  · le schermate a tutto schermo hanno id "stanzaOverlay" e ce n'e' UNA alla volta;
//  · INVIO e il controller premono l'ULTIMO .cmp-btn acceso (uiPrimaryButton in
//    game-3d.js): percio' solo i tasti che mandano avanti hanno quella classe.
//    "Indietro", "Esci" e simili sono .stz-secondo: con INVIO non si esce per sbaglio;
//  · nomi e testi che arrivano dagli altri giocatori passano SOLO da textContent.

const FASCE = {   // stessi colori della Tratta
  brenna: { nome: "Brenna", fondo: "rgba(176,106,74,.22)", testo: "#d79c81" },
  bono: { nome: "Bono", fondo: "rgba(224,184,74,.18)", testo: "#f0cb35" },
  bombolone: { nome: "Bombolone", fondo: "rgba(91,191,106,.20)", testo: "#7fd98c" },
};
const POSTI = 8;                 // chi apre la stanza + 7 amici
const ATTESA_SCELTA_MS = 2500;   // oltre, la Contrada toccata torna libera

const STILE = `
#stanzaOverlay{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;
  padding:calc(env(safe-area-inset-top,0px) + 20px) calc(var(--margine-sicuro,0px) + 20px) calc(env(safe-area-inset-bottom,0px) + 20px);
  background:radial-gradient(ellipse at 50% 28%, rgba(40,26,14,.9), rgba(16,11,6,.97));
  font-family:inherit;color:#f3e9d6;box-sizing:border-box}
#stanzaOverlay *,#stanzaArrivo *{box-sizing:border-box}
#stanzaOverlay button,#stanzaArrivo button,#stanzaOverlay input{font-family:inherit;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
/* Il pannello e' una colonna: testa e piede fermi, scorre solo il corpo. Cosi' il
   tasto principale si vede sempre, anche sul telefono piu' basso. */
#stanzaOverlay .stz-panel{width:100%;max-width:640px;max-height:100%;display:flex;flex-direction:column;
  background:rgba(28,20,12,.97);border:1px solid rgba(240,203,53,.35);border-radius:18px;padding:26px 30px;
  text-align:center;box-shadow:0 24px 70px rgba(0,0,0,.6)}
#stanzaOverlay .stz-testa,#stanzaOverlay .stz-piede{flex:0 0 auto}
#stanzaOverlay .stz-corpo{flex:0 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
#stanzaOverlay .cmp-kicker{letter-spacing:.24em;font-size:12px !important;color:#f0cb35;text-transform:uppercase;margin:0 0 6px}
#stanzaOverlay .cmp-title{font-size:30px;line-height:1.15;font-weight:800;margin:0 0 14px;color:#f7edd6}
#stanzaOverlay .cmp-btn,#stanzaArrivo .cmp-btn,#stanzaOverlay .stz-secondo,#stanzaArrivo .stz-secondo{
  min-height:48px;margin:0;border-radius:12px;border:none;padding:10px 28px;font-size:18px;font-weight:700;
  color:#fff;cursor:pointer;white-space:nowrap}
#stanzaOverlay .cmp-btn,#stanzaArrivo .cmp-btn{background:#c22530}
#stanzaOverlay .cmp-btn.verde{background:#2e6b46}
#stanzaOverlay .stz-secondo,#stanzaArrivo .stz-secondo{background:rgba(255,255,255,.12);color:#f3e9d6;font-size:16px;padding:10px 20px}
#stanzaOverlay button:hover,#stanzaArrivo button:hover{filter:brightness(1.1)}
#stanzaOverlay button.cmp-btn:disabled,#stanzaOverlay .cmp-btn.spento{background:rgba(255,255,255,.1);color:rgba(243,233,214,.55);cursor:default;filter:none}
#stanzaOverlay button:focus-visible,#stanzaArrivo button:focus-visible{outline:3px solid #f0cb35;outline-offset:2px}
.stz-band{display:block;position:relative;overflow:hidden;flex:0 0 auto;aspect-ratio:1/1;border-radius:8px;background:rgba(0,0,0,.3);border:1px solid rgba(0,0,0,.4)}
.stz-band img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
.stz-band i{position:absolute;top:0;bottom:0;width:34%}

/* ── Scelta della stanza ── */
#stanzaOverlay .stz-nome{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 18px;font-size:16px;color:#e6dbc6}
#stanzaOverlay input{border-radius:12px;border:1px solid rgba(240,203,53,.4);background:rgba(0,0,0,.35);color:#fff;text-align:center;
  height:48px;padding:0 12px;font-size:19px;min-width:0;user-select:text;-webkit-user-select:text}
#stanzaOverlay input:focus{outline:2px solid #f0cb35;outline-offset:1px}
#stanzaOverlay input::placeholder{color:rgba(243,233,214,.32)}
#stanzaOverlay .stz-nome input{width:240px}
#stanzaOverlay .stz-invito{margin:0 0 14px;font-size:16px;line-height:1.4;color:#e6dbc6;text-wrap:balance}
#stanzaOverlay .stz-stanze{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;padding:2px}
#stanzaOverlay .stz-stanza{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;min-height:104px;padding:10px 6px;cursor:pointer;
  border-radius:14px;border:2px solid rgba(255,255,255,.12);background:rgba(255,246,225,.05);color:#f3e9d6}
#stanzaOverlay .stz-stanza b{font-size:38px;line-height:1.05;font-weight:800;color:#f7edd6}
#stanzaOverlay .stz-stanza span,#stanzaOverlay .stz-stanza small{display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
#stanzaOverlay .stz-stanza span{font-size:15px;font-weight:700}
#stanzaOverlay .stz-stanza small{font-size:13px;color:#d8ccae}
#stanzaOverlay .stz-stanza small:empty{display:none}
#stanzaOverlay .stz-stanza.aperta{border-color:#5bbf6a;background:rgba(91,191,106,.16)}
#stanzaOverlay .stz-stanza.aperta span{color:#9be3a5}
#stanzaOverlay .stz-stanza.corsa{border-color:rgba(240,203,53,.6);background:rgba(240,203,53,.1)}
#stanzaOverlay .stz-stanza.corsa span{color:#f0cb35}
#stanzaOverlay .stz-stanza.piena b{color:rgba(243,233,214,.55)}
#stanzaOverlay .stz-stanza.piena span{color:#ffb09a}
#stanzaOverlay .stz-stanza.scelta{border-color:#f0cb35;background:rgba(240,203,53,.16)}
#stanzaOverlay .stz-stanza:disabled{cursor:default;filter:none}
#stanzaOverlay .stz-stanza:disabled:not(.scelta){opacity:.5}
#stanzaOverlay .stz-piede{display:flex;align-items:center;gap:14px;margin-top:18px}
#stanzaOverlay .stz-detto{flex:1 1 0;min-width:0;font-size:15px;line-height:1.35;color:#e6dbc6;text-align:center;overflow-wrap:anywhere}
#stanzaOverlay .stz-detto.errore{color:#ffb09a;font-weight:700}
#stanzaOverlay .stz-conto{text-align:left}
#stanzaOverlay .stz-pari{visibility:hidden}

/* ── Sala d'attesa ── */
#stanzaOverlay .stz-panel.sala{max-width:1040px}
#stanzaOverlay .stz-sala{display:grid;grid-template-columns:300px 1fr;gap:26px;align-items:start}
#stanzaOverlay .stz-codice{display:block;width:100%;border:1px dashed rgba(240,203,53,.55);border-radius:14px;cursor:pointer;
  background:rgba(0,0,0,.3);color:#f0cb35;padding:8px 6px 10px;text-align:center}
#stanzaOverlay .stz-codice b{display:block;font-size:68px;line-height:1.05;font-weight:800;letter-spacing:.12em;text-indent:.12em}
#stanzaOverlay .stz-codice small{display:block;font-size:13px;color:#d8ccae}
#stanzaOverlay .stz-nota{margin:10px 0 0;font-size:13px;line-height:1.4;color:#d8ccae;text-wrap:balance}
#stanzaOverlay .stz-posti{display:grid;gap:8px;margin-top:14px}
#stanzaOverlay .stz-posti.tanti{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#stanzaOverlay .stz-posti.tanti .stz-posto{padding:5px 7px;gap:7px;min-height:46px}
#stanzaOverlay .stz-posti.tanti .stz-posto .stz-band{width:32px}
#stanzaOverlay .stz-posti.tanti .stz-chi b{font-size:14px}
#stanzaOverlay .stz-posti.tanti .stz-chi small{font-size:11.5px}
#stanzaOverlay .stz-posti .stz-posto.libero{grid-column:1/-1;min-height:38px;justify-content:center;text-align:center}
#stanzaOverlay .stz-posto{display:flex;align-items:center;gap:10px;min-height:54px;padding:6px 10px;border-radius:12px;text-align:left;
  background:rgba(255,246,225,.06);border:1px solid rgba(255,255,255,.12)}
#stanzaOverlay .stz-posto.io{border-color:#f0cb35;background:rgba(240,203,53,.12)}
#stanzaOverlay .stz-posto.libero{border-style:dashed;background:none;color:rgba(243,233,214,.62)}
#stanzaOverlay .stz-posto .stz-band{width:40px}
#stanzaOverlay .stz-posto .stz-band.vuota{border:1px dashed rgba(243,233,214,.35);background:none}
#stanzaOverlay .stz-chi{flex:1 1 0;min-width:0;line-height:1.25}
#stanzaOverlay .stz-chi b,#stanzaOverlay .stz-chi small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#stanzaOverlay .stz-chi b{font-size:16px}
#stanzaOverlay .stz-chi small{font-size:13px;color:#d8ccae}
#stanzaOverlay .stz-posto.perso .stz-chi small{color:#ffb09a}
#stanzaOverlay .stz-posto.perso .stz-band{opacity:.4}
#stanzaOverlay .stz-griglia{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
#stanzaOverlay .stz-contrada{display:flex;flex-direction:column;align-items:center;gap:5px;min-width:0;min-height:44px;padding:8px 2px 7px;cursor:pointer;
  border-radius:12px;border:2px solid rgba(255,255,255,.1);background:rgba(255,246,225,.05);color:#f3e9d6}
#stanzaOverlay .stz-quadro{display:block;position:relative;width:100%}
#stanzaOverlay .stz-contrada .stz-band{width:70px;margin:0 auto}
#stanzaOverlay .stz-contrada>span:last-child{max-width:100%;font-size:14px;line-height:1.15;font-weight:700;white-space:nowrap}
#stanzaOverlay .stz-contrada em{position:absolute;left:0;right:0;bottom:3px;padding:2px 3px;border-radius:4px;font-style:normal;font-size:12px;line-height:1.25;font-weight:700;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:rgba(12,8,4,.88);color:#f7edd6}
#stanzaOverlay .stz-contrada em:empty{display:none}
#stanzaOverlay .stz-contrada.presa{cursor:default;background:none;filter:none}
#stanzaOverlay .stz-contrada.presa img,#stanzaOverlay .stz-contrada.presa i{opacity:.3;filter:grayscale(.7)}
#stanzaOverlay .stz-contrada.presa>span:last-child{color:rgba(243,233,214,.6)}
#stanzaOverlay .stz-contrada.mia{border-color:#f0cb35;background:rgba(240,203,53,.16)}
#stanzaOverlay .stz-contrada.mia em{background:#f0cb35;color:#2a1d0c}
#stanzaOverlay .stz-contrada.attesa{border-color:rgba(240,203,53,.75);border-style:dashed}
#stanzaOverlay .stz-contrada.attesa img{opacity:.6}

/* ── Sorteggio: le dieci accoppiate ── */
#stanzaOverlay .stz-panel.sorteggio{max-width:940px}
#stanzaOverlay .stz-righe{display:grid;grid-auto-flow:column;grid-template-columns:1fr 1fr;grid-template-rows:repeat(var(--meta,5),auto);gap:8px 14px;padding:1px}
#stanzaOverlay .stz-coppia{display:flex;align-items:center;gap:12px;min-width:0;padding:9px 12px;border-radius:12px;text-align:left;
  background:rgba(255,246,225,.06);border:1px solid rgba(255,255,255,.1)}
#stanzaOverlay .stz-coppia .stz-band{width:46px}
#stanzaOverlay .stz-coppia.amico{border-color:rgba(240,203,53,.45)}
#stanzaOverlay .stz-coppia.io{border-color:#f0cb35;background:rgba(240,203,53,.2);box-shadow:0 0 0 1px #f0cb35}
#stanzaOverlay .stz-dati{flex:1 1 0;min-width:0}
#stanzaOverlay .stz-sopra,#stanzaOverlay .stz-sotto{display:flex;align-items:center;gap:8px;min-width:0;white-space:nowrap}
#stanzaOverlay .stz-sopra b{flex:0 0 auto;font-size:18px;line-height:1.25}
#stanzaOverlay .stz-guida{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;margin-left:auto;padding:1px 9px;border-radius:999px;
  font-size:13px;font-weight:700;border:1px solid rgba(240,203,53,.6);color:#f0cb35}
#stanzaOverlay .io .stz-guida{background:#f0cb35;color:#2a1d0c}
#stanzaOverlay .stz-sotto{font-size:15px;line-height:1.35;color:#e6dbc6;gap:7px}
#stanzaOverlay .stz-sotto>span{overflow:hidden;text-overflow:ellipsis;flex:0 1 auto;min-width:0}
#stanzaOverlay .stz-sotto .stz-fascia{flex:0 0 auto;font-size:11px;font-weight:700;border-radius:5px;padding:1px 6px}
#stanzaOverlay .stz-sotto .stz-fantino{color:#f0cb35;flex-shrink:.4}

/* ── Telefono in orizzontale: l'altezza e' poca, si stringe tutto ── */
@media (max-height:620px) and (orientation:landscape){
  #stanzaOverlay{padding:calc(env(safe-area-inset-top,0px) + 8px) calc(var(--margine-sicuro,0px) + 8px) calc(env(safe-area-inset-bottom,0px) + 8px)}
  #stanzaOverlay .stz-panel{padding:10px 14px;border-radius:12px}
  #stanzaOverlay .cmp-kicker{font-size:11px !important;margin:0 0 2px}
  #stanzaOverlay .cmp-title{font-size:20px;margin:0 0 8px}
  #stanzaOverlay .cmp-btn,#stanzaOverlay .stz-secondo{min-height:44px;font-size:16px;padding:8px 22px}
  #stanzaOverlay .stz-secondo{font-size:14px;padding:8px 16px}
  #stanzaOverlay .stz-nome{margin-bottom:10px;font-size:14px}
  #stanzaOverlay input{height:44px;font-size:17px}
  #stanzaOverlay .stz-invito{font-size:13px;margin-bottom:8px}
  #stanzaOverlay .stz-stanze{gap:7px}
  #stanzaOverlay .stz-stanza{min-height:70px;padding:5px 4px;gap:0;border-radius:11px}
  #stanzaOverlay .stz-stanza b{font-size:26px}
  #stanzaOverlay .stz-stanza span{font-size:13px}
  #stanzaOverlay .stz-stanza small{font-size:11.5px}
  #stanzaOverlay .stz-piede{margin-top:8px;gap:10px}
  #stanzaOverlay .stz-detto{font-size:13px}
  #stanzaOverlay .stz-sala{grid-template-columns:236px 1fr;gap:12px}
  #stanzaOverlay .stz-codice{padding:2px 4px 5px;border-radius:10px}
  #stanzaOverlay .stz-codice b{font-size:42px}
  #stanzaOverlay .stz-codice small{font-size:11px}
  #stanzaOverlay .stz-nota{font-size:11px;line-height:1.3;margin-top:5px}
  #stanzaOverlay .stz-posti,#stanzaOverlay .stz-posti.tanti{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin-top:6px}
  #stanzaOverlay .stz-posto,#stanzaOverlay .stz-posti.tanti .stz-posto{min-height:36px;padding:2px 6px;gap:6px;border-radius:9px}
  #stanzaOverlay .stz-posto .stz-band,#stanzaOverlay .stz-posti.tanti .stz-posto .stz-band{width:26px;border-radius:5px}
  #stanzaOverlay .stz-posti .stz-posto.libero{min-height:26px}
  #stanzaOverlay .stz-chi{line-height:1.15}
  #stanzaOverlay .stz-chi b,#stanzaOverlay .stz-posti.tanti .stz-chi b{font-size:12.5px}
  #stanzaOverlay .stz-chi small,#stanzaOverlay .stz-posti.tanti .stz-chi small{font-size:11px}
  #stanzaOverlay .stz-griglia{gap:5px}
  #stanzaOverlay .stz-contrada{padding:4px 1px;gap:2px;border-radius:9px}
  #stanzaOverlay .stz-contrada .stz-band{width:58px;border-radius:6px}
  #stanzaOverlay .stz-contrada>span:last-child{font-size:11px}
  #stanzaOverlay .stz-contrada em{font-size:11px;padding:1px 2px}
  #stanzaOverlay .stz-righe{gap:4px 8px}
  #stanzaOverlay .stz-coppia{padding:3px 9px;gap:9px;border-radius:9px}
  #stanzaOverlay .stz-coppia .stz-band{width:36px;border-radius:6px}
  #stanzaOverlay .stz-sopra b{font-size:14.5px}
  #stanzaOverlay .stz-guida{font-size:11.5px;padding:0 8px}
  #stanzaOverlay .stz-sotto{font-size:12px;gap:5px}
  #stanzaOverlay .stz-sotto .stz-fascia{font-size:10.5px;padding:0 5px}
}
@media (max-height:620px) and (orientation:landscape) and (max-width:760px){
  #stanzaOverlay .stz-sala{grid-template-columns:210px 1fr;gap:10px}
  #stanzaOverlay .stz-griglia{grid-template-columns:repeat(5,minmax(0,1fr))}
  #stanzaOverlay .stz-contrada{padding:3px 1px;gap:1px}
  #stanzaOverlay .stz-contrada .stz-band{width:42px}
  #stanzaOverlay .stz-panel{padding:8px 12px}
  #stanzaOverlay .stz-panel.sorteggio .cmp-title{margin-bottom:4px}
}
/* ── Telefono in verticale: una colonna sola ── */
@media (max-width:620px) and (orientation:portrait){
  #stanzaOverlay{padding:calc(env(safe-area-inset-top,0px) + 10px) 10px calc(env(safe-area-inset-bottom,0px) + 10px)}
  #stanzaOverlay .stz-panel{padding:16px 14px;border-radius:14px}
  #stanzaOverlay .cmp-title{font-size:24px;margin-bottom:12px}
  #stanzaOverlay .stz-nome input{flex:1 1 0;width:0}
  #stanzaOverlay .stz-stanze{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
  #stanzaOverlay .stz-stanza{min-height:82px}
  #stanzaOverlay .stz-sala{grid-template-columns:minmax(0,1fr);gap:12px}
  #stanzaOverlay .stz-codice b{font-size:52px}
  #stanzaOverlay .stz-nota{margin-top:7px}
  #stanzaOverlay .stz-posti{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:10px}
  #stanzaOverlay .stz-posto{min-height:46px;padding:4px 8px;gap:8px}
  #stanzaOverlay .stz-posto .stz-band{width:32px}
  #stanzaOverlay .stz-chi b{font-size:14px}
  #stanzaOverlay .stz-chi small{font-size:12px}
  #stanzaOverlay .stz-griglia{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
  #stanzaOverlay .stz-contrada{padding:5px 1px;gap:3px}
  #stanzaOverlay .stz-contrada .stz-band{width:50px}
  #stanzaOverlay .stz-contrada>span:last-child{font-size:11px}
  #stanzaOverlay .stz-contrada em{font-size:11px}
  #stanzaOverlay .stz-piede{flex-wrap:wrap;justify-content:space-between;margin-top:12px;gap:10px}
  #stanzaOverlay .stz-piede .stz-detto{flex:1 0 100%;order:-1;min-height:1.35em}
  #stanzaOverlay .stz-pari{display:none}
  #stanzaOverlay .stz-conto{text-align:center}
  #stanzaOverlay .stz-conto + .cmp-btn{flex:1 1 0}
  #stanzaOverlay .stz-righe{grid-auto-flow:row;grid-template-columns:minmax(0,1fr);grid-template-rows:none;gap:6px}
  #stanzaOverlay .stz-coppia{padding:6px 10px;gap:10px}
  #stanzaOverlay .stz-coppia .stz-band{width:42px}
  #stanzaOverlay .stz-sopra b{font-size:16px}
  #stanzaOverlay .stz-sotto{font-size:13px}
}

/* ── Barra d'arrivo: sopra i risultati (.screen, z 20), sotto i comandi del
   replay (z 55). Il pannello dei risultati si tira su di quanto e' alta la barra
   (--stz-barra), cosi' il nome della Contrada che vince non ci finisce sotto. ── */
#stanzaArrivo{position:fixed;left:0;right:0;bottom:0;z-index:40;display:flex;align-items:center;justify-content:center;gap:14px;
  padding:12px calc(var(--margine-sicuro,0px) + 20px) calc(env(safe-area-inset-bottom,0px) + 12px);
  background:rgba(20,14,8,.95);border-top:1px solid rgba(240,203,53,.4);color:#f3e9d6;font-family:inherit}
#stanzaArrivo .stz-detto{flex:0 1 auto;min-width:0;font-size:16px;line-height:1.35;text-align:center;overflow-wrap:anywhere}
#stanzaArrivo .stz-detto:empty{display:none}
#stanzaArrivo .cmp-btn.spento{opacity:.55}
body.stanza-arrivo #screenResults{padding-bottom:calc(var(--stz-barra,72px) + 12px);box-sizing:border-box}
body.stanza-arrivo #screenResults .panel{max-height:100%}
@media (max-height:620px) and (orientation:landscape){
  #stanzaArrivo{padding-top:7px;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 7px)}
  #stanzaArrivo .cmp-btn,#stanzaArrivo .stz-secondo{min-height:44px;font-size:16px;padding:8px 24px}
  #stanzaArrivo .stz-secondo{font-size:14px;padding:8px 16px}
  #stanzaArrivo .stz-detto{font-size:14px}
  body.stanza-arrivo #screenResults{padding-top:10px}
}
@media (max-width:620px) and (orientation:portrait){
  #stanzaArrivo{flex-wrap:wrap;gap:10px}
  #stanzaArrivo .stz-detto{flex:1 0 100%}
  #stanzaArrivo .cmp-btn,#stanzaArrivo .stz-secondo{flex:1 1 0;padding:10px 10px}
}

/* ── Tempo della fase: accanto al tasto Menu, sotto la Targhetta ── */
#stanzaTempo{position:fixed;z-index:210;pointer-events:none;top:12px;left:calc(var(--margine-sicuro,0px) + 100px);display:flex;align-items:baseline;gap:8px;
  padding:6px 12px;border-radius:10px;background:rgba(20,14,8,.9);border:1px solid rgba(240,203,53,.55);color:#f3e7cf;font-family:inherit;font-size:13px;line-height:1.25;white-space:nowrap}
#stanzaTempo b{font-size:19px;line-height:1;font-weight:800;color:#f0cb35;min-width:1.2em;text-align:center;font-variant-numeric:tabular-nums}
#stanzaTempo b:empty,#stanzaTempo span:empty{display:none}
#stanzaTempo.poco{border-color:#ff8a6b}
#stanzaTempo.poco b{color:#ff8a6b}
#stanzaFilo{position:fixed;z-index:210;pointer-events:none;top:0;left:0;right:0;height:4px;background:#f0cb35;transform-origin:left center;transition:transform .2s linear}

/* ── Chi guarda: niente comandi, e una pastiglia in basso ── */
body.stanza-guarda .hud-bottom-left,body.stanza-guarda #touchControls{display:none !important}
#stanzaGuarda{position:fixed;z-index:60;pointer-events:none;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);left:50%;transform:translateX(-50%);
  max-width:calc(100vw - 2*var(--margine-sicuro,0px) - 240px);padding:8px 18px;border-radius:999px;background:rgba(20,14,8,.88);border:1px solid rgba(240,203,53,.55);
  color:#f3e7cf;font-family:inherit;font-size:15px;line-height:1.3;text-align:center;box-sizing:border-box}

/* ── Targhetta: in alto, non si tocca (i clic passano sotto) ── */
#stanzaAvviso{position:fixed;z-index:10002;pointer-events:none;top:calc(env(safe-area-inset-top,0px) + 10px);left:50%;transform:translateX(-50%);
  width:max-content;max-width:min(440px,calc(100vw - 2*var(--margine-sicuro,0px) - 24px));padding:8px 16px;border-radius:10px;
  background:rgba(20,14,8,.94);border:1px solid rgba(240,203,53,.55);color:#f3e7cf;font-family:inherit;
  font-size:15px;line-height:1.3;text-align:center;overflow-wrap:anywhere;box-sizing:border-box}
/* In corsa al centro in alto c'e' la classifica: sta accanto al tasto Menu. */
#stanzaAvviso.in-corsa{left:calc(var(--margine-sicuro,0px) + 112px);transform:none;text-align:left;
  max-width:max(180px,min(440px,calc(50vw - 270px)));font-size:14px;padding:7px 12px}
/* Sul telefono in corsa: fra Menu e telecamera, nella striscia sopra il riquadro della rincorsa. */
body.touch-device #stanzaAvviso.in-corsa{left:50%;transform:translateX(-50%);text-align:center;top:calc(env(safe-area-inset-top,0px) + 3px);
  max-width:max(180px,calc(100vw - 2*var(--margine-sicuro,0px) - 476px));font-size:12px;line-height:1.2;padding:4px 10px;border-radius:8px}
`;

function mettiStile() {
  if (document.getElementById("stanzaStile")) return;
  const st = document.createElement("style");
  st.id = "stanzaStile";
  st.textContent = STILE;
  document.head.appendChild(st);
}

// ── Attrezzi ─────────────────────────────────────────────────────────────────
function el(tag, classe, testo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (testo != null) e.textContent = testo;
  return e;
}
function tasto(classe, testo, quando) {
  const b = el("button", classe, testo);
  b.type = "button";
  b.addEventListener("click", quando);
  return b;
}
// Scrive solo se cambia: gli aggiornamenti arrivano spesso, la pagina non lavora per niente.
function scrivi(e, testo) {
  const t = testo == null ? "" : String(testo);
  if (e._testo === t) return;
  e._testo = t;
  e.textContent = t;
}
function chiama(f, ...dati) {
  if (typeof f !== "function") return;
  try { f(...dati); } catch (e) { console.error("stanza-ui:", e); }
}
function pulisciNome(t) { return String(t || "").replace(/\s+/g, " ").trim().slice(0, 16).trim(); }

// La bandiera vera; se manca (o non si carica) tre strisce coi colori della Contrada.
// Il percorso puo' arrivare da un altro giocatore: si accettano solo immagini
// incorporate o file del gioco, mai un indirizzo esterno.
function bandiera(contrada) {
  const b = el("span", "stz-band");
  const strisce = () => {
    b.textContent = "";
    const c = (contrada && contrada.colors) || [];
    [0, 1, 2].forEach((k) => {
      const s = el("i");
      s.style.left = `${k * 33.33}%`;
      s.style.backgroundColor = String(c[k] || c[0] || "#5b4a35");
      b.appendChild(s);
    });
  };
  const src = String((contrada && contrada.bandiera) || "");
  if (/^data:image\//.test(src) || /^[\w.][\w./-]*$/.test(src)) {
    const im = document.createElement("img");
    im.alt = ""; im.draggable = false;
    im.addEventListener("error", strisce);
    im.src = src;
    b.appendChild(im);
  } else strisce();
  return b;
}

// Nei campi la tastiera scrive e basta: i comandi del gioco non devono sentirla.
function campo(attributi, quandoInvio) {
  const i = document.createElement("input");
  i.type = "text";
  i.setAttribute("autocomplete", "off");
  i.setAttribute("autocorrect", "off");
  i.setAttribute("spellcheck", "false");
  Object.entries(attributi).forEach(([k, v]) => i.setAttribute(k, v));
  ["keydown", "keyup", "keypress"].forEach((tipo) => i.addEventListener(tipo, (e) => e.stopPropagation()));
  i.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (!e.repeat) quandoInvio();
  });
  return i;
}

async function copia(testo) {
  try { await navigator.clipboard.writeText(testo); return true; } catch (e) { /* si prova alla vecchia maniera */ }
  try {
    const t = document.createElement("textarea");
    t.value = testo; t.readOnly = true;
    t.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px;user-select:text;-webkit-user-select:text";
    document.body.appendChild(t);
    t.select(); t.setSelectionRange(0, testo.length);
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch (e) { return false; }
}

// ── Una schermata alla volta ─────────────────────────────────────────────────
let schermata = null;   // { chiudi } di quella aperta adesso
function apriSchermata(classe) {
  mettiStile();
  if (schermata) schermata.chiudi();
  const vecchia = document.getElementById("stanzaOverlay"); if (vecchia) vecchia.remove();
  // Il tasto premuto per arrivare qui non deve restare "a fuoco" sotto la schermata.
  try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (e) { /* niente */ }
  const ov = el("div"); ov.id = "stanzaOverlay";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  const panel = el("div", "stz-panel" + (classe ? " " + classe : ""));
  const testa = el("div", "stz-testa"), corpo = el("div", "stz-corpo"), piede = el("div", "stz-piede");
  panel.append(testa, corpo, piede);
  ov.appendChild(panel);
  document.body.appendChild(ov);
  const s = {
    testa, corpo, piede, aperta: true, orologi: [],
    dopo(ms, f) { const t = setTimeout(() => { if (s.aperta) f(); }, ms); s.orologi.push(t); return t; },
    ogni(ms, f) { const t = setInterval(() => { if (s.aperta) f(); }, ms); s.orologi.push(t); return t; },
    chiudi() {
      if (!s.aperta) return;
      s.aperta = false;
      s.orologi.forEach((t) => { clearTimeout(t); clearInterval(t); });
      ov.remove();
      if (schermata === s) schermata = null;
    },
  };
  schermata = s;
  return s;
}

// ── 1. LE OTTO STANZE ────────────────────────────────────────────────────────
// Uguali per tutti (Simone 27/12): chi ne tocca una libera la apre, chi ne tocca una aperta ci entra.
// Le sigle d'errore di stanza.js e api/stanza.js, in parole. Un testo gia' scritto passa com'e'.
const ERRORI = {
  "stanza-inesistente": "La stanza si è appena liberata: toccala ancora per aprirla.",
  "inesistente": "La stanza si è appena liberata: toccala ancora per aprirla.",
  "nessuna-risposta": "La stanza non risponde: scegline un'altra, o riprova fra un paio di minuti.",
  "collegamento": "Collegamento non riuscito. Riprova, o cambia rete.",
  "padrone-uscito": "La stanza è stata chiusa.",
  "stanza-scaduta": "La stanza si è liberata: aprine un'altra.",
  "troppi-tentativi": "Troppi tentativi: aspetta qualche minuto e riprova.",
  "rete": "Internet non risponde. Controlla la connessione e riprova.",
  "server": "Il server non risponde. Riprova fra poco.",
  "no-store": "Il server non risponde. Riprova fra poco.",
  "webrtc": "Questo browser non riesce a collegarsi agli amici. Provane un altro.",
};
const RILEGGI_MS = 3000;         // ogni quanto si guarda chi c'e' nelle stanze
export function apriSceltaStanza({ nome = "", ultima = "", leggi, onApri, onEntra, onIndietro } = {}) {
  const s = apriSchermata("scelta");
  let occupata = false, scelta = 0, leggendo = false, avvisoVivo = false, senzaRete = false;
  let stanze = null;                                        // null = ancora non si sa
  s.testa.append(el("p", "cmp-kicker", "Fino a 8, ognuno da casa sua"), el("div", "cmp-title", "Palio con gli amici"));

  const campoNome = campo({ maxlength: "16", enterkeyhint: "done", autocapitalize: "words", placeholder: "Come ti chiami" }, () => campoNome.blur());
  campoNome.value = pulisciNome(nome);
  const rigaNome = el("label", "stz-nome", "Il tuo nome");
  rigaNome.appendChild(campoNome);

  const griglia = el("div", "stz-stanze"), tessere = [];
  for (let n = 1; n <= 8; n += 1) {
    const b = tasto("stz-stanza", null, () => tocca(n)), sopra = el("span"), sotto = el("small");
    b.append(el("b", "", String(n)), sopra, sotto);
    tessere.push({ n, b, sopra, sotto });
    griglia.appendChild(b);
  }
  s.corpo.append(rigaNome, el("p", "stz-invito", "Tocca una stanza: se è libera la apri tu, se c'è già qualcuno ci corri insieme. A palio in corso guardi, e corri alla rivincita."), griglia);

  const detto = el("div", "stz-detto"); detto.setAttribute("role", "status");
  const indietro = tasto("stz-secondo", "‹ Indietro", () => { if (!s.aperta) return; s.chiudi(); chiama(onIndietro); });
  const pari = el("span", "stz-secondo stz-pari", "‹ Indietro"); pari.setAttribute("aria-hidden", "true");   // tiene il testo al centro
  s.piede.append(indietro, detto, pari);

  const stanza = (n) => (stanze || []).find((x) => x && Number(x.n) === n) || { n, stato: stanze ? "libera" : "" };
  const inCorso = (x) => x.stato === "corsa" || x.stato === "fasi";
  const piena = (x) => x.stato !== "libera" && Number(x.giocatori) >= POSTI;
  const eraMia = (x) => inCorso(x) && String(x.n) === String(ultima);        // ci stava correndo: puo' rientrare
  function tocca(n) {
    if (occupata || !s.aperta) return;
    const x = stanza(n), chi = pulisciNome(campoNome.value);
    if (!chi) { dici("Scrivi prima il tuo nome.", true); campoNome.focus(); return; }
    if (piena(x) && !eraMia(x)) { dici(`La stanza ${n} è piena: scegline un'altra.`, true); return; }
    campoNome.blur();   // giu' la tastiera del telefono
    scelta = n;
    const libera = x.stato === "libera" || !x.stato;       // se non si sa si prova ad aprirla: se e' presa si entra
    attendi(libera ? "Apro la stanza…" : "Mi collego…");
    chiama(libera ? onApri : onEntra, String(n), chi);
  }
  function disegna() {
    tessere.forEach(({ n, b, sopra, sotto }) => {
      const x = stanza(n), tutta = piena(x) && !eraMia(x), corsa = inCorso(x) && !eraMia(x) && !tutta;      // a palio in corso si entra a guardare
      const aperta = !corsa && !tutta && !!x.stato && x.stato !== "libera", chi = x.stato && x.stato !== "libera" ? pulisciNome(x.nome) || "Amico" : "";
      b.classList.toggle("aperta", aperta); b.classList.toggle("corsa", corsa); b.classList.toggle("piena", tutta);
      b.classList.toggle("scelta", occupata && scelta === n);
      b.disabled = occupata;
      scrivi(sopra, !x.stato ? "…" : x.stato === "libera" ? "Libera" : eraMia(x) ? "Rientra" : corsa ? "Palio in corso" : tutta ? "Piena" : chi);
      scrivi(sotto, x.stato && x.stato !== "libera" ? `${corsa ? "Guarda · " : ""}${Math.max(1, Math.min(POSTI, Number(x.giocatori) || 1))} su ${POSTI}` : "");
    });
    campoNome.disabled = occupata;
  }
  function dici(testo, errore) { avvisoVivo = !!testo; senzaRete = false; scrivi(detto, testo); detto.classList.toggle("errore", !!errore); }
  function attendi(testo) { occupata = true; disegna(); dici(testo, false); }
  async function rileggi() {
    if (leggendo || occupata || !s.aperta || document.hidden || typeof leggi !== "function") return;
    leggendo = true;
    let v = null;
    try { v = await leggi(); } catch (e) { v = null; }
    leggendo = false;
    if (!s.aperta || occupata) return;
    if (Array.isArray(v)) { stanze = v; disegna(); if (senzaRete) { senzaRete = false; dici("", false); } }
    else if (!stanze && !avvisoVivo) { dici("Internet non risponde. Controlla la connessione e riprova.", true); senzaRete = true; }
  }
  disegna(); rileggi(); s.ogni(RILEGGI_MS, rileggi);
  const torna = () => { if (!s.aperta) document.removeEventListener("visibilitychange", torna); else rileggi(); };      // tornando alla pagina l'elenco era vecchio
  document.addEventListener("visibilitychange", torna);
  // Il cursore va da solo sul nome solo se manca, e mai sul telefono (salirebbe la tastiera).
  try { if (!campoNome.value && matchMedia("(pointer: fine)").matches) campoNome.focus(); } catch (e) { /* niente */ }

  const libero = () => { occupata = false; scelta = 0; disegna(); rileggi(); };
  return {
    stato(testo) { if (!s.aperta) return; if (testo) attendi(testo); else { libero(); dici("", false); } },
    errore(testo) { if (!s.aperta) return; libero(); dici(ERRORI[testo] || testo || "Qualcosa è andato storto. Riprova.", true); },
    chiudi: s.chiudi,
  };
}

// ── 2. LA SALA ───────────────────────────────────────────────────────────────
export function apriSala({ contrade = [], padrone = false, onScegli, onParti, onEsci } = {}) {
  const s = apriSchermata("sala");
  let giocatori = [], messaggio = "", codiceOra = "", attesa = null, avviso = "", firmaPosti = "";
  let orologioAttesa = 0, orologioAvviso = 0, orologioCopia = 0, partito = 0;
  const nomeContrada = (id) => { const c = contrade.find((x) => x.id === id); return c ? c.name : ""; };
  const mio = () => giocatori.find((g) => g.io) || null;
  const collegato = (g) => g.collegato !== false;

  const sala = el("div", "stz-sala"), sinistra = el("div"), griglia = el("div", "stz-griglia");
  // Il numero e' il PRIMO tasto della sala: a chi e' ospite INVIO copia l'invito
  // e basta (non ha un tasto principale), invece di farlo uscire.
  const lettere = el("b"), sottoCodice = el("small");
  const bCodice = tasto("stz-codice", null, async () => {
    if (!codiceOra) return;
    const ok = await copia(`Palio con gli amici: ti aspetto nella stanza ${codiceOra}. ${location.origin}${location.pathname}`);
    if (!s.aperta) return;
    scrivi(sottoCodice, ok ? "Copiato!" : "Dillo a voce: qui non si copia");
    clearTimeout(orologioCopia);
    orologioCopia = s.dopo(1800, () => scrivi(sottoCodice, "Stanza · tocca per copiare l'invito"));
  });
  bCodice.append(lettere, sottoCodice);
  scrivi(lettere, "·"); scrivi(sottoCodice, "Apro la stanza…");
  sinistra.appendChild(bCodice);
  if (padrone) sinistra.appendChild(el("p", "stz-nota", "Tieni questa pagina aperta e in primo piano: il palio gira sul tuo dispositivo."));
  const posti = el("div", "stz-posti");
  sinistra.appendChild(posti);

  const tessere = new Map();
  contrade.forEach((c) => {
    const b = tasto("stz-contrada", null, () => tocca(c.id));
    const quadro = el("span", "stz-quadro"), chi = el("em");   // il nome di chi l'ha presa: largo quanto la tessera
    quadro.append(bandiera(c), chi);
    b.append(quadro, el("span", "", c.name));
    tessere.set(c.id, { b, chi });
    griglia.appendChild(b);
  });
  sala.append(sinistra, griglia);
  s.corpo.appendChild(sala);

  const detto = el("div", "stz-detto"); detto.setAttribute("role", "status");
  s.piede.append(tasto("stz-secondo", padrone ? "Chiudi la stanza" : "Esci", () => { if (!s.aperta) return; s.chiudi(); chiama(onEsci); }), detto);
  let bParti = null, mancaDetta = "";
  if (padrone) {
    bParti = tasto("cmp-btn", "Si parte!", () => {
      if (!s.aperta) return;
      const manca = cosaManca();
      if (manca) { mancaDetta = manca; diciPerUnPo(manca); return; }      // non e' "disabled": cosi' spiega perche' non parte
      if (Date.now() - partito < 3000) return;        // doppio tocco
      partito = Date.now();
      chiama(onParti);
    });
    s.piede.appendChild(bParti);
  }

  function tocca(id) {
    if (!s.aperta) return;
    const io = mio();
    if (io && io.contrada === id) return;
    const altro = giocatori.find((g) => !g.io && g.contrada === id);
    if (altro) { diciPerUnPo(`${nomeContrada(id)}: l'ha già presa ${altro.nome}.`); return; }
    if (attesa === id) return;
    // Chi arriva prima la prende: si segna "in attesa" e decide chi ha aperto la stanza (aggiorna).
    attesa = id; avviso = "";
    clearTimeout(orologioAttesa);
    orologioAttesa = s.dopo(ATTESA_SCELTA_MS, () => { attesa = null; disegna(); });
    disegna();
    chiama(onScegli, id);
  }
  function diciPerUnPo(testo) {
    avviso = testo; disegna();
    clearTimeout(orologioAvviso);
    orologioAvviso = s.dopo(3500, () => { avviso = ""; disegna(); });
  }
  // "" = si puo' partire: tutti i collegati con la Contrada. Anche in uno solo (Simone 27/12).
  function cosaManca() {
    const qui = giocatori.filter(collegato);
    const senza = qui.filter((g) => !g.contrada);
    if (!senza.length) return "";
    if (senza.some((g) => g.io)) return "Scegli la tua Contrada.";
    return senza.length === 1 ? `Manca solo la Contrada di ${senza[0].nome}.` : "Mancano ancora delle Contrade.";
  }
  function disegna() {
    if (!s.aperta) return;
    const io = mio();
    contrade.forEach((c) => {
      const t = tessere.get(c.id);
      const chi = giocatori.find((g) => g.contrada === c.id) || null;
      const mia = !!(chi && chi.io), presa = !!(chi && !chi.io), aspetta = !chi && attesa === c.id;
      t.b.classList.toggle("mia", mia);
      t.b.classList.toggle("presa", presa);
      t.b.classList.toggle("attesa", aspetta);
      t.b.setAttribute("aria-pressed", mia ? "true" : "false");
      t.b.setAttribute("aria-disabled", presa ? "true" : "false");
      scrivi(t.chi, mia ? "Tua" : presa ? chi.nome : aspetta ? "Un attimo…" : "");
    });
    const firma = JSON.stringify(giocatori.map((g) => [g.id, g.nome, g.contrada, !!g.padrone, !!g.io, collegato(g)]));
    if (firma !== firmaPosti) { firmaPosti = firma; disegnaPosti(); }
    const manca = cosaManca();
    if (bParti) { bParti.classList.toggle("spento", !!manca); bParti.setAttribute("aria-disabled", manca ? "true" : "false"); }
    let testo = avviso || messaggio;
    if (!testo && padrone) testo = manca || (giocatori.filter(collegato).length < 2 ? "Puoi partire subito: chi entra dopo guarda, e corre alla rivincita." : "Ci siete tutti: si può partire!");
    if (!testo) testo = io && !io.contrada ? "Scegli la tua Contrada: chi arriva primo la prende." : "Aspetta: parte chi ha aperto la stanza.";
    scrivi(detto, testo);
  }
  function disegnaPosti() {
    posti.textContent = "";
    posti.classList.toggle("tanti", giocatori.length > 4);
    giocatori.forEach((g) => {
      const p = el("div", "stz-posto"), chi = el("div", "stz-chi");
      const c = g.contrada ? contrade.find((x) => x.id === g.contrada) : null;
      p.append(c ? bandiera(c) : el("span", "stz-band vuota"), chi);
      p.classList.toggle("io", !!g.io);
      p.classList.toggle("perso", !collegato(g));
      chi.append(el("b", "", g.nome + (g.io ? " (tu)" : "")),
        el("small", "", !collegato(g) ? "Linea persa…" : c ? c.name + (g.padrone ? " · ha aperto" : "") : "Sta scegliendo…"));
      posti.appendChild(p);
    });
    const liberi = POSTI - giocatori.length;
    if (liberi > 0) posti.appendChild(el("div", "stz-posto libero", liberi === 1 ? "Un posto libero" : `${liberi} posti liberi`));
  }
  disegna();

  return {
    aggiorna(dati) {
      if (!s.aperta || !dati) return;
      if (dati.codice !== undefined && dati.codice !== codiceOra) {
        codiceOra = String(dati.codice || "");
        scrivi(lettere, codiceOra || "·");
        scrivi(sottoCodice, codiceOra ? "Stanza · tocca per copiare l'invito" : "Apro la stanza…");
      }
      if (Array.isArray(dati.giocatori)) {
        giocatori = dati.giocatori.map((g) => ({ ...g, nome: pulisciNome(g.nome) || "Amico" }));
        if (attesa) {
          const chi = giocatori.find((g) => g.contrada === attesa);
          if (chi) {
            const persa = !chi.io, id = attesa;
            attesa = null; clearTimeout(orologioAttesa);
            if (persa) diciPerUnPo(`${nomeContrada(id)}: l'ha presa prima ${chi.nome}. Scegline un'altra.`);
          }
        }
      }
      if (dati.messaggio !== undefined) messaggio = String(dati.messaggio || "");
      if (avviso && avviso === mancaDetta && cosaManca() !== mancaDetta) avviso = "";   // intanto ha scelto: non si dice più
      disegna();
    },
    chiudi: s.chiudi,
  };
}

// ── 3. LE ACCOPPIATE ─────────────────────────────────────────────────────────
// Dopo la Tratta e i fantini. «Avanti» lo tocca ognuno: quando ci sono tutti si prosegue.
// La schermata resta su finché il gioco non la chiude.
export function mostraSorteggio({ righe = [], secondi = 10, onAvanti } = {}) {
  const s = apriSchermata("sorteggio");
  s.testa.append(el("p", "cmp-kicker", "Contrada · Cavallo · Fantino"), el("div", "cmp-title", "Le accoppiate"));
  const lista = el("div", "stz-righe");
  lista.style.setProperty("--meta", String(Math.max(1, Math.ceil(righe.length / 2))));
  let miaRiga = null;
  righe.forEach((r) => {
    const c = r.contrada || {};
    const riga = el("div", "stz-coppia" + (r.io ? " io" : r.giocatore ? " amico" : ""));
    const dati = el("div", "stz-dati"), sopra = el("div", "stz-sopra"), sotto = el("div", "stz-sotto");
    sopra.appendChild(el("b", "", c.name || "—"));
    if (r.io || r.giocatore) sopra.appendChild(el("span", "stz-guida", r.io ? (r.giocatore ? `${pulisciNome(r.giocatore)} (tu)` : "Tu") : pulisciNome(r.giocatore)));
    sotto.appendChild(el("span", "", r.cavallo || "—"));
    const f = FASCE[r.fascia];
    if (f) {
      const t = el("span", "stz-fascia", f.nome);
      t.style.background = f.fondo; t.style.color = f.testo;
      sotto.appendChild(t);
    }
    sotto.appendChild(el("span", "stz-fantino", r.fantino || "—"));
    dati.append(sopra, sotto);
    riga.append(bandiera(c), dati);
    lista.appendChild(riga);
    if (r.io) miaRiga = riga;
  });
  s.corpo.appendChild(lista);

  // Resta su finché il gioco non la chiude: sotto c'è il menu, e nessuno deve finirci.
  const conto = el("div", "stz-detto stz-conto");
  s.piede.append(conto);
  const bAvanti = onAvanti ? tasto("cmp-btn", "Avanti", () => { if (s.aperta) chiama(onAvanti); }) : null;
  if (bAvanti) s.piede.append(bAvanti);
  // Si guarda l'orologio vero: se la pagina resta indietro, il conto non si allunga.
  const fine = Date.now() + Math.max(1, Number(secondi) || 1) * 1000;
  const batti = () => {
    const n = Math.ceil((fine - Date.now()) / 1000);
    scrivi(conto, n > 0 ? `Accordi fra ${n}…` : "Ora gli accordi");
  };
  batti();
  s.ogni(200, batti);
  if (miaRiga) try { miaRiga.scrollIntoView({ block: "nearest" }); } catch (e) { /* niente */ }
  return { chiudi: s.chiudi, pronto(testo) { if (!bAvanti || !s.aperta) return; bAvanti.disabled = !!testo; scrivi(bAvanti, testo || "Avanti"); } };
}

// ── 4. LA BARRA D'ARRIVO ─────────────────────────────────────────────────────
let barra = null;
export function tastiArrivo({ padrone = false, onRivincita, onEsci } = {}) {
  mettiStile();
  if (barra) barra.chiudi();
  const vecchia = document.getElementById("stanzaArrivo"); if (vecchia) vecchia.remove();
  const b = el("div"); b.id = "stanzaArrivo";
  const detto = el("div", "stz-detto"); detto.setAttribute("role", "status");
  const esci = tasto("stz-secondo", padrone ? "Chiudi la stanza" : "Esci", (e) => {
    if (!io.aperta) return;
    // L'ospite ha solo "Esci": INVIO e controller premono il primo tasto che trovano
    // e lo butterebbero fuori appena tagliato il bandierino. Un clic arrivato dal
    // codice (non dal dito) vale solo se il tasto e' quello scelto con le frecce.
    if (!e.isTrusted && document.activeElement !== esci) return;
    io.chiudi(); chiama(onEsci);
  });
  b.append(detto, esci);
  let chiesta = 0;
  if (padrone) {
    b.appendChild(tasto("cmp-btn", "Rivincita", () => {
      if (!io.aperta || Date.now() - chiesta < 3000) return;   // doppio tocco
      chiesta = Date.now();
      chiama(onRivincita);
    }));
  } else scrivi(detto, "Aspetta: la rivincita la chiede chi ha aperto la stanza.");
  const misura = () => document.body.style.setProperty("--stz-barra", `${b.offsetHeight}px`);
  const io = {
    aperta: true,
    aggiorna(testo) { if (!io.aperta) return; scrivi(detto, testo); misura(); },
    chiudi() {
      if (!io.aperta) return;
      io.aperta = false;
      window.removeEventListener("resize", misura);
      b.remove();
      document.body.classList.remove("stanza-arrivo");
      document.body.style.removeProperty("--stz-barra");
      if (barra === io) barra = null;
    },
  };
  barra = io;
  document.body.appendChild(b);
  document.body.classList.add("stanza-arrivo");
  window.addEventListener("resize", misura);
  misura();
  return { aggiorna: io.aggiorna, chiudi: io.chiudi };
}

// ── 5. IL TEMPO DELLA FASE ───────────────────────────────────────────────────
// Una pastiglia accanto al tasto Menu coi secondi che restano e quanti hanno finito,
// e un filo in cima allo schermo che si accorcia. Non si tocca. Senza `scade` (le
// cerimonie) si vede solo quanti hanno finito; con null si toglie.
let tempo = null;
export function mostraTempo(dati) {
  if (!dati) { if (tempo) { clearInterval(tempo.orologio); tempo.b.remove(); tempo.filo.remove(); tempo = null; } return; }
  mettiStile();
  if (!tempo) {
    const b = el("div"); b.id = "stanzaTempo"; b.setAttribute("role", "timer");
    const filo = el("div"); filo.id = "stanzaFilo";
    const t = tempo = { b, filo, n: el("b"), chi: el("span") };
    b.append(t.n, t.chi);
    document.body.append(filo, b);
    t.orologio = setInterval(() => batti(t), 200);
  }
  Object.assign(tempo, { scade: dati.scade || 0, durata: Math.max(1, dati.durata || 30), pronti: dati.pronti || 0, su: dati.su || 0 });
  batti(tempo);
}
function batti(t) {
  const manca = t.scade ? Math.max(0, (t.scade - performance.now()) / 1000) : 0, n = Math.ceil(manca);
  scrivi(t.n, t.scade ? String(n) : "");
  scrivi(t.chi, t.su > 1 ? `Pronti ${t.pronti}/${t.su}` : "");
  t.b.classList.toggle("poco", !!t.scade && n <= 5);
  t.b.style.display = t.scade || (t.su > 1 && t.pronti) ? "" : "none";
  t.filo.style.display = t.scade ? "" : "none";
  t.filo.style.transform = `scaleX(${Math.min(1, manca / t.durata).toFixed(3)})`;
}

// ── 6. LA TARGHETTA ──────────────────────────────────────────────────────────
let orologioAvviso = 0;
export function avvisoStanza(testo, secondi = 4) {
  mettiStile();
  clearTimeout(orologioAvviso);
  const vecchia = document.getElementById("stanzaAvviso"); if (vecchia) vecchia.remove();
  if (!testo) return;
  const t = el("div", "", testo); t.id = "stanzaAvviso";
  t.setAttribute("role", "status");
  t.classList.toggle("in-corsa", !!document.querySelector("#hud.visible"));
  document.body.appendChild(t);
  orologioAvviso = setTimeout(() => t.remove(), Math.max(0.5, Number(secondi) || 4) * 1000);
}

// ── 7. CHI GUARDA ────────────────────────────────────────────────────────────
// A palio gia' partito: chi segue la telecamera. Con null si toglie e tornano i comandi.
export function mostraGuarda(nome) {
  const vecchia = document.getElementById("stanzaGuarda"); if (vecchia) vecchia.remove();
  document.body.classList.toggle("stanza-guarda", !!nome);
  if (!nome) return;
  mettiStile();
  const t = el("div", "", `Guardi ${nome}: corri alla rivincita`); t.id = "stanzaGuarda";
  t.setAttribute("role", "status");
  document.body.appendChild(t);
}

// Via schermata e barra. La targhetta resta (sparisce da sola): spesso e' proprio
// quella che spiega perche' la stanza si e' chiusa.
export function chiudiSchermateStanza() {
  if (schermata) schermata.chiudi();
  if (barra) barra.chiudi();
}
