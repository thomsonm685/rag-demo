import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from './components/AppLayout.tsx';
import { ChatPage } from './pages/Chat.tsx';
import { LoginPage } from './pages/Login.tsx';
import { DocsPage } from './pages/Docs.tsx';
import { OverviewPage } from './pages/Overview.tsx';
import { PitchPage } from './pages/Pitch.tsx';
import { FilingsPage } from './pages/Filings.tsx';

export default function App() {
  return (
    <Routes>
      {/* Public, so it can be sent to someone who has no account. */}
      <Route path="/overview" element={<OverviewPage />} />
      <Route path="/docs" element={<DocsPage />} />
      <Route path="/pitch" element={<PitchPage />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Everything inside AppLayout requires a session. */}
      <Route element={<AppLayout />}>
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/chat/:threadId" element={<ChatPage />} />
        <Route path="/filings" element={<FilingsPage />} />
        <Route path="/filings/:documentId" element={<FilingsPage />} />
      </Route>

      <Route path="/" element={<Navigate to="/chat" replace />} />
      <Route path="*" element={<Navigate to="/chat" replace />} />
    </Routes>
  );
}
