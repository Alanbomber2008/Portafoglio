# Revisione del layout

Stato esaminato: `UNICA.html` del commit `4cfa354`, 24 dicembre 2026.

## 1. Metodo

Quattro agenti AI hanno esaminato la stessa copia congelata della pagina, in sola lettura e senza vedere il lavoro degli altri: un lettore alla prima visita, uno per layout e ridondanze, uno per la grafica, uno per la fluidità. Le segnalazioni sono state poi ricontrollate sulla pagina, prima di toccare il codice. I calcoli non sono cambiati.

Ne è uscita una regola sola per tutte le sezioni: **in alto a destra si sceglie che cosa guardare, a sinistra si cambiano le ipotesi, sotto si approfondisce.**

## 2. Che cosa hanno trovato e che cosa è cambiato

| Segnalazione | Intervento |
|---|---|
| **Comprensione** | |
| In Black-Litterman le view sembrano non fare nulla: 8,3% prima e dopo | La riga spiega che i pesi originali le contengono già e dice quanto si sposterebbe senza: il 35,2% del capitale |
| Senza view il portafoglio ottimo arriva al 17,1% di volatilità, oltre il limite, e nessuno avvisa | Avviso sempre in vista, con il motivo |
| «Caduta massima −13,3%» esclude il crollo COVID senza dirlo | «Caduta massima post-COVID», con il rimando allo Stress test |
| Le definizioni si leggono solo passando il mouse | Una spiegazione breve sotto ogni cifra; il cigno nero è definito nel titolo |
| Gli stessi modelli hanno due nomi | Un nome solo: code grasse, a campana, settimane reali |
| **Ridondanze** | |
| «Fonti e metodo» ripete la propria riga in 9 viste su 10 | Aprendola si trova solo ciò che la riga non dice |
| Due righe di Black-Litterman ripetono la vista, e una conta gli scambi due volte | Una riga sola, con i soli strumenti che si muovono |
| Alcuni comandi non hanno effetto: «Ordine» con i pilastri, «Differenze» con una sola configurazione | Compaiono solo quando servono |
| **Percorso** | |
| I comandi stanno in quattro posti diversi | A sinistra, nella stessa colonna; in presentazione restano solo i principali, in alto |
| In presentazione gli avvisi spariscono e ↑ ↓ raggiungono 22 viste su 27 | Avvisi in ogni vista; ↑ ↓ le raggiungono tutte, i tasti pagina dei telecomandi cambiano sezione |
| Lo Stress dimentica l'impostazione quando si cambia tipo; scegliere una caduta ne cancella l'elenco | Entrambi restano |
| Sul telefono, scorrere la pagina sopra un cursore cambia il portafoglio | Risponde solo il pomello |
| **Grafica** | |
| Capitale e rischio di un pilastro distano 741 px | Stanno uno accanto all'altro, a 39 px |
| Il disegno di Black-Litterman occupa il 9% della finestra | Il 19%, con un solo inchiostro invece dei colori dei pilastri |
| In presentazione gli assi perdono il nome e il testo resta da portatile | Assi sempre nominati; a 1920×1080 il testo passa da 22,7 a 27,7 px |
| Il punto più luminoso è il pulsante scelto | Contornato invece che pieno |

## 3. Misure

La stessa pagina prima e dopo, in Chromium.

| Finestra | Viste che chiedono di scorrere, su 10 | Spazio vuoto in basso |
|---|---|---|
| 1920×1080 | 0 → 0 | 150–422 → 39–237 px |
| 1440×900 | 1 → 0 | fino a 242 → fino a 57 px |
| 1440×760 | 6 → 1 | |
| 1280×720 | 9 → 2 | |
| 1366×650 | 10 → 3 | |

A 1440×900 il disegno principale è alto 508 px invece di 370 (mediana delle dieci viste).

Testi che si toccano o escono dal foglio, a undici larghezze da 320 a 1300 px e con tutte le righe aperte: da 16 combinazioni su 143 a nessuna. Testi che finiscono con una parola sola: da 16 su 702 a nessuno su 744.

| Fluidità | Prima | Dopo |
|---|---|---|
| Rischio, prima apertura: comparsa del titolo | 1.105 ms | 141 ms |
| Rischio, prima apertura: comparsa del grafico | 1.105 ms | 899 ms |
| Struttura, a ogni ritorno: comparsa dell'anello | 980 ms | 77 ms |
| Trascinare un peso: calcolo per ogni movimento | 75 ms | 57 ms |
| Monte Carlo sul telefono: salto all'arrivo del risultato | 201 px | al più 2 px |
| Black Swan sul telefono: spostamento del selettore quando si preme | 148 px | 0 |
| Righe tutte in vista appena aperte, 1440×900 | 7 su 30 | 29 su 29 |
| Righe tutte in vista appena aperte, 390×844 | 0 su 30 | 28 su 29 |

I tempi sono mediane con il processore rallentato quattro volte: servono a confrontare, non a prevedere quelli di un dispositivo reale. La riga che sul telefono resta fuori è una tabella più alta dello schermo.

## 4. Proposte scartate

- **Meno date sull'asse**: sparisce l'ultima, che è la più utile.
- **Preparare le sezioni mentre la pagina è ferma**: 1,1 s di calcolo in più e 3.198 elementi nella pagina invece di 890, per sezioni che forse nessuno apre.
- **Comandi in una striscia sotto il grafico**: a 1280×720 finiscono fuori dalla finestra.
- **Spazio riservato alla barra di scorrimento**: lascia una tacca chiara nella barra blu.

## 5. Difetti nati durante la revisione, corretti prima della consegna

| Difetto | Correzione |
|---|---|
| Oltre il 42% la scala dei pesi raddoppiava sotto il cursore: il valore saltava all'84,5% | La scala cambia solo quando si lascia il pomello |
| Black-Litterman per strumento: sul telefono l'ultima colonna usciva dal foglio; tra 1000 e 1100 px le due tabelle si toccavano | Colonne ridisegnate |
| Nel motore di Safari lo stesso disegno restava alto 151 px invece di 500 | Tolta la didascalia nascosta che lo causava |
| A 320 px alcuni nomi coprivano le cifre | I nomi vanno a capo |

Per i primi due e per l'ultimo `npm run check` ha ora un controllo: trascina davvero ogni cursore e misura, a undici larghezze e con tutte le righe aperte, che nessun testo tocchi un altro o esca dal foglio. Sulla pagina difettosa fallisce, su quella consegnata passa.

## 6. Limiti rimasti

- **Correlazioni** chiede ancora di scorrere nelle finestre più basse di circa 870 px: sotto quell'altezza i 24 nomi non si leggerebbero.
- La linea dorata «Obiettivo» ha poco contrasto sull'istogramma di Monte Carlo (1,8:1). Il valore è scritto anche in cifre.
- In «Se la fiducia fosse un'altra» Economia reale e AI di qualità sono difficili da distinguere per chi confonde i colori. I nomi compaiono passando sul grafico.
- Provato in Chromium, Firefox e WebKit su Linux. Safari su Mac e iPhone, e i dispositivi reali, non sono stati provati.
