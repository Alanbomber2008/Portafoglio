# Audit tecnico e quantitativo

Stato esaminato: commit `b32733a`, 24 dicembre 2026. L'audit è stato scritto prima di modificare il codice.
La colonna «Esito» è stata compilata dopo gli interventi.

## 1. Che cosa è stato esaminato

- **Codice**: `src/engine`, `src/analytics`, `src/simulations`, `src/optimization`, `src/jury`, `src/charts`, `src/utils`, `scripts`, `tests`, configurazioni di Vite e TypeScript, flusso di pubblicazione.
- **Dati**: `src/data/market.json`, 25 serie settimanali in euro, 368 settimane dal 6 dicembre 2019 al 18 dicembre 2026. Nessun buco dopo il primo prezzo; Siemens Energy manca per 43 settimane, prima della quotazione.
- **Interfaccia**: le sette sezioni a 1440, 834 e 390 px, la modalità presentazione, il dossier PDF.

## 2. Verifica indipendente delle formule

Ogni risultato del motore è stato ricalcolato in Python (NumPy, SciPy, scikit-learn) partendo dai prezzi grezzi, con formule diverse da quelle del sito dove esiste un'alternativa. `scripts/validate.py` rigenera i riferimenti e `tests/validation.test.ts` li confronta con il motore a ogni `npm test`.

| Area | Metodo alternativo usato | Scarto massimo |
|---|---|---|
| Covarianza ½ Ledoit-Wolf + ½ EWMA | `sklearn.covariance.LedoitWolf` sui rendimenti standardizzati | 5·10⁻¹⁶ |
| Contributi al rischio | derivata numerica di σ(w) | 2·10⁻¹¹ |
| VaR e CVaR parametrici, 95% e 99% | integrazione numerica della coda | 2·10⁻⁶ |
| Rendimento, volatilità, drawdown, VaR storici | simulazione dei pesi in forma vettoriale | 4·10⁻¹⁵ |
| Beta, tracking error, information ratio | regressione `scipy.stats.linregress` | 3·10⁻¹⁵ |
| Posterior Black-Litterman | forma «di precisione» con inverse esplicite | 2·10⁻¹⁴ |
| Pesi ottimi, con e senza mandato | SLSQP di SciPy | 1·10⁻⁷ |
| Crisi storiche, prima e dopo il ribilanciamento | ricerca esaustiva di massimo e minimo | 6·10⁻¹⁶ |
| Monte Carlo (tre modelli) | secondo simulatore indipendente, 20.000 percorsi | entro l'errore campionario |
| Media Monte Carlo | formula chiusa wᵀ(1+μ)ᵀ | entro l'errore campionario |
| Put Black-Scholes | integrale sotto la misura neutrale al rischio | 3·10⁻¹⁶ |

Le formule implementate sono quindi corrette. I problemi trovati sono di **definizione**, **coerenza tra moduli** e **presentazione**.

## 3. Errori e incoerenze quantitative

| # | Problema | Effetto misurato | Esito |
|---|---|---|---|
| Q1 | Sharpe e Sortino storici usavano il rendimento composto (28,0%), l'information ratio la media aritmetica | Sharpe 2,06 invece di 1,87; Sortino 3,40 invece di 3,09 | |
| Q2 | Con prezzi importati, Ledoit-Wolf era applicato ai rendimenti grezzi: il bersaglio è la varianza media | Titoli di Stato 1–3 anni al 7,6% di volatilità invece dell'1,4% | |
| Q3 | I prezzi importati aggiornavano solo la covarianza: storia, crisi, bootstrap e code restavano sui prezzi incorporati | Due basi diverse nello stesso schermo, senza avviso | |
| Q4 | Il «CVaR con protezione» era il rendimento protetto calcolato nel punto del CVaR, non la media della coda protetta | −21,0% invece di −19,2% (copertura 100%, strike 80%) | |
| Q5 | L'«anno atteso» con la put ignorava il valore atteso dell'opzione | 6,9% invece di 7,2% | |
| Q6 | La commissione annua entrava nel Monte Carlo ma non nella simulazione storica | Nessuno con la commissione iniziale (0%); incoerente appena cambia | |
| Q7 | La covarianza a posteriori di Black-Litterman non era calcolata | Con Σ + M la volatilità sale dal 14,1% al 14,3% | |
| Q8 | VaR storico settimanale accanto a VaR parametrico annuale | Due orizzonti e due metodi nella stessa riga: confronto fuorviante | |
| Q9 | «Da scambiare» somma acquisti e vendite senza dirlo | Il doppio della rotazione a una via usata da molti gestori | |
| Q10 | La curtosi osservata implica ν ≈ 7, il modello usa ν = 5 | Scelta prudente ma non dichiarata | |

