import { Route, Routes } from 'react-router';
import { PlayStationPage, PlexPage } from '@/pages/Media';
import { Layout } from '@/components/Layout';
import { DayPage } from '@/pages/Day';
import { ControlPage } from '@/pages/Control';
import { TrendsPage } from '@/pages/Trends';
import { AppsPage } from '@/pages/Apps';
import { SettingsPage } from '@/pages/Settings';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ControlPage />} />
        <Route path="journee" element={<DayPage />} />
        <Route path="tendances" element={<TrendsPage />} />
        <Route path="plex" element={<PlexPage />} />
        <Route path="ps5" element={<PlayStationPage />} />
        <Route path="apps" element={<AppsPage />} />
        <Route path="reglages" element={<SettingsPage />} />
        <Route path="*" element={<div className="label">Page introuvable</div>} />
      </Route>
    </Routes>
  );
}
