import { Route, Routes } from 'react-router';
import { Layout } from '@/components/Layout';
import { DayPage } from '@/pages/Day';
import { TrendsPage } from '@/pages/Trends';
import { AppsPage } from '@/pages/Apps';
import { SettingsPage } from '@/pages/Settings';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DayPage />} />
        <Route path="tendances" element={<TrendsPage />} />
        <Route path="apps" element={<AppsPage />} />
        <Route path="reglages" element={<SettingsPage />} />
        <Route path="*" element={<div className="label">Page introuvable</div>} />
      </Route>
    </Routes>
  );
}