### Un caso in cui i dati non dicono ciò che sembra

La correlazione media campionaria è 0,23 nelle settimane turbolente e 0,13 in quelle calme (volatilità di MSCI World nelle 13 settimane precedenti, soglia al 75° percentile). Sembra la prova che «nelle crisi tutto si muove insieme». In realtà, scegliere settimane con movimenti più ampi alza la correlazione misurata **anche se nulla cambia**: con le stesse relazioni di sempre ci si aspetterebbero 0,21 e 0,15 (Boyer, Gibson e Loretan 1999; Forbes e Rigobon 2002). L'aumento genuino è quindi di circa 0,02. Il sito deve mostrare entrambi i numeri.

## 4. Sezione per sezione

### 01 Struttura
- **Funziona**: pesi per pilastro e per strumento, limiti del mandato, filtro dalla ciambella.
- **Manca**: il rischio per pilastro è in un'altra slide; la concentrazione non compare; i limiti sono nascosti nei dettagli e senza margine residuo; la riga aperta di uno strumento dà solo un testo.
- **Gerarchia**: capitale ripetuto in KPI e controlli.

### 02 Rischio
- **Manca**: durata e recupero delle cadute, periodo a scelta, valore e drawdown insieme, metriche contro il benchmark (sono in una riga dei dettagli).
- **Fuorviante**: Q1 e Q8. Rendimento storico (28,0%) e atteso (8,3%) stanno nella stessa casella.

### 03 Correlazioni
- **Manca**: ordinamento per somiglianza, elenco delle coppie più legate, risposta alla domanda «quanto resta diversificato se le correlazioni salgono?».
- **Prestazioni**: ogni passaggio del mouse ridisegna 576 celle.
- **Colore**: il rosso delle correlazioni negative suggerisce una perdita.

### 04 Black-Litterman
- **Funziona**: view, fiducia, τ, δ, mandato, due prior.
- **Manca**: il percorso prior → view → fiducia → posterior → pesi non si vede; la sensibilità alla fiducia è solo nel PDF; Q7.
- **Gerarchia**: 16 cursori sempre aperti.
- **Prestazioni**: per ogni ottimizzazione si risolvono due problemi in più che non servono.

### 05 Monte Carlo
- **Manca**: valore atteso (media), probabilità di raggiungere un obiettivo, errore campionario, confronto tra i tre modelli, capitale modificabile dalla slide.
- **Fuorviante**: 14 percorsi singoli, scelti dal caso, attirano l'occhio più delle bande.

### 06 Stress
- **Manca**: cascata delle fonti di perdita, dettaglio per strumento nel grafico, shock personalizzato per fattori (oggi 16 cursori per gruppo), perdita da recuperare nelle crisi reali.

### 07 Black Swan
- **Manca**: Student-t accanto a normale e osservato, settimane estreme in tabella, peso delle settimane peggiori (c'è solo quello delle migliori), tasso della put.
- **Fuorviante**: Q4 e Q5. Il testo «oltre il 100% di copertura il crollo diventa guadagno: antifragilità» è sbagliato: è una scommessa a leva sul ribasso, che costa ogni anno.

### Trasversali
- I portafogli salvati si possono solo ricaricare: non c'è confronto, e non conservano view, simulazione e costi.
- «Torna all'originale» lascia attivi shock e cursori delle slide.
- La provenienza dei dati è solo nel pannello laterale.
- Verde e arancio-rosso dei pilastri si confondono con guadagni e perdite; per chi non distingue rosso e verde la distanza tra i due è la più bassa della tavolozza (ΔE 9,2).
- La versione in un solo file non permette di importare prezzi.
