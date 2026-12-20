import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from './components/AppLayout.tsx';
import { ChatPage } from './pages/Chat.tsx';
import { HomePage } from './pages/Home.tsx';
import { LoginPage } from './pages/Login.tsx';
import { DocsPage } from './pages/Docs.tsx';
import { OverviewPage } from './pages/Overview.tsx';
import { PitchPage } from './pages/Pitch.tsx';
import { ReportPage } from './pages/Report.tsx';
import { AccountPage } from './pages/Account.tsx';
import { SharePage } from './pages/Share.tsx';
import { ReportsPage } from './pages/Reports.tsx';
import { ReportViewPage } from './pages/ReportView.tsx';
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
        <Route path="/home" element={<HomePage />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/chat/:threadId" element={<ChatPage />} />
        <Route path="/filings" element={<FilingsPage />} />
        <Route path="/filings/:documentId" element={<FilingsPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reports/:id" element={<ReportViewPage />} />
      </Route>

      {/* Printable, so it renders outside AppLayout — the rail and header are chrome a
          report should not carry onto paper. It still needs a session, which it gets by
          way of the API refusing without one. */}
      <Route path="/report/:threadId/:index" element={<ReportPage />} />

      {/* Public, and the only page that shows owned content with no session. The
          passcode is the credential; see routes/reports.ts. */}
      <Route path="/share/:shareId" element={<SharePage />} />

      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}
