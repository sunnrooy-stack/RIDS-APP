export type AdminRole =
  | 'SUPER_ADMIN'
  | 'CITY_ADMIN'
  | 'OPERATIONS_MANAGER'
  | 'FINANCE_MANAGER'
  | 'CUSTOMER_SUPPORT'
  | 'COMPLIANCE_OFFICER';

export interface AdminUserSession {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  permissions: string[];
  assignedCity: string | null;
  mfaEnabled: boolean;
}

export interface DashboardResponse {
  kpis: {
    totalCustomers: number;
    totalDrivers: number;
    onlineDrivers: number;
    offlineDrivers: number;
    pendingDriverApprovals: number;
    activeRides: number;
    completedRides: number;
    cancelledRides: number;
    totalBikeBookings: number;
    totalAutoBookings: number;
    totalCabBookings: number;
    grossBookingValue: number;
    platformRevenue: number;
    subscriptionRevenue: number;
    refundAmount: number;
  };
  vehicleBreakdown: Array<{ name: string; value: number }>;
  chartSeries: Array<{
    date: string;
    bookings: number;
    revenue: number;
    customers: number;
    drivers: number;
  }>;
  latestBookings: Array<{
    id: string;
    bookingCode: string;
    vehicleCategory: string;
    status: string;
    estimatedFare: number;
    pickupAddress: string;
    dropAddress: string;
    createdAt: string;
  }>;
  recentTransactions: Array<{
    id: string;
    amount: number;
    method: string;
    status: string;
    createdAt: string;
  }>;
  recentAlerts: Array<{
    id: string;
    kind: string;
    message: string;
    status: string;
    created_at: string;
  }>;
  cityFilter: string;
}
