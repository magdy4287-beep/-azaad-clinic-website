import { test, expect } from '@playwright/test';

const baseURL = process.env.AZAAD_BASE_URL || 'https://azaad-clinic-website.vercel.app';

// These are the 19 current Admin navigation panels, not the 28 hospital-level
// business domains in docs/AZAAD_HOSPITAL_MASTER_DOMAIN_MAP.md.
const REQUIRED_DOMAINS = [
  { name: 'bookings', panel: 'bookings' },
  { name: 'calendar', panel: 'calendar' },
  { name: 'doctors', panel: 'doctors' },
  { name: 'services', panel: 'services' },
  { name: 'schedules', panel: 'schedules' },
  { name: 'holidays', panel: 'holidays' },
  { name: 'working-hours', panel: 'hours' },
  { name: 'patient-360', panel: 'patient360EnterprisePanel' },
  { name: 'staff', panel: 'staff' },
  { name: 'settings', panel: 'settings' },
  { name: 'admin-account', panel: 'account' },
  { name: 'rcm', panel: 'rcmEnterprisePanel' },
  { name: 'finance', panel: 'financeEnterprisePanel' },
  { name: 'purchasing', panel: 'purchasingEnterprisePanel' },
  { name: 'posts', panel: 'posts' },
  { name: 'marketing', panel: 'marketingEnterprisePanel' },
  { name: 'analytics', panel: 'analyticsEnterprisePanel' },
  { name: 'smart-insights', panel: 'insightsEnterprisePanel' },
  { name: 'security', panel: 'securityEnterprisePanel' }
];

const PRIVILEGED_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);

async function readAuthState(page) {
  return page.evaluate(() => ({
    loginHidden: document.getElementById('loginPage')?.classList.contains('hidden') === true,
    adminVisible: document.getElementById('adminPage')?.classList.contains('hidden') !== true,
    provider: window.AZAAD?.state?.provider || null,
    staffRole: window.AZAAD?.state?.staff?.role || window.AZAAD?.state?.role || window.AZAAD?.state?.currentRole || null,
    loginError: document.getElementById('loginError')?.textContent?.trim() || null
  }));
}

async function authenticate(page) {
  if (!process.env.AZAAD_TEST_USERNAME || !process.env.AZAAD_TEST_PASSWORD) {
    throw new Error('Privileged Admin domain certification requires AZAAD_E2E_ADMIN_USERNAME and AZAAD_E2E_ADMIN_PASSWORD Actions secrets.');
  }
  const authResponses = [];
  const runtimeErrors = [];
  page.on('response', response => {
    if (response.url().includes('/api/admin-auth') && response.request().method() === 'POST') {
      authResponses.push({ status: response.status(), url: response.url() });
    }
  });
  page.on('pageerror', error => runtimeErrors.push(`pageerror:${error.message}`));
  page.on('console', message => { if (message.type() === 'error') runtimeErrors.push(`console:${message.text()}`); });

  await page.goto(`${baseURL}/admin.html`, { waitUntil: 'commit' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#loginForm')).toBeVisible({ timeout: 5000 });
  await page.waitForFunction(() => Boolean(window.AZAAD_LOGIN_CONTROLLER_READY), { timeout: 10000 });
  await page.locator('#username').fill(process.env.AZAAD_TEST_USERNAME);
  await page.locator('#password').fill(process.env.AZAAD_TEST_PASSWORD);
  await page.locator('#loginForm button[type="submit"]').click();
  await expect.poll(() => authResponses.length, { timeout: 15000 }).toBeGreaterThan(0);
  expect(authResponses.at(-1).status, 'Admin login must succeed through the canonical Appwrite boundary').toBe(200);

  const state = await readAuthState(page);
  if (!(state.loginHidden && state.adminVisible)) {
    throw new Error(`Admin shell did not activate. adminAuthResponses=${JSON.stringify(authResponses)} state=${JSON.stringify(state)} runtimeErrors=${JSON.stringify(runtimeErrors)}`);
  }
  expect(String(state.provider).toLowerCase()).toBe('appwrite');
  const role = String(state.staffRole || '').toUpperCase().trim();
  expect(PRIVILEGED_ROLES.has(role), `Dedicated CI identity must resolve to OWNER/ADMIN/MANAGER, received: ${role || 'unknown'}`).toBeTruthy();
  await expect(page.locator('#loginPage')).toBeHidden({ timeout: 5000 });
  await expect(page.locator('#adminPage')).toBeVisible({ timeout: 5000 });
  return role;
}

test('privileged Admin identity can activate and render every current Admin navigation panel', async ({ page }) => {
  const role = await authenticate(page);
  const errors = [];
  const networkFailures = [];
  let activePanel = 'post-authentication/initial-state';
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} @ ${message.location().url || 'unknown'}`); });
  page.on('response', response => {
    if ([400, 401, 403, 500, 502, 503].includes(response.status())) {
      const requestUrl = new URL(response.url());
      const safeQueryKeys = ['resource','table','api','from','to','limit','action','feature','type','date'];
      const query = Object.fromEntries(safeQueryKeys
        .filter(key => requestUrl.searchParams.has(key))
        .map(key => [key, requestUrl.searchParams.get(key)]));
      networkFailures.push({
        panel: activePanel,
        method: response.request().method(),
        status: response.status(),
        resourceType: response.request().resourceType(),
        url: `${requestUrl.origin}${requestUrl.pathname}`,
        query
      });
    }
  });
  await page.waitForTimeout(1000);
  const visiblePanels = await page.locator('.admin-tree .tab[data-panel]:visible').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-panel')).filter(Boolean)
  );

  expect(visiblePanels.length, 'Privileged Admin navigation must expose panels').toBeGreaterThan(0);
  for (const domain of REQUIRED_DOMAINS) {
    expect(visiblePanels, `Role ${role} must expose ${domain.name} panel ${domain.panel}`).toContain(domain.panel);
    const button = page.locator(`.admin-tree .tab[data-panel="${domain.panel}"]:visible`).first();
    await expect(button, `${domain.name} navigation control must be visible`).toBeVisible();
    activePanel = domain.panel;
    await button.click();

    const section = page.locator(`#${domain.panel}`).first();
    await expect(section, `${domain.name} panel must exist`).toHaveCount(1);
    await expect(section, `${domain.name} panel must activate`).toHaveClass(/active/, { timeout: 5000 });
    const content = await section.evaluate(node => ({
      bytes: node.innerHTML.length,
      text: (node.textContent || '').replace(/\s+/g, ' ').trim()
    }));
    expect(content.bytes, `${domain.name} panel must render substantive content`).toBeGreaterThan(80);
    expect(content.text.length, `${domain.name} panel must not be an empty shell`).toBeGreaterThan(0);
  }

  expect(errors, `Unexpected browser errors: ${JSON.stringify(errors)}; failed network responses: ${JSON.stringify(networkFailures)}`).toEqual([]);
  expect(networkFailures, `Critical network responses failed by active panel: ${JSON.stringify(networkFailures)}`).toEqual([]);
});
