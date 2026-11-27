import { lazy, Suspense, useEffect } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { Toaster } from "sonner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppShell } from "@/components/layout/AppShell";
import { RequireAuth, RequireRole } from "@/components/layout/RequireAuth";
import { PageLoader } from "@/components/ui/feedback";
import { ActiveOrgProvider } from "@/hooks/useOrg";
import { AuthProvider } from "@/hooks/useAuth";
import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import NotFound from "@/pages/NotFound";

const NoOrganization = lazy(() => import("@/pages/NoOrganization"));
const Profile = lazy(() => import("@/pages/Profile"));
const CustomerPortal = lazy(() => import("@/pages/customer/CustomerPortal"));
const TicketView = lazy(() => import("@/pages/customer/TicketView"));
const MyTickets = lazy(() => import("@/pages/customer/MyTickets"));
const DisplayScreen = lazy(() => import("@/pages/display/DisplayScreen"));
const AdminDashboard = lazy(() => import("@/pages/admin/AdminDashboard"));
const LiveQueues = lazy(() => import("@/pages/admin/LiveQueues"));
const Services = lazy(() => import("@/pages/admin/Services"));
const Counters = lazy(() => import("@/pages/admin/Counters"));
const Employees = lazy(() => import("@/pages/admin/Employees"));
const Analytics = lazy(() => import("@/pages/admin/Analytics"));
const Settings = lazy(() => import("@/pages/admin/Settings"));
const StaffDesk = lazy(() => import("@/pages/staff/StaffDesk"));
const StaffHistory = lazy(() => import("@/pages/staff/StaffHistory"));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <ActiveOrgProvider>
          <Suspense fallback={<PageLoader label="Loading SmartFlow" />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/q/:slug" element={<CustomerPortal />} />
            <Route path="/t/:token" element={<TicketView />} />
            <Route path="/tickets" element={<MyTickets />} />
            <Route path="/display/:slug" element={<DisplayScreen />} />

            <Route element={<RequireAuth />}>
              <Route path="/no-org" element={<NoOrganization />} />
              <Route element={<AppShell />}>
                <Route element={<RequireRole roles={["owner", "admin"]} />}>
                  <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="/admin/dashboard" element={<AdminDashboard />} />
                  <Route path="/admin/queues" element={<LiveQueues />} />
                  <Route path="/admin/services" element={<Services />} />
                  <Route path="/admin/counters" element={<Counters />} />
                  <Route path="/admin/employees" element={<Employees />} />
                  <Route path="/admin/analytics" element={<Analytics />} />
                  <Route path="/admin/settings" element={<Settings />} />
                </Route>
                <Route element={<RequireRole roles={["owner", "admin", "staff"]} />}>
                  <Route path="/staff" element={<StaffDesk />} />
                  <Route path="/staff/history" element={<StaffHistory />} />
                  <Route path="/profile" element={<Profile />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>

          <Toaster
            position="top-right"
            closeButton
            toastOptions={{
              style: {
                borderRadius: "14px",
                border: "1px solid #e8e1d0",
                background: "#fffdf7",
                color: "#14203a",
                boxShadow: "0 24px 60px -28px rgba(10, 19, 34, 0.35)",
                fontFamily: '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
                fontSize: "13px",
              },
            }}
          />
        </ActiveOrgProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export function Root() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
