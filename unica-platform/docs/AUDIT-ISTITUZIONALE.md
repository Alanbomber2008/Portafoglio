# Audit tecnico e quantitativo

Stato esaminato: commit `b32733a`. Le sezioni da 1 a 4 sono state scritte il 24 dicembre 2026, prima di modificare il codice.
La colonna «Esito» e le sezioni da 5 a 7 sono state aggiunte dopo gli interventi.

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
| Q1 | Sharpe e Sortino storici usavano il rendimento composto (28,0%), l'information ratio la media aritmetica | Sharpe 2,06 invece di 1,87; Sortino 3,40 invece di 3,09 | Corretto: media aritmetica in tutti e tre, 1,87 e 3,09. Il rendimento composto resta, mostrato da solo |
| Q2 | Con prezzi importati, Ledoit-Wolf era applicato ai rendimenti grezzi: il bersaglio è la varianza media | Titoli di Stato 1–3 anni al 7,6% di volatilità invece dell'1,4% | Corretto: anche i prezzi importati sono standardizzati prima della stima |
| Q3 | I prezzi importati aggiornavano solo la covarianza: storia, crisi, bootstrap e code restavano sui prezzi incorporati | Due basi diverse nello stesso schermo, senza avviso | Corretto: il file importato sostituisce i prezzi in ogni sezione e nel PDF; la base attiva è scritta sotto i grafici |
| Q4 | Il «CVaR con protezione» era il rendimento protetto calcolato nel punto del CVaR, non la media della coda protetta | −21,0% invece di −19,1% (copertura 100%, strike 80%) | Corretto: l'intera distribuzione attraversa la put e viene riordinata |
| Q5 | L'«anno atteso» con la put ignorava il valore atteso dell'opzione | 6,9% invece di 7,2% | Corretto: stesso metodo di Q4 |
| Q6 | La commissione annua entrava nel Monte Carlo ma non nella simulazione storica | Nessuno con la commissione iniziale (0%); incoerente appena cambia | Corretto: stessa commissione settimanale nella storia e nella simulazione |
| Q7 | La covarianza a posteriori di Black-Litterman non era calcolata | Con Σ + M la volatilità sale dal 14,1% al 14,3% | Aggiunto come scelta tra i parametri; spento all'inizio, perché il report usa Σ |
| Q8 | VaR storico settimanale accanto a VaR parametrico annuale | Due orizzonti e due metodi nella stessa riga: confronto fuorviante | Corretto: una tabella con una riga per orizzonte e metodo, VaR e CVaR al 95% e al 99% |
| Q9 | «Da scambiare» somma acquisti e vendite senza dirlo | Il doppio della rotazione a una via usata da molti gestori | Corretto: «Rotazione» è a una via; dove si sommano acquisti e vendite è scritto |
| Q10 | La curtosi osservata implica ν ≈ 7, il modello usa ν = 5 | Scelta prudente ma non dichiarata | Dichiarato accanto al modello e nel dossier; i gradi di libertà si possono cambiare |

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

## 5. Che cosa è cambiato

| Sezione | Domanda della vista principale | Nelle righe che si aprono |
|---|---|---|
| 01 Struttura | Dove va il capitale e dove nasce il rischio? Per pilastri, classi o strumenti, con i pesi modificabili dalla barra | Limiti del mandato con il margine. Concentrazione: primi cinque strumenti e posizioni equivalenti |
| 02 Rischio | Come è andato, e quanto è sceso dai massimi? Valore e drawdown sullo stesso asse dei tempi. Periodo da pulsanti, date o trascinando sul grafico: tutte le misure si ricalcolano | VaR e CVaR per orizzonte e metodo. Confronto con MSCI World e tra storico e atteso. Cadute peggiori con minimo, recupero e settimane |
| 03 Correlazioni | Quanto resta diversificato quando le correlazioni salgono? Matrice con shock, settimane calme e turbolente, ordine per somiglianza | Volatilità al crescere dello shock e punto in cui supera il 16%. Coppie più legate. Due strumenti nel tempo |
| 04 Black-Litterman | Come le view diventano pesi? Prior, view, fiducia, posterior e portafoglio in una catena di cinque passaggi | Effetto su rendimento, rischio, rotazione e costo, con gli strumenti da scambiare. Pesi al variare della fiducia, di una view o di tutte |
| 05 Monte Carlo | Dove può arrivare il capitale? Bande da P5 a P95, niente percorsi singoli. Mediana, valore atteso e obiettivo con errore campionario | Distribuzione finale. Tre modelli con lo stesso seme. Confronto con il report. CSV con i parametri del calcolo |
| 06 Stress | Da dove viene la perdita? Cascata per pilastro e strumento, su crisi reali, scenari ipotetici o shock su misura con otto fattori | Con e senza ribilanciamento. Prezzo ed effetto di ogni strumento |
| 07 Black Swan | Quanto sono probabili le settimane estreme? Osservate, curva a campana e Student-t insieme. Poi mille anni simulati, eventi e protezione | Settimane migliori e peggiori e il loro peso. Frequenza degli anni estremi. Con e senza put, tenuta separata dal portafoglio |

**Interfaccia più semplice, stesse funzioni.** Ogni sezione mostra tre cifre, o i cinque passaggi di Black-Litterman, e una sola vista. Il resto sta in righe che dicono già la risposta in una frase e si aprono su tabella, grafico o formula. Gli avvisi che cambiano la lettura delle cifre restano sempre in vista. Un confronto di tutti i comandi, i grafici e le misure raggiungibili prima e dopo ha trovato una sola cosa in meno: la legenda cliccabile dei due grafici a barre di Black-Litterman, diventati una tabella che mostra sempre entrambi i valori.

