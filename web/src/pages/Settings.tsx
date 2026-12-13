// Réglages : agent du Mac, appareils, Home Assistant, Plex, calcul.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, useSettings, useStatus, type Device, type HaEntity, type Settings } from '@/lib/api';
import { ago, cx } from '@/lib/format';
import { PageHeader, Panel, ThemePicker } from '@/components/ui';
import { CATEGORIES, NONE_LABEL } from '@shared/apps';

const KINDS: [string, string][] = [['iphone', 'iPhone'], ['ipad', 'iPad'], ['mac', 'Mac'], ['console', 'Console'], ['tv', 'Télé'], ['plex', 'Plex'], ['autre', 'Autre']];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-xs text-faint">{hint}</span>}
    </label>
  );
}

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success('Copié'), () => toast.error('Copie impossible'));

function AgentPanel({ s }: { s: Settings }) {
  const qc = useQueryClient();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const cmd = `bash ~/Git/screen-time/agent/install.sh ${origin} ${s.agent_token}`;
  const rotate = async () => {
    if (!confirm('Changer le jeton ? L’agent du Mac devra être réinstallé avec le nouveau.')) return;
    await api('/api/settings/agent-token', 'POST', {});
    await qc.invalidateQueries({ queryKey: ['settings'] });
  };
  return (
    <Panel title="Agent du Mac" accent="var(--hud)">
      <div className="space-y-3 text-sm">
        <p className="text-muted">
          Le Mac lit le temps d’écran d’Apple (le sien, et celui de l’iPhone et de l’iPad synchronisés par iCloud) et l’envoie ici chaque heure.
          Dans le dépôt cloné sur le Mac, lance :
        </p>
        <div className="flex items-start gap-2">
          <code className="flex-1 break-all rounded-md border border-line bg-panel-2 px-3 py-2 font-mono text-[12px]">{cmd}</code>
          <button className="btn" onClick={() => copy(cmd)} aria-label="Copier la commande"><Copy size={14} /></button>
        </div>
        <p className="text-xs text-muted">
          Puis donne l’« Accès complet au disque » au programme indiqué par le script (Réglages Système › Confidentialité et sécurité).
          Journal de l’agent : <code className="font-mono">~/Library/Logs/screen-time-agent.log</code>.
        </p>
        {!s.agent_token_locked && <button className="btn" onClick={rotate}><RefreshCw size={14} />Changer le jeton</button>}
      </div>
    </Panel>
  );
}

