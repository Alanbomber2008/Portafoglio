# Audit di UNICA.html e del PDF per l'università

Storico, 23 dicembre 2026: dossier di 20 fogli. Oggi i fogli sono 22 e le sezioni sono state riviste, come descritto in [AUDIT-ISTITUZIONALE.md](AUDIT-ISTITUZIONALE.md). La sezione 5 è aggiornata.

Misure in Chromium su desktop (1440 px), tablet e telefono, e in stampa A4. «Prima» è la versione precedente a quell’intervento.

## 1. Inventario

| Slide | Cifre in alto | Comandi | Grafici e tabelle |
|---|---|---|---|
| 1. Struttura | Capitale, rendimento atteso, volatilità, Sharpe, limiti del mandato | 5 cursori dei pilastri, compensazione, capitale, peso di ogni strumento, pilastri o classi | Anello, tabella dei 24 strumenti |
| 2. Rischio | Rendimento annuo, volatilità storica, drawdown massimo, VaR a 1 settimana e a 1 anno | Periodo, valore o drawdown, ribilanciamento | Andamento contro MSCI World, capitale e rischio per pilastro |
| 3. Correlazioni | Media, tra azioni, azioni e resto, volatilità, somma dei rischi | Shock verso 1, coppia, strumenti o pilastri | Matrice 24 × 24, correlazione mobile |
| 4. Black-Litterman | Rendimento a posteriori, volatilità, Sharpe, tracking error, da scambiare | 8 view (attiva, rendimento, fiducia), τ, δ, prior, mandato, applica, ripristina | Rendimenti prior e posterior, pesi, tabella per strumento |
| 5. Monte Carlo | Mediana, P5, P95, VaR e CVaR, drawdown mediano, rischio di perdita | Modello, orizzonte, percorsi, gradi di libertà o blocco, versamento, ribilanciamento, seme | Ventaglio, istogramma, percentili, valori pubblicati |
| 6. Stress | Perdita, confronto, con e senza ribilanciamento, da scambiare | Crisi reali o shock ipotetici; settimane dopo; scenario, intensità, recupero, EUR/USD | Andamento, contributo per pilastro |
| 7. Black Swan | Diverse in ognuna delle 4 viste | Code reali: soglia, settimane tolte. 1.000 anni: soglia, forma. Flusso: scenario. Protezione: copertura, strike, volatilità implicita | Curva delle code, punti, diagramma di flusso, rendimento con put |
| Pannello «Dati» | – | Covarianza, costi, portafogli salvati | Dati, confronto con il report, serie, registro, tastiera |

Ogni slide ha anche un riquadro «Dettagli e formule», chiuso all'apertura.

## 2. Difetti e correzioni

| Dove | Difetto | Correzione |
|---|---|---|
| Tutte, in stampa | Grafici sovrapposti e tagliati, pagine quasi vuote, comandi stampati, dettagli persi | Dossier a fogli A4 fissi; Ctrl+P lo apre e lo stampa |
| Struttura | 13 strumenti su 24 nascosti dallo scorrimento | Tabella intera nel dossier (sullo schermo scorre ancora) |
| Struttura | La tesi sul limite del 6% restava scritta anche con pesi che lo superano | La frase cambia quando il limite è superato |
| Rischio | Sharpe storico con tasso 2,5%, ma 1,5% nel pannello | 1,5% ovunque, dichiarato |
| Correlazioni | Celle da 16 px, sotto i 24 consigliati; su telefono la matrice scorre di lato | Restano: i due menu scelgono la stessa coppia; matrice intera nel dossier |
| Black-Litterman | Ai valori iniziali i grafici dei pesi coincidono e su carta non dicono nulla | Dieci casi con una sola ipotesi cambiata |
| Monte Carlo | L'istogramma tagliava gli estremi senza dirlo | Taglio dichiarato e percorso peggiore indicato |
| Stress | «Correzione dell'AI»: puntini grandi quanto il grafico, illeggibile | Corretto alla radice, anche nella slide |
| Stress | Mancava il confronto con le perdite per crisi del report | Colonna «Report» nel dossier |
| Black Swan | 3 viste su 4 invisibili in stampa | Una pagina per vista |
| Grafici | Assi con tacche come 95, 190, 285 | Tacche tonde |
| Registro | Decimali con il punto e date in formato tecnico | Formato italiano |

