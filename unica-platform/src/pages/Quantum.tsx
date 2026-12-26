import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { References } from '../components/References';
import { KindTag, Metric, Notice, Page, Panel, Scroll } from '../components/ui';
import { CRYPTO_TEST, HOLDINGS, PILLAR, PUBLISHED } from '../data/portfolio';
import { eurM, frac, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';

const EXPOSURE: Record<string, { tech: string; part: string }> = {
  thales: { tech: 'Moduli di sicurezza hardware Luna 8 con supporto post-quantistico, e coautrice dello schema di firma Falcon.', part: 'Legame diretto di prodotto, in un gruppo che è soprattutto difesa' },
  cloudflare: { tech: 'Cifratura di rete su scala globale, dove il modo di scambiare le chiavi deve cambiare.', part: 'Infrastruttura che deve migrare' },
  'palo-alto': { tech: 'Una piattaforma per la sicurezza di rete: lo strato che ispeziona e protegge il traffico cifrato.', part: 'Indiretta, attraverso i budget per la sicurezza' },
  crowdstrike: { tech: 'Sicurezza dei dispositivi: sono una delle tre cose che devono migrare.', part: 'Indiretta, attraverso i budget per la sicurezza' },
};

export function Quantum() {
  const p = usePortfolio();
  const pil = PILLAR.pqs;
  return (
    <Page title="Sicurezza post-quantistica" lede="Un computer quantistico abbastanza grande violerebbe la crittografia a chiave pubblica che oggi protegge gran parte dei dati. Sostituirla è un lavoro lungo, obbligatorio e già iniziato.">
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="La minaccia" kind="assumed"><p>I sistemi a chiave pubblica come RSA e le curve ellittiche si basano su problemi che un grande computer quantistico potrebbe risolvere. Nessuno sa quando esisterà una macchina simile.</p><p className="mt-2">I dati rubati oggi possono essere conservati e decifrati più avanti: le informazioni che devono durare a lungo sono già esposte.</p></Panel>
        <Panel title="La risposta" kind="historical"><p>La crittografia post-quantistica usa una matematica che, per quanto si sa, i computer quantistici non violano. Funziona su hardware comune.</p><p className="mt-2">I primi standard sono definitivi: ML-KEM per scambiare le chiavi, ML-DSA e SLH-DSA per le firme. Vedi i riferimenti più sotto.</p></Panel>
        <Panel title="Il lavoro" kind="assumed"><p>La migrazione tocca chiavi, certificati e dispositivi. Un’organizzazione deve trovare dove usa crittografia vulnerabile prima di poterla sostituire.</p><p className="mt-2">Per questo è lenta, e le scadenze non dipendono da quando arriverà un computer quantistico. È il cuore della tesi.</p></Panel>
      </div>

      <Panel title="Cronologia" note="Le voci indicate come “presentazione” vengono dalla presentazione originale. Le altre sono aggiunte e collegate nei riferimenti più sotto.">
        <ol className="border-l-2 border-navy pl-5">{([
          ['Set 2022', 'La NSA pubblica CNSA 2.0, con un calendario fino al 2035.', 0], ['Ago 2024', 'Il NIST completa i suoi primi tre standard post-quantistici.', 0], ['Mar 2025', 'Il NIST sceglie HQC come riserva basata su una matematica diversa.', 0], ['Giu 2025', 'L’UE pubblica una tabella di marcia coordinata.', 0],
          ['2 dic 2026', 'La NSA chiede ai sistemi di sicurezza nazionale di accelerare la migrazione. Bitcoin perde il 27% in quattro giorni.', 1], ['3 dic 2026', 'Palo Alto Networks, CrowdStrike e Cloudflare salgono del 10–17%.', 1],
          ['Fine 2026', 'Gli Stati membri dell’UE dovrebbero aver iniziato.', 0], ['Fine 2030', 'Le infrastrutture critiche dell’UE dovrebbero aver completato il passaggio.', 0], ['2035', 'Termine previsto nei piani di USA e UE.', 0],
        ] as [string, string, number][]).map(([d, t, deck]) => <li key={d + t} className="relative grid gap-x-6 py-1.5 before:absolute before:top-[0.95rem] before:-left-[1.62rem] before:size-2 before:rounded-full before:bg-navy sm:grid-cols-[110px_minmax(0,1fr)]"><span className="font-medium">{d}</span><span>{t} {deck ? <span className="text-muted">(presentazione)</span> : null}</span></li>)}</ol>
      </Panel>

      <Gate p={p}>{(a, m) => {
        const mem = HOLDINGS.map((h, i) => ({ h, i })).filter(({ h }) => h.pillar === 'pqs');
        const w = mem.reduce((s, { h }) => s + p.weights[h.id], 0), r = mem.reduce((s, { i }) => s + a.risk.share[i], 0);
        return (
          <>
            <Panel title="Esposizione tecnologica" kind="assumed" note="Quanto ogni società è vicina alla migrazione. È una lettura qualitativa della fonte e non dice nulla su un possibile rialzo delle azioni. La piattaforma non ha dati di fatturato separati per i prodotti post-quantistici.">
              <Scroll><table className="tbl"><thead><tr><th>Titolo</th><th>Ruolo nella migrazione</th><th>Tipo di esposizione</th></tr></thead><tbody>{mem.map(({ h }) => <tr key={h.id}><td className="whitespace-nowrap"><a href={`#/holdings/${h.id}`}>{h.name}</a></td><td className="min-w-[250px]">{EXPOSURE[h.id].tech}</td><td className="min-w-[170px]">{EXPOSURE[h.id].part}</td></tr>)}</tbody></table></Scroll>
            </Panel>
            <Panel title="Esposizione finanziaria" kind={p.asPublished ? 'estimated' : 'hypothetical'} note="Thales ha una propria quota di rischio pubblicata, quindi la sua volatilità è calibrata a parte. I tre titoli USA condividono un solo valore calibrato.">
              <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[320px_minmax(0,1fr)]">
                <div><Metric label="Quota di capitale" value={pct(w)} kind={p.modified ? 'hypothetical' : 'actual'} source="deck" method={`Somma dei quattro pesi, ${eurM((p.capital * w) / 100)}.`} /><Metric label="Quota di rischio" value={frac(r)} kind="estimated" source="platform" method={`Scomposizione di Eulero con il modello in uso. Il report pubblica ${pct(pil.riskShare)}.`} /><Metric label="Rischio per unità di capitale" value={w > 0 ? `${num((r * 100) / w)}×` : '–'} kind="estimated" source="platform" method="Quota di rischio ÷ quota di capitale. Sopra 1 il pilastro usa più rischio che denaro." /></div>
                <Bars vertical label="Capitale e rischio per titolo" labelWidth={140} data={mem.map(({ h, i }) => ({ name: h.name, c: p.weights[h.id], r: a.risk.share[i] * 100 }))} series={[{ key: 'c', name: 'Quota di capitale', color: INK.navy }, { key: 'r', name: 'Quota di rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
              </div>
              <Scroll className="mt-4"><table className="tbl"><thead><tr><th>Titolo</th><th className="num">Peso</th><th className="num">Capitale</th><th className="num">Rendimento implicito</th><th className="num">Volatilità usata</th><th className="num">Quota di rischio</th></tr></thead><tbody>{mem.map(({ h, i }) => <tr key={h.id}><td>{h.name}</td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(m.mu[i])}</td><td className="num">{frac(m.vols[i])}</td><td className="num">{frac(a.risk.share[i])}</td></tr>)}</tbody></table></Scroll>
            </Panel>
          </>);
      }}</Gate>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Opportunità" kind="assumed"><ul className="bullets">{pil.drivers.map((x) => <li key={x}>{x}</li>)}<li>La view del team: 4% in più delle azioni in 12 mesi, con fiducia del 50%</li></ul></Panel>
        <Panel title="Rischi" kind="assumed"><ul className="bullets">{pil.risks.map((x) => <li key={x}>{x}</li>)}<li>Avere ragione sulla tecnologia non significa ottenere un rendimento: conta il prezzo pagato</li></ul></Panel>
      </div>

      <Panel title="Perché non ci sono cripto" right={<KindTag kind="estimated" />} note="Le due versioni sono entro l’errore di stima. Nel 68% delle storie ricampionate la versione con cripto aveva l’indice di Sharpe più alto, grazie al 2020–21. La scelta si basa sulla coerenza con la tesi, e la fonte lo dice.">
        <div className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
          <div className="prose"><p>Le blockchain dipendono dalle firme che un computer quantistico violerebbe, e per cambiarle deve accordarsi un’intera rete. Tenere insieme il problema e la sua soluzione contraddirebbe la tesi.</p><p>La correlazione di Bitcoin con il portafoglio era 0,28 in tempi normali e 0,54 sotto stress: aiutava meno proprio quando serviva di più.</p><p>Regola scritta: fino al 2% potrebbe rientrare solo se BIP-360 o un equivalente è attivo e se il test di Sharpe è superato. Viene rivista ogni trimestre.</p></div>
          <Scroll><table className="tbl"><thead><tr><th>Test pubblicato</th><th className="num">0% cripto</th><th className="num">Con cripto</th></tr></thead><tbody>{CRYPTO_TEST.map((r) => <tr key={r.metric}><td>{r.metric}</td><td className="num font-medium">{r.without}</td><td className="num">{r.with}</td></tr>)}</tbody></table></Scroll>
        </div>
      </Panel>
      <Notice>L’indice di Sharpe atteso del portafoglio è {num(PUBLISHED.sharpeExpected)}. L’equipesato arriva a {num(PUBLISHED.sharpeEqualWeightExpected)}. Il pilastro post-quantistico è una convinzione, non qualcosa che i numeri dimostrano.</Notice>
      <Panel title="Riferimenti aggiuntivi" note="Aggiunti per questa piattaforma. Non facevano parte della presentazione originale."><References /></Panel>
    </Page>
  );
}
