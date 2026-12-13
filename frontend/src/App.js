import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, homeFor, useAuth } from "@/lib/auth";
import { Shell, FullLoader } from "@/components/Shell";
import Landing from "@/pages/Landing";
import SignIn from "@/pages/SignIn";
import ChooseRole from "@/pages/ChooseRole";
import Register from "@/pages/Register";
import PortalHome from "@/pages/PortalHome";
import Profile from "@/pages/Profile";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import AdminQueue from "@/pages/admin/AdminQueue";
import AdminRecords from "@/pages/admin/AdminRecords";
import AdminOrgDetail from "@/pages/admin/AdminOrgDetail";
import AddStockChat from "@/pages/AddStockChat";
import MyListings from "@/pages/MyListings";
import ListingDetail from "@/pages/ListingDetail";
import ListingEdit from "@/pages/ListingEdit";
import AdminListings from "@/pages/admin/AdminListings";
import AdminListingDetail from "@/pages/admin/AdminListingDetail";
import PublicLot from "@/pages/PublicLot";
import PublicStock from "@/pages/PublicStock";
import BuyerLot from "@/pages/BuyerLot";
import MyRequests from "@/pages/MyRequests";
import RequestDetail from "@/pages/RequestDetail";
import PostRequirement from "@/pages/PostRequirement";
import AdminRequests from "@/pages/admin/AdminRequests";
import AdminRequestDetail, { AdminRequirementDetail } from "@/pages/admin/AdminRequestDetail";

const Guard = ({ role, needOrg = true, shell = true, children }) => {
  const { user, loading, offline } = useAuth();
  if (loading) return <FullLoader offline={offline} />;
  if (!user) return <Navigate to="/signin" replace />;
  if (user.role !== role) return <Navigate to={homeFor(user)} replace />;
  if (role !== "admin" && needOrg !== user.has_organisation) return <Navigate to={homeFor(user)} replace />;
  return shell ? <Shell>{children}</Shell> : children;
};

const SignedInOnly = ({ children }) => {
  const { user, loading, offline } = useAuth();
  if (loading) return <FullLoader offline={offline} />;
  if (!user) return <Navigate to="/signin" replace />;
  if (user.role === "admin" || user.has_organisation) return <Navigate to={homeFor(user)} replace />;
  return children;
};

const portalRoutes = (role) => (
  <>
    <Route path={`/${role}/register`} element={<Guard role={role} needOrg={false} shell={false}><Register kind={role} /></Guard>} />
    <Route path={`/${role}`} element={<Guard role={role}><PortalHome kind={role} /></Guard>} />
    <Route path={`/${role}/profile`} element={<Guard role={role}><Profile kind={role} /></Guard>} />
  </>
);

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/stock" element={<PublicStock />} />
          <Route path="/stock/:lotId" element={<PublicLot />} />
          <Route path="/buyer/stock/:lotId" element={<Guard role="buyer"><BuyerLot /></Guard>} />
          <Route path="/buyer/requests" element={<Guard role="buyer"><MyRequests /></Guard>} />
          <Route path="/buyer/requests/:id" element={<Guard role="buyer"><RequestDetail kind="request" key="request" /></Guard>} />
          <Route path="/buyer/requirements/new" element={<Guard role="buyer"><PostRequirement /></Guard>} />
          <Route path="/buyer/requirements/:id" element={<Guard role="buyer"><RequestDetail kind="requirement" key="requirement" /></Guard>} />
          <Route path="/admin/requests" element={<Guard role="admin"><AdminRequests /></Guard>} />
          <Route path="/admin/requests/:id" element={<Guard role="admin"><AdminRequestDetail /></Guard>} />
          <Route path="/admin/requirements/:id" element={<Guard role="admin"><AdminRequirementDetail /></Guard>} />
          <Route path="/choose-role" element={<SignedInOnly><ChooseRole /></SignedInOnly>} />
          {portalRoutes("supplier")}
          {portalRoutes("buyer")}
          <Route path="/supplier/add-stock" element={<Guard role="supplier"><AddStockChat key="new" /></Guard>} />
          <Route path="/supplier/listings" element={<Guard role="supplier"><MyListings /></Guard>} />
          <Route path="/supplier/listings/:id" element={<Guard role="supplier"><ListingDetail /></Guard>} />
          <Route path="/supplier/listings/:id/chat" element={<Guard role="supplier"><AddStockChat key="resume" /></Guard>} />
          <Route path="/supplier/listings/:id/edit" element={<Guard role="supplier"><ListingEdit /></Guard>} />
          <Route path="/admin/listings" element={<Guard role="admin"><AdminListings /></Guard>} />
          <Route path="/admin/listings/:id" element={<Guard role="admin"><AdminListingDetail /></Guard>} />
          <Route path="/admin" element={<Guard role="admin"><AdminDashboard /></Guard>} />
          <Route path="/admin/queue" element={<Guard role="admin"><AdminQueue /></Guard>} />
          <Route path="/admin/suppliers" element={<Guard role="admin"><AdminRecords kind="supplier" key="supplier" /></Guard>} />
          <Route path="/admin/buyers" element={<Guard role="admin"><AdminRecords kind="buyer" key="buyer" /></Guard>} />
          <Route path="/admin/organisations/:id" element={<Guard role="admin"><AdminOrgDetail /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="top-center" richColors />
    </AuthProvider>
  );
}

export default App;
