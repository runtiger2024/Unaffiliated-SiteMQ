import { useAuth } from "@/_core/hooks/useAuth";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { ProtectionOperationsPanel } from "@/components/ProtectionOperationsPanel";
export default function TransportProtectionOperations(){const auth=useAuth();return <UserDashboardLayout>{auth.user?<ProtectionOperationsPanel key={`${auth.user.id}:${auth.sessionScope.epoch}`} accountId={auth.user.id} isAdmin={false}/>:<p>請先登入本人帳號。</p>}</UserDashboardLayout>;}
