// Apps : classer chaque app dans une catégorie, la renommer.
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Pencil, Search } from 'lucide-react';
import { api, catOf, useApps, type App } from '@/lib/api';
import { cx, dur } from '@/lib/format';
import { Empty, PageHeader, Panel } from '@/components/ui';
import { CATEGORIES, NONE_LABEL } from '@shared/apps';

const OPTIONS = [...Object.entries(CATEGORIES).map(([key, v]) => ({ key, label: v.label })), { key: '', label: NONE_LABEL }];

function AppRow({ a, onSave }: { a: App; onSave: (patch: { name?: string; category?: string | null }) => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(a.name);
  const c = a.category === 'ignore' ? { color: 'var(--faint)' } : catOf(a.category);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c.color }} />
      {edit ? (
        <form className="flex items-center gap-1" onSubmit={async (e) => { e.preventDefault(); await onSave({ name }); setEdit(false); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} className="!py-1 text-sm" autoFocus aria-label="Nom de l’app" />
          <button className="btn !px-2" aria-label="Enregistrer le nom"><Check size={14} /></button>
        </form>
      ) : (
        <button type="button" className="group flex min-w-0 items-center gap-1.5 text-left text-sm" onClick={() => setEdit(true)} title="Renommer">
          <span className="truncate">{a.name}</span>
          <Pencil size={12} className="shrink-0 text-faint opacity-0 group-hover:opacity-100" />
        </button>
      )}
      <span className="hidden truncate font-mono text-[11px] text-faint lg:inline">{a.key}</span>
      <span className="num ml-auto text-sm text-muted">{a.ms ? dur(a.ms) : '—'}</span>
      <select value={a.category ?? ''} onChange={(e) => onSave({ category: e.target.value || null })}
        className={cx('!py-1 text-sm', !a.category && 'border-warn/50')} aria-label={`Catégorie de ${a.name}`}>
        {OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </li>
  );
}

export function AppsPage() {
  const [days] = useState(30);
  const { data, isLoading } = useApps(days);
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [onlyNone, setOnlyNone] = useState(false);
  const list = useMemo(() => (data ?? []).filter((a) =>
    (!onlyNone || !a.category) && (!q || `${a.name} ${a.key}`.toLowerCase().includes(q.toLowerCase()))), [data, q, onlyNone]);
  const none = (data ?? []).filter((a) => !a.category && a.ms > 0).length;

  const save = async (key: string, patch: { name?: string; category?: string | null }) => {
    try {
      await api(`/api/apps/${encodeURIComponent(key)}`, 'PUT', patch);
      await qc.invalidateQueries();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Apps" kicker="catégories" />
      <p className="max-w-3xl text-sm text-muted">
        Classe chaque app (ou jeu PlayStation, ou Plex) dans une catégorie : c’est ce qui donne les parts « travail, jeu, divertissement… ».
        « Ignoré » retire l’app du temps d’écran (par exemple un lecteur de musique laissé en fond).
      </p>
      <Panel title={`Temps sur ${days} jours`} right={
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={onlyNone} onChange={(e) => setOnlyNone(e.target.checked)} className="!p-0" />non classées ({none})</label>
          <div className="relative"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher" className="!py-1 !pl-8 text-sm" /></div>
        </div>}>
        {list.length ? (
          <ul className="divide-y divide-line-soft">
            {list.map((a) => <AppRow key={a.key} a={a} onSave={(p) => save(a.key, p)} />)}
          </ul>
        ) : <Empty>{isLoading ? 'Chargement…' : 'Aucune app.'}</Empty>}
      </Panel>
    </div>
  );
}
