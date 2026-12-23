import { describe, expect, it } from 'vitest';
import { isCustomerPath, isStaffPath, rolePages, route, staffRoute } from './routes';

describe('workspace routes', () => {
  it('gives customers a role-specific landing page', () => {
    expect(rolePages.customer).toContain('Customer Portal');
    expect(rolePages.customer).not.toContain('Dashboard');
  });

  it('keeps administrator routes separate from field technician routes', () => {
    expect(rolePages.administrator).toContain('Settings');
    expect(rolePages.field_technician).toContain('Field Officer');
    expect(rolePages.field_technician).not.toContain('Settings');
  });
  it('gives super administrators every administrator workspace page', () => {
    expect(rolePages.super_administrator).toContain('Settings');
    expect(rolePages.super_administrator).toContain('Incidents');
    expect(rolePages.super_administrator).toContain('Analytics');
  });
  it('does not give field technicians management-only pages', () => {
    expect(rolePages.field_technician).not.toContain('Settings');
    expect(rolePages.field_technician).not.toContain('Reports');
    expect(rolePages.field_technician).toContain('Field Officer');
  });
  it('does not give customer service work-order management pages', () => {
    expect(rolePages.customer_service).not.toContain('Work Orders');
    expect(rolePages.customer_service).toContain('Incidents');
  });

  it('creates application paths for pages', () => {
    expect(route('Executive View')).toBe('/app/executive-view');
    expect(route('Report an Issue')).toBe('/app/report-an-issue');
  });
  it('separates staff routes from customer routes', () => {
    expect(isStaffPath('/staff/login')).toBe(true);
    expect(isStaffPath('/staff/app/incidents')).toBe(true);
    expect(isCustomerPath('/staff/app/incidents')).toBe(false);
    expect(isCustomerPath('/customer/services')).toBe(true);
  });
  it('maps staff pages to dedicated staff application routes', () => {
    expect(staffRoute('Incidents')).toBe('/staff/app/incidents');
    expect(staffRoute('Work Orders')).toBe('/staff/app/work-orders');
    expect(staffRoute('Settings')).toBe('/staff/app/settings');
  });
});
