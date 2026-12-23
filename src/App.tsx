import React from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { PersonaProvider } from './context/PersonaContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { useAuth } from './auth/AuthContext';
import { homePathFor } from './auth/home';
import { LoginPage } from './pages/LoginPage';
import { LauncherPage } from './pages/LauncherPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProfilePage } from './pages/ProfilePage';
import { AssetLibraryPage } from './pages/AssetLibraryPage';
import { DictionaryPage } from './pages/DictionaryPage';
import { TagStrategyPage } from './pages/TagStrategyPage';
import { ContentMdmPage } from './pages/ContentMdmPage';
import { UtmGeneratorPage } from './pages/UtmGeneratorPage';
import { HelpPage } from './pages/HelpPage';
import { TacticPage } from './pages/TacticPage';
import { BrandGate } from './components/common/BrandGate';
import { AgencyDashboard } from './components/dashboards/AgencyDashboard';
import { MarketerDashboard } from './components/dashboards/MarketerDashboard';
import { AnalyticsDashboard } from './components/dashboards/AnalyticsDashboard';
import { SuperAdminDashboard } from './components/dashboards/SuperAdminDashboard';
import { UserRole } from './types';
import { JourneyMetadataPage } from './pages/JourneyMetadataPage';
import { IvaPage, HvaPage } from './pages/IvaPage';
import { PlacementPage } from './pages/PlacementPage';
import { TacticStartPage } from './pages/TacticStartPage';
import { PayloadBuilderPage } from './pages/PayloadBuilderPage';
import { CreativesPage } from './pages/CreativesPage';

const RoleRoute: React.FC<{ roles: UserRole[]; children: React.ReactNode }> = ({ roles, children }) => (
  <ProtectedRoute roles={roles}>{children}</ProtectedRoute>
);

const RoleHomeRedirect: React.FC = () => {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user?.role)} replace />;
};

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <ProtectedRoute>
            <PersonaProvider>
              <Outlet />
              <BrandGate />
            </PersonaProvider>
          </ProtectedRoute>
        }
      >
        {/* Full-screen launcher — no shell */}
        <Route path="/" element={<LauncherPage />} />

        {/* Everything else lives inside the sidebar shell */}
        <Route element={<AppShell />}>
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/dictionary" element={<DictionaryPage />} />
          <Route
            path="/autotag"
            element={
              <RoleRoute roles={['agency', 'marketer', 'analytics']}>
                <IvaPage />
              </RoleRoute>
            }
          />
          <Route
            path="/tagging-strategy"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><TagStrategyPage /></RoleRoute>}
          />
          <Route
            path="/brand-strategy"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><TagStrategyPage variant="brand" /></RoleRoute>}
          />
          <Route
            path="/hva"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><HvaPage /></RoleRoute>}
          />
          <Route
            path="/content-metadata"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><JourneyMetadataPage /></RoleRoute>}
          />
          <Route
            path="/content-mdm"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><ContentMdmPage /></RoleRoute>}
          />
          <Route
            path="/utm"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><UtmGeneratorPage /></RoleRoute>}
          />
          <Route
            path="/help"
            element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><HelpPage /></RoleRoute>}
          />
          <Route path="/campaigns/new" element={<RoleRoute roles={['agency', 'marketer']}><AgencyDashboard /></RoleRoute>} />
          <Route path="/campaigns/:id/edit" element={<RoleRoute roles={['agency', 'marketer']}><AgencyDashboard /></RoleRoute>} />
          <Route path="/campaigns/:id/tactic" element={<RoleRoute roles={['agency', 'marketer']}><TacticPage /></RoleRoute>} />
          <Route path="/campaigns/:id/placement" element={<RoleRoute roles={['agency', 'marketer']}><PlacementPage /></RoleRoute>} />
          <Route path="/placements" element={<RoleRoute roles={['agency', 'marketer']}><PlacementPage /></RoleRoute>} />
          <Route path="/payload-builder" element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><PayloadBuilderPage /></RoleRoute>} />
          <Route path="/tactics/new" element={<RoleRoute roles={['agency', 'marketer']}><TacticStartPage /></RoleRoute>} />
          <Route path="/assets" element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><AssetLibraryPage /></RoleRoute>} />
          <Route path="/creatives" element={<RoleRoute roles={['agency', 'marketer', 'analytics']}><CreativesPage /></RoleRoute>} />
          <Route path="/campaigns" element={<Navigate to="/overview" replace />} />
          <Route path="/approvals" element={<RoleRoute roles={['marketer']}><MarketerDashboard /></RoleRoute>} />
          <Route path="/compliance" element={<RoleRoute roles={['analytics']}><AnalyticsDashboard /></RoleRoute>} />
          <Route path="/admin" element={<RoleRoute roles={['superadmin']}><SuperAdminDashboard /></RoleRoute>} />
          <Route path="*" element={<RoleHomeRedirect />} />
        </Route>
      </Route>

      <Route path="*" element={<RoleHomeRedirect />} />
    </Routes>
  );
}