Nessun testo HTML è sotto il contrasto 4,5:1. I testi dentro i grafici SVG non sono stati misurati automaticamente.

## 3. Efficienza

| Voce | Prima | Dopo |
|---|---|---|
| CSS, font esclusi | circa 78 KB | circa 39 KB, con in più gli stili del dossier |
| Font | 101 KB, 4 file | 66 KB, 2 file, solo alfabeto latino |
| File | 1,12 MB | 1,09 MB, con il dossier incluso |
| Cursore τ, tempo bloccato totale | 3,5 s | 0,8–1,1 s |
| Gradi di libertà del Monte Carlo | 1,9 s | 0–0,3 s |
| Shock di correlazione | 2,0 s | sotto la soglia misurata |

I tempi sono di 12 scatti consecutivi con processore rallentato 4 volte, e variano da una prova all'altra. Il ricalcolo di una simulazione resta intorno a 1,5 s: è lavoro in background, non blocca la pagina.

Come: grafici ridisegnati solo se i dati cambiano, ottimizzazione di Black-Litterman spostata nel worker, worker riusato, tre worker in parallelo per il dossier. I prezzi reali e la libreria dei grafici sono la parte maggiore del peso rimasto.

Gli `!important` rimasti servono: movimento ridotto e fogli in stampa.

## 4. Metodo

**Corretto.** Il Monte Carlo divideva il rendimento annuo per 52 e poi lo componeva: l'8,3% diventava circa 8,6%. Ora la media settimanale composta per 52 settimane dà esattamente l'8,3%. La mediana a 3 anni passa da 12,41 a 12,26 milioni, il rischio di perdita dal 18,2% al 19,5%.

**Limiti dichiarati nel dossier, non eliminabili:**

- Il prior di Black-Litterman è ricostruito, perché il report non lo pubblica: ritrovare i pesi originali è coerenza per costruzione, non una conferma.
- Il rendimento storico (28% l'anno) contiene il senno di poi: gli strumenti sono stati scelti conoscendo i risultati.
- Su più anni la Student-t settimanale tende alla normale: le code grasse si diluiscono. È un limite del modello.
- Il bootstrap può ripescare solo settimane già avvenute; volatilità, correlazioni e media sono costanti e note con certezza.
- La finestra comune parte da ottobre 2020: il crollo COVID è fuori dalla covarianza e compare solo negli stress test, senza Siemens Energy.
- Le perdite per crisi del report usano finestre non pubblicate: il confronto è indicativo.
- La put è prezzata con Black-Scholes, cioè con la curva a campana criticata altrove.
- Gli shock ipotetici, i costi e la volatilità implicita sono ipotesi. Imposte escluse.

## 5. Rifare il PDF

```sh
npm run build:giuria    # sorgenti in src/jury → UNICA.html, file unico
npm run check           # UNICA.html in un browser vero: cifre, comandi, console
npm run pdf             # UNICA.html → UNICA-dossier.pdf, con controlli
npm run pdf -- --autori "…" --corso "…" --docente "…" --data "…"
```

`npm run pdf` richiede Playwright, che non è una dipendenza del progetto. In alternativa: pulsante «PDF» nella pagina, poi «Salva in PDF». Questa strada usa i parametri impostati nelle slide.

Lo script si ferma con un errore se trova riquadri tagliati, sovrapposti o fuori dal foglio, grafici vuoti, valori non validi, avvertenza mancante, errori in console o un numero di pagine diverso dai fogli.