| A prima vista, 1440×900 | Cifre | Grafici | Tabelle | Parole | Altezza in schermate |
|---|---|---|---|---|---|
| Struttura | 5 → 3 | 1 → 1 | 1 → 0 | 488 → 156 | 1,00 → 1,00 |
| Rischio | 5 → 3 | 2 → 2 | 3 → 0 | 362 → 196 | 1,22 → 1,00 |
| Correlazioni | 5 → 3 | 3 → 1 | 0 → 0 | 359 → 189 | 1,24 → 1,00 |
| Black-Litterman | 5 → 5 | 3 → 1 | 2 → 0 | 380 → 224 | 1,34 → 1,00 |
| Monte Carlo | 6 → 3 | 2 → 1 | 3 → 0 | 377 → 186 | 1,30 → 1,00 |
| Stress | 6 → 3 | 1 → 1 | 1 → 0 | 240 → 168 | 1,00 → 1,00 |
| Black Swan | 5 → 3 | 2 → 1 | 2 → 0 | 334 → 173 | 1,13 → 1,00 |

«Prima» è la versione già corretta nei calcoli, `561b54e`. «Dopo» comprende la [revisione del layout](AUDIT-LAYOUT.md).

**Sistema unico.** Pesi, ipotesi, view, prezzi e shock stanno in un solo stato: una modifica arriva a tutte le sezioni e al PDF. «Scenari» salva configurazioni complete e le confronta su rendimento, volatilità, Sharpe, VaR, CVaR, stress, quota di rischio, concentrazione e limiti. «Ripristina» riporta tutto all'inizio e si può annullare.

**Trasparenza.** Ogni grafico è etichettato come storico, stimato, ipotizzato, simulato o ipotetico. Sotto ogni sezione ci sono fonte, date, metodo e avvertenze.

**Presentazione.** Una vista alla volta, a tutto schermo, da 1024×768 a 1920×1080. ← → cambiano sezione, ↑ ↓ cambiano vista.

**Prestazioni.** Le simulazioni si dividono tra più processi, con risultati identici bit per bit a quelli di un calcolo unico.

| Monte Carlo | Prima | Dopo |
|---|---|---|
| 3 anni, 5.000 percorsi | 2,1 s | 1,1 s |
| 3 anni, 20.000 percorsi | 9,2 s | 2,5 s |
| 10 anni, 20.000 percorsi | 31,2 s | 8,1 s |

Tempi in Chromium su una macchina con 4 processori.

**Scelte dichiarate.**
- Il diagramma «Eventi» del Black Swan usa gli stessi shock ipotetici dello Stress: resta perché mostra quanto ciascuno sarebbe raro per i due modelli.
- Il rosso e il verde indicano solo perdite e guadagni. I pilastri hanno una tavolozza nuova, leggibile anche da chi non distingue rosso e verde.

## 6. Controlli

| Comando | Che cosa verifica | Esito |
|---|---|---|
| `npm test` | 134 prove su motore, casi limite e confronto con il ricalcolo in Python | tutte superate |
| `npm run validate` | Rigenera i riferimenti dai prezzi grezzi | invariati |
| `npm run check` | 913 controlli in Chromium, 902 in Firefox, dove il tocco non si può simulare: cifre uguali al ricalcolo, comandi, ogni cursore trascinato, importazione, valori estremi, dati salvati rovinati, presentazione, telefono, console. Anche la semplicità: al più tre cifre, una vista, il resto chiuso, nessun testo che ne tocca un altro | tutti superati |
| `npm run pdf` | 22 fogli senza tagli, sovrapposizioni o grafici vuoti | superato |
| `npm run build:giuria` | Due build consecutive danno lo stesso file, byte per byte | superato |

Misurati a parte:

- **WebKit**, il motore di Safari: stesse parole e stesse cifre di Chromium in ogni vista, aperta e in presentazione, e dimensioni uguali entro 12 px. Qui il menu delle sezioni era illeggibile, bianco su chiaro: corretto.
- **Accessibilità**: contrasto dei testi almeno 4,5:1, compresi quelli nei grafici; ogni comando ha un nome per i lettori di schermo e misura almeno 24 px, tranne le celle della matrice e i nomi nel diagramma degli eventi.
- **Senza prezzi**: le parti storiche si spengono e lo dicono.

## 7. Limiti rimasti

- **Senno di poi.** Gli strumenti sono stati scelti conoscendo i risultati: il 28% annuo storico non è una previsione.
- **Rendimenti attesi.** Vengono dall'8,3% del report, non dai prezzi. Il prior di Black-Litterman non è pubblicato: è ricostruito, quindi ritrovare i pesi originali è coerenza, non conferma.
- **Storia comune dal 2 ottobre 2020**, quando si quota Siemens Energy. Il crollo COVID si vede solo negli stress, senza quel titolo.
- **Code.** 324 settimane sono poche: una sola osservazione spiega il 30% della curtosi. Su più anni la Student-t settimanale si avvicina alla normale.
- **Ribilanciare al minimo** è possibile solo a posteriori. Dopo uno shock ipotetico conviene per costruzione, perché ogni prezzo recupera la stessa quota.
- **Shock su misura.** I fattori si sovrappongono: sommarne molti conta due volte una parte del danno.
- **Put.** Prezzo di Black-Scholes, con una sola volatilità per ogni strike: sul mercato costerebbe di solito di più.
- **Argento, rame e Alphabet** usano sostituti dichiarati, perché il report non indica il prodotto o la classe.
- **Browser.** Provato in Chromium, Firefox e WebKit su Linux. Safari su Mac e iPhone non è stato provato.
