import { References } from '../components/References';
import { KindTag, Notice, Page, Panel, Scroll, Swatch } from '../components/ui';
import { CRYPTO_TEST, DISCREPANCIES, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import { num, pct } from '../utils/format';

const TOPICS = [
  { id: 'thesis', label: 'Tesi e posizionamento' }, { id: 'macro', label: 'Macro' }, { id: 'themes', label: 'Temi e tendenze' }, { id: 'weak', label: 'Vulnerabilità' },
  { id: 'outlook', label: 'Prospettive' }, { id: 'method', label: 'Metodologia' }, { id: 'refs', label: 'Riferimenti esterni' },
] as const;

export function Research({ id }: { id?: string }) {
  const at = TOPICS.find((t) => t.id === id) ?? TOPICS[0];
  return (
    <Page title="Centro ricerche" lede="Il ragionamento dietro il portafoglio, dalla presentazione e dal report. Ciò che è stato aggiunto dopo è elencato a parte, con la data.">
      <div className="grid items-start gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
        <nav aria-label="Argomenti di ricerca" className="flex flex-wrap gap-x-1 gap-y-1 lg:sticky lg:top-28 lg:block">{TOPICS.map((t) => <a key={t.id} href={`#/research/${t.id}`} aria-current={t.id === at.id ? 'page' : undefined} className={`block border-l-2 px-3 py-1.5 no-underline ${t.id === at.id ? 'border-gold bg-paper font-medium' : 'border-transparent hover:bg-paper'}`}>{t.label}</a>)}</nav>
        <div className="grid gap-5">
          {at.id === 'thesis' && <>
            <Panel title="Tesi"><div className="prose">
              <blockquote lang="it" className="font-serif text-[1.2rem] leading-snug italic">«C’è una bugia che tutti raccontano durante i colloqui di finanza: far finta di sapere cosa succederà domani usando un grafico di ieri.»</blockquote>
              <p className="mt-3 text-muted">Dalla presentazione Resilient Growth.</p>
              <p>Il portafoglio parte da questa ammissione. Se l’estremo non si può prevedere, il lavoro è fare in modo che da solo non decida il risultato. Cinque pilastri dipendono da cose diverse che vanno bene, nessuna posizione domina e le regole per un giorno negativo sono state scritte in un giorno buono.</p>
              <p>È stato costruito dal Team Umani per il primo Italian Financial Hackathon al Talent Garden Milano, presentato l’11 dicembre 2026 e classificato terzo su 36.</p></div></Panel>
            <Panel title="Posizionamento"><table className="tbl"><thead><tr><th>Pilastro</th><th className="num">Capitale</th><th className="num">Rischio</th><th>In una riga</th></tr></thead><tbody>{PILLARS.map((x) => <tr key={x.id}><td><Swatch color={x.color} /><a href={`#/pillars/${x.id}`}>{x.name}</a></td><td className="num">{pct(x.weight)}</td><td className="num">{pct(x.riskShare)}</td><td>{x.tagline}</td></tr>)}</tbody></table>
              <ul className="bullets mt-4"><li>{pct(PUBLISHED.usdExposure)} del portafoglio in dollari, o {pct(PUBLISHED.usdExposureWithGold)} contando l’oro</li><li>NVIDIA è esclusa: il team si aspettava che restasse indietro del 3% rispetto agli altri titoli AI</li><li>Niente cripto e niente titoli di Stato nominali a lunga scadenza</li></ul></Panel>
          </>}
          {at.id === 'macro' && <>
            <Notice>Queste letture risalgono a dicembre 2026 e vengono dalla fonte. Non sono aggiornate.</Notice>
            <Panel title="Tassi d’interesse" kind="historical"><p className="max-w-[70ch]">L’intervallo della Federal Reserve era al 4–4,25%. Il team si aspettava tassi alti più a lungo: favorisce banche e assicurazioni e sconsiglia le obbligazioni lunghe.</p></Panel>
            <Panel title="Inflazione" kind="historical"><p className="max-w-[70ch]">L’inflazione dell’area euro era al 3,8%. La risposta è l’8% in obbligazioni indicizzate all’inflazione e il 7% in titoli di Stato a 1–3 anni, con un carry di circa il 2,6% e poco da perdere se i rendimenti salgono. Il fondo indicizzato copre tutte le scadenze, quindi reagisce ai tassi reali.</p></Panel>
            <Panel title="Energia, difesa e geopolitica" kind="assumed"><p className="max-w-[70ch]">Gli investimenti nell’elettricità e il riarmo europeo sostengono il pilastro dell’economia reale. TotalEnergies ed ExxonMobil servono a compensare in una crisi energetica. Negli altri casi il team si aspettava che restassero indietro.</p></Panel>
          </>}
          {at.id === 'themes' && <>
            <Panel title="Migrazione post-quantistica"><p className="max-w-[70ch]">Una scadenza normativa, più che una scommessa su quando arriverà la macchina. È la scelta attiva più grande del portafoglio. <a href="#/quantum">Apri il modulo</a></p></Panel>
            <Panel title="AI di qualità"><p className="max-w-[70ch]">Piattaforme, un produttore di chip e chi costruisce i suoi macchinari, a valutazioni tornate più basse. La bolla ipotetica del team costa al portafoglio il 19,8%. <a href="#/pillars/ai">Apri il pilastro</a></p></Panel>
            <Panel title="Elettrificazione e riarmo"><p className="max-w-[70ch]">Enel, Siemens Energy e Schneider Electric da una parte, Leonardo e Rheinmetall dall’altra, con il rame come materia prima comune. <a href="#/pillars/real">Apri il pilastro</a></p></Panel>
            <Panel title="Cripto, valutate e scartate" kind="estimated"><Scroll><table className="tbl"><thead><tr><th>Test pubblicato</th><th className="num">0% cripto</th><th className="num">Con cripto</th></tr></thead><tbody>{CRYPTO_TEST.map((r) => <tr key={r.metric}><td>{r.metric}</td><td className="num">{r.without}</td><td className="num">{r.with}</td></tr>)}</tbody></table></Scroll></Panel>
          </>}
          {at.id === 'weak' && <>
            <Panel title="Che cosa ammette lo stesso team"><ul className="bullets">
              <li>Distorsione da selezione: gli strumenti sono stati scelti sapendo chi aveva vinto dal 2020</li><li>{PUBLISHED.weeks} settimane di dati contengono un solo vero mercato ribassista, nel 2022</li><li>Un indice di Sharpe atteso di {num(PUBLISHED.sharpeExpected, 2)} contro {num(PUBLISHED.sharpeEqualWeightExpected, 2)} dell’equipesato è entro l’errore di stima</li><li>I costi di negoziazione e dei fondi sono esclusi, circa 0,2–0,3% l’anno</li><li>La verifica indipendente sulla piattaforma Witzard non è riuscita per mancanza di storia comune, quindi i risultati si basano sul motore del team</li><li>Il 15% del capitale in sicurezza post-quantistica diventa circa il 26% del rischio</li></ul></Panel>
            <Panel title="Incongruenze trovate nella fonte" note="Trovate costruendo questa piattaforma. I file originali non sono stati modificati."><dl className="grid gap-4">{DISCREPANCIES.map((d) => <div key={d.title}><dt className="font-medium">{d.title}</dt><dd className="max-w-[75ch]">{d.detail}</dd></div>)}</dl></Panel>
          </>}
          {at.id === 'outlook' && <>
            <Panel title="Le dieci view" kind="assumed" note="Dodici mesi da dicembre 2026. Una view relativa è una differenza tra due cose, non un rendimento.">
              <Scroll><table className="tbl"><thead><tr><th>Vista</th><th>Tipo</th><th className="num">Atteso</th><th className="num">Fiducia</th></tr></thead><tbody>{VIEWS.map((v) => <tr key={v.id}><td>{v.label}</td><td>{v.relative ? 'Relativa' : 'Assoluta'}</td><td className="num">{pct(v.q, 1, true)}</td><td className="num">{v.confidence}%</td></tr>)}</tbody></table></Scroll></Panel>
            <Panel title="Pilastro per pilastro">{PILLARS.map((x) => <div key={x.id} className="border-b border-line py-3 last:border-0"><h3 className="text-[1.08rem]"><Swatch color={x.color} />{x.name}</h3><p className="mt-1 max-w-[75ch]">{x.outlook}</p></div>)}</Panel>
            <Panel title="Dopo le imposte" kind="estimated" note="Dal report. Da verificare con un consulente fiscale."><table className="tbl"><tbody><tr><td>Prima di imposte e costi</td><td className="num">8,3%</td></tr><tr><td>Tramite una società italiana con la participation exemption</td><td className="num">7,5%</td></tr><tr><td>Lo stesso, dopo i costi</td><td className="num">circa 7,3%</td></tr><tr><td>Detenuto da una persona fisica</td><td className="num">6,2%</td></tr></tbody></table></Panel>
          </>}
          {at.id === 'method' && <>
            <Panel title="Come sono stati trovati i pesi originali"><ol className="list-decimal space-y-2 pl-5 [&>li]:max-w-[72ch]">
              <li>Partire dall’equilibrio di mercato: i rendimenti che giustificherebbero il portafoglio di riferimento, Π = δΣw + r, con δ {num(PUBLISHED.delta, 1)} e un tasso privo di rischio del {pct(PUBLISHED.riskFree)}.</li><li>Stimare la covarianza Σ per metà con Ledoit–Wolf e per metà con EWMA con λ 0,97, così le settimane recenti contano di più senza scartare il passato.</li><li>Aggiungere dieci view, ognuna con una fiducia tra 35% e 90%, usando Black-Litterman con τ {num(PUBLISHED.tau, 2)}.</li><li>Trovare i pesi migliori entro i limiti del mandato con un ottimizzatore numerico (SLSQP).</li><li>Verificare il risultato con la storia, due tipi di simulazione e scenari di stress.</li></ol></Panel>
            <Panel title="Perché non il Markowitz classico"><p className="max-w-[72ch]">Alimentato con i rendimenti medi dal 2020, un ottimizzatore media-varianza si riempie di ciò che è già salito, in un caso di oltre il 2.000%. Avrebbe presentato il passato come un piano.</p></Panel>
            <Panel title="Come calcola questa piattaforma" right={<KindTag kind="estimated" />}><p className="max-w-[72ch]">I prezzi originali non sono nella fonte, quindi la piattaforma ricostruisce ciò che può dai risultati pubblicati, e lo dichiara. <a href="#/data/methods">Leggi tutte le formule e le ipotesi</a>.</p></Panel>
          </>}
          {at.id === 'refs' && <Panel title="Riferimenti esterni aggiuntivi" note="Nessuno di questi faceva parte della presentazione originale."><References /></Panel>}
        </div>
      </div>
    </Page>
  );
}
