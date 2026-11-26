import { useAuth } from "@/_core/hooks/useAuth";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { ProtectionOperationsPanel } from "@/components/ProtectionOperationsPanel";
export default function AdminTransportProtectionOperations(){const auth=useAuth();return <AdminDashboardLayout>{auth.user?.role==="admin"?<ProtectionOperationsPanel key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id} isAdmin/>:<p>需要真正管理員才能核對書面責任、銀行憑證與結果。</p>}</AdminDashboardLayout>;}
