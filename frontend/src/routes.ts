import type { AccountUser } from './Auth';

export type Role = AccountUser['role'];
export type Page = 'Landing' | 'Login' | 'Register' | 'Dashboard' | 'Executive View' | 'Water Monitoring' | 'GIS Map' | 'Incidents' | 'Work Orders' | 'Field Operations' | 'Customers' | 'Reports' | 'Analytics' | 'Notifications' | 'Settings' | 'Customer Portal' | 'Report an Issue' | 'Field Officer';

export const rolePages: Record<Role, Page[]> = {
  super_administrator: ['Dashboard','Executive View','Water Monitoring','GIS Map','Incidents','Work Orders','Field Operations','Customers','Reports','Analytics','Notifications','Settings'],
  administrator: ['Dashboard','Executive View','Water Monitoring','GIS Map','Incidents','Work Orders','Field Operations','Customers','Reports','Analytics','Notifications','Settings'],
  executive: ['Dashboard','Executive View','GIS Map','Incidents','Reports','Analytics','Notifications'],
  regional_manager: ['Dashboard','GIS Map','Incidents','Work Orders','Field Operations','Customers','Reports','Analytics','Notifications'],
  technical_officer: ['Dashboard','Water Monitoring','GIS Map','Incidents','Work Orders','Field Operations','Reports','Analytics','Notifications'],
  field_technician: ['Field Officer','Field Operations','Work Orders','Notifications'],
  customer_service: ['Dashboard','Incidents','Customers','Reports','Notifications'],
  customer: ['Customer Portal','Report an Issue','Notifications'],
};

export const route = (page: Page) => page === 'Landing' ? '/landing' : page === 'Login' ? '/login' : page === 'Register' ? '/register' : `/app/${page.toLowerCase().replaceAll(' ', '-')}`;

export const staffRoute = (page: Page) => {
  const staffRoutes: Partial<Record<Page,string>> = {
    Dashboard:'/staff/app/dashboard',
    'Executive View':'/staff/app/dashboard',
    'Water Monitoring':'/staff/app/analytics',
    'GIS Map':'/staff/app/analytics',
    Incidents:'/staff/app/incidents',
    'Work Orders':'/staff/app/work-orders',
    'Field Operations':'/staff/app/field-operations',
    Customers:'/staff/app/customers',
    Reports:'/staff/app/reports',
    Analytics:'/staff/app/analytics',
    Notifications:'/staff/app/notifications',
    Settings:'/staff/app/settings',
    'Field Officer':'/staff/app/field-operations',
  };
  return staffRoutes[page] ?? '/staff/app/dashboard';
};

export const isStaffPath = (pathname: string) => pathname === '/staff/login' || pathname.startsWith('/staff/app');
export const isCustomerPath = (pathname: string) => pathname === '/' || pathname.startsWith('/customer') || pathname === '/landing';

export const allPages: Page[] = ['Landing','Login','Register','Dashboard','Executive View','Water Monitoring','GIS Map','Incidents','Work Orders','Field Operations','Customers','Reports','Analytics','Notifications','Settings','Customer Portal','Report an Issue','Field Officer'];

export const pageFromPath = (): Page =>
  location.pathname === '/customer/register' ? 'Register'
  : location.pathname === '/customer/login' ? 'Login'
  : location.pathname === '/staff/login' ? 'Login'
  : allPages.find(page => route(page) === location.pathname) ?? (location.pathname === '/' || location.pathname === '/landing' ? 'Landing' : 'Dashboard');

export const staffPageFromPath = (): Page => {
  if(location.pathname.startsWith('/staff/app/incidents'))return 'Incidents';
  if(location.pathname.startsWith('/staff/app/work-orders'))return 'Work Orders';
  if(location.pathname.startsWith('/staff/app/field-operations'))return 'Field Officer';
  if(location.pathname.startsWith('/staff/app/customers'))return 'Customers';
  if(location.pathname.startsWith('/staff/app/reports'))return 'Reports';
  if(location.pathname.startsWith('/staff/app/analytics'))return 'Analytics';
  if(location.pathname.startsWith('/staff/app/notifications'))return 'Notifications';
  if(location.pathname.startsWith('/staff/app/settings'))return 'Settings';
  return 'Dashboard';
};