function DevicesPanel({ devices }: { devices: Device[] }) {
  const qc = useQueryClient();
  const save = async (id: string, patch: Partial<Pick<Device, 'name' | 'kind'>> & { hidden?: boolean }) => {
    try { await api(`/api/devices/${encodeURIComponent(id)}`, 'PUT', patch); await qc.invalidateQueries(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Panel title="Appareils">
      {devices.length ? (
        <ul className="divide-y divide-line-soft">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <input defaultValue={d.name} onBlur={(e) => e.target.value.trim() && e.target.value !== d.name && save(d.id, { name: e.target.value.trim() })}
                className="!py-1 w-40" aria-label="Nom de l’appareil" />
              <select value={d.kind} onChange={(e) => save(d.id, { kind: e.target.value })} className="!py-1" aria-label="Type d’appareil">
                {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <span className="label !text-[9.5px]">{d.source === 'apple' ? `Apple ${d.model}` : d.source === 'ha' ? 'Home Assistant' : 'Plex'}</span>
              <span className="ml-auto text-xs text-muted">{d.last ? `données ${ago(d.last)}` : 'aucune donnée'}</span>
              <label className="flex items-center gap-1 text-xs text-muted">
                <input type="checkbox" className="!p-0" checked={!d.hidden} onChange={(e) => save(d.id, { hidden: !e.target.checked })} />compté
              </label>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">Les appareils apparaissent ici dès les premières données.</p>}
    </Panel>
  );
}

function HaEntities({ value, onChange, enabled }: { value: HaEntity[]; onChange: (v: HaEntity[]) => void; enabled: boolean }) {
  const { data: candidates } = useQuery({ queryKey: ['ha-entities'], queryFn: () => api<{ entity_id: string; name: string; state: string }[]>('/api/ha/entities'), enabled, retry: false });
  const [pick, setPick] = useState('');
  const set = (i: number, patch: Partial<HaEntity>) => onChange(value.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className="space-y-2">
      <span className="label">Entités suivies</span>
      {value.map((e, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input value={e.entity_id} onChange={(x) => set(i, { entity_id: x.target.value })} className="!py-1 w-72 font-mono text-[12px]" aria-label="Entité" />
          <input value={e.name} onChange={(x) => set(i, { name: x.target.value })} placeholder="Nom" className="!py-1 w-32" aria-label="Nom" />
          <select value={e.kind} onChange={(x) => set(i, { kind: x.target.value })} className="!py-1" aria-label="Type">
            {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={e.category ?? ''} onChange={(x) => set(i, { category: x.target.value || null })} className="!py-1" aria-label="Catégorie par défaut">
            {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            <option value="">{NONE_LABEL}</option>
          </select>
          <button type="button" className="btn !px-2" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Retirer"><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <select value={pick} onChange={(e) => setPick(e.target.value)} className="!py-1 max-w-80" aria-label="Entité à ajouter">
          <option value="">{candidates ? 'Ajouter une entité…' : enabled ? 'Chargement des entités…' : 'Enregistre d’abord l’adresse et le jeton'}</option>
          {candidates?.filter((c) => !value.some((v) => v.entity_id === c.entity_id)).map((c) => <option key={c.entity_id} value={c.entity_id}>{c.name} ({c.entity_id})</option>)}
        </select>
        <button type="button" className="btn" disabled={!pick} onClick={() => {
          const c = candidates?.find((x) => x.entity_id === pick);
          onChange([...value, { entity_id: pick, name: c?.name ?? '', kind: 'tv', category: 'divertissement' }]);
          setPick('');
        }}><Plus size={14} />Ajouter</button>
      </div>
      <p className="text-xs text-faint">Une entité compte comme écran allumé tant qu’elle n’est ni « off », ni « idle », ni « standby », ni indisponible. Le titre (jeu, programme) devient l’« app ».</p>
    </div>
  );
}

export function SettingsPage() {
  const { data: s } = useSettings();
  const { data: status } = useStatus();
  const qc = useQueryClient();
  const [f, setF] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s) setF(s); }, [s]);
  if (!f || !s) return <PageHeader title="Réglages" />;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setF({ ...f, [k]: v });
  const locked = (k: string) => s.locked.includes(k);

  const save = async () => {
    setBusy(true);
    try {
      const { ha_url, ha_token, ha_entities, plex_url, plex_token, plex_user, session_max_h, night_gap_h } = f;
      await api('/api/settings', 'PUT', { ha_url, ha_token, ha_entities, plex_url, plex_token, plex_user, session_max_h, night_gap_h });
      await qc.invalidateQueries();
      toast.success('Réglages enregistrés');
      if (ha_url && ha_token) api('/api/sync/home-assistant', 'POST', {}).then(() => qc.invalidateQueries(), (e) => toast.error((e as Error).message));
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const testPlex = async () => {
    try {
      const r = await api<{ server: string; watching: { user: string; title: string; player: string }[] }>('/api/test/plex', 'POST', { plex_url: f.plex_url, plex_token: f.plex_token });
      toast.success(`Plex « ${r.server} » OK${r.watching.length ? ` · en cours : ${r.watching.map((w) => `${w.user} (${w.title})`).join(', ')}` : ' · rien en lecture'}`);
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Réglages" right={<button className="btn btn-primary" onClick={save} disabled={busy}>Enregistrer</button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <AgentPanel s={s} />
        <DevicesPanel devices={status?.devices ?? []} />

        <Panel title="Home Assistant" className="lg:col-span-2">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Adresse"><input value={f.ha_url} disabled={locked('ha_url')} onChange={(e) => set('ha_url', e.target.value)} placeholder="http://192.168.1.10:8123" className="w-full" /></Field>
            <Field label="Jeton d’accès longue durée" hint="Profil › Sécurité › Jetons d’accès longue durée"><input value={f.ha_token} disabled={locked('ha_token')} onChange={(e) => set('ha_token', e.target.value)} type="password" className="w-full" /></Field>
          </div>
          <div className="mt-4"><HaEntities value={f.ha_entities} onChange={(v) => set('ha_entities', v)} enabled={s.configured.home_assistant} /></div>
        </Panel>

        <Panel title="Plex">
          <div className="space-y-3">
            <Field label="Adresse du serveur"><input value={f.plex_url} disabled={locked('plex_url')} onChange={(e) => set('plex_url', e.target.value)} placeholder="http://192.168.1.20:32400" className="w-full" /></Field>
            <Field label="Jeton Plex" hint="X-Plex-Token : dans Plex Web, « Obtenir des infos » sur un média › Afficher le XML, il est dans l’adresse."><input value={f.plex_token} disabled={locked('plex_token')} onChange={(e) => set('plex_token', e.target.value)} type="password" className="w-full" /></Field>
            <Field label="Utilisateur Plex suivi" hint="Nom du compte Plex ; vide = tous les comptes (le serveur est partagé)."><input value={f.plex_user} disabled={locked('plex_user')} onChange={(e) => set('plex_user', e.target.value)} className="w-full" /></Field>
            <button type="button" className="btn" onClick={testPlex} disabled={!f.plex_url}>Tester</button>
          </div>
        </Panel>

        <Panel title="Calcul">
          <div className="space-y-3">
            <Field label="Durée maximale d’une session (h)" hint="Une app restée au premier plan sans fin connue (appareil éteint, données manquantes) est coupée au-delà.">
              <input type="number" min={0.5} max={12} step={0.5} value={f.session_max_h} onChange={(e) => set('session_max_h', Number(e.target.value))} className="w-28" />
            </Field>
            <Field label="Nuit : coupure minimale (h)" hint="Trou sans écran, commencé entre 18 h et 6 h, qui compte comme la nuit.">
              <input type="number" min={1} max={10} step={0.5} value={f.night_gap_h} onChange={(e) => set('night_gap_h', Number(e.target.value))} className="w-28" />
            </Field>
            <div className="pt-1"><span className="label mb-1 block">Thème</span><ThemePicker /></div>
          </div>
        </Panel>

        <Panel title="Journal" className="lg:col-span-2">
          <ul className="space-y-1 text-xs">
            {(status?.logs ?? []).map((l, i) => (
              <li key={i} className="flex gap-3">
                <span className="num w-28 shrink-0 text-faint">{new Date(l.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <span className={cx('label w-28 shrink-0 !text-[9.5px]', !l.ok && '!text-bad')}>{l.source}</span>
                <span className={l.ok ? 'text-muted' : 'text-bad'}>{l.message}</span>
              </li>
            ))}
            {!status?.logs.length && <li className="text-muted">Rien pour l’instant.</li>}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
