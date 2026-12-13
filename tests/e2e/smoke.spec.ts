import { test, expect } from '@playwright/test';

test.describe('Mocked Browser Smoke Flows', () => {
  test('1. Student login page renders', async ({ page }) => {
    await page.goto('/auth/login');
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('2. Super Admin Courses UI handles mocked 403 access denial', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/super/courses', (route) =>
      route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Forbidden' }) })
    );
    await page.goto('/admin/courses');
    await expect(page.getByText('Super Admin Access Required')).toBeVisible();
  });

  test('3. Super Admin Batches UI renders mocked batch list', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/super/batches', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          batches: [{ id: 'b1', name: 'Mock Batch', slug: 'mock-batch', isPublished: true, basePrice: 999, validityType: 'YEAR_1' }],
        }),
      })
    );
    await page.goto('/admin/batches');
    await expect(page.getByText('Mock Batch')).toBeVisible();
  });

  test('4. Batch Admin Curriculum UI renders mocked hierarchy and Add Subject modal', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/batch/b1/content', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          batch: { id: 'b1', name: 'Mock Batch', subjects: [{ id: 's1', title: 'Physics', chapters: [] }] },
        }),
      })
    );
    await page.goto('/admin/batches/b1/content');
    await expect(page.getByText('Physics')).toBeVisible();
    await page.getByRole('button', { name: /Add Subject/i }).click();
    await expect(page.getByText('Create Subject')).toBeVisible();
  });

  test('5. Batch Admin Curriculum UI handles mocked 403 access denial', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/batch/b2/content', (route) =>
      route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Forbidden' }) })
    );
    await page.goto('/admin/batches/b2/content');
    await expect(page.getByText('Batch Access Denied')).toBeVisible();
  });

  test('6. Batch Admin My Assigned Batches UI renders assigned batch and hides Super Admin links', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Forbidden' }) })
    );
    await page.route('**/api/admin/batch/analytics', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/batch/assigned', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          batches: [{ id: 'b1', name: 'Assigned Batch Alpha', slug: 'assigned-alpha', isPublished: true, validityType: 'YEAR_1', _count: { subjects: 2, entitlements: 5 } }],
        }),
      })
    );
    await page.goto('/admin/my-batches');
    await expect(page.getByRole('link', { name: 'My Assigned Batches' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Courses' })).toHaveCount(0);
    await expect(page.getByText('Assigned Batch Alpha')).toBeVisible();
    await expect(page.getByRole('link', { name: /Manage Curriculum/i })).toHaveAttribute('href', '/admin/batches/b1/content');
  });

  test('7. Super Admin Courses modal validates discount, selects category, and updates preview', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/super/courses', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          courses: [],
          categories: [{ id: 'cat-1', name: 'Web Development', slug: 'web-dev' }],
        }),
      })
    );
    await page.goto('/admin/courses');
    await page.getByRole('button', { name: /Create Course/i }).click();
    await page.getByPlaceholder('e.g. Complete Full-Stack Web Development').fill('Next.js Mastery');
    await expect(page.getByText('Next.js Mastery')).toBeVisible();
    await page.getByPlaceholder('Brief overview of what students will learn...').fill('Test description');
    await page.getByLabel(/Enable Discount/i).check();
    await page.getByPlaceholder('0.00').fill('999');
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.getByText('Discounted Price must be between 0 and Base Price.')).toBeVisible();
  });

  test('8. Super Admin Students directory and 6-tab profile render mocked data', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/super/students?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          students: [{ id: 'stu-1', name: 'Aarav Patel', email: 'aarav@example.com', isActive: true, createdAt: '2026-12-01T00:00:00Z', studentProfile: { mobile: '9876543210' }, _count: { entitlements: 1 } }],
          totalCount: 1,
          courses: [],
          batches: [],
        }),
      })
    );
    await page.route('**/api/admin/super/students/stu-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          student: {
            id: 'stu-1',
            name: 'Aarav Patel',
            email: 'aarav@example.com',
            isActive: true,
            createdAt: '2026-12-01T00:00:00Z',
            studentProfile: { mobile: '9876543210', referralCode: 'AARA1234' },
            entitlements: [],
            orders: [],
            ticketsRaised: [],
          },
          learningActivity: { totalTracked: 0, completedLectures: 0, recentProgress: [] },
        }),
      })
    );
    await page.goto('/admin/students');
    await expect(page.getByText('Aarav Patel')).toBeVisible();
    await page.getByRole('link', { name: /View/i }).click();
    await expect(page.getByRole('button', { name: /Personal Info/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Support History/i })).toBeVisible();
  });

  test('9. Student Management UI handles mocked 403 access denial', async ({ page }) => {
    await page.route('**/api/admin/super/settings', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) })
    );
    await page.route('**/api/admin/super/students?*', (route) =>
      route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Forbidden' }) })
    );
    await page.goto('/admin/students');
    await expect(page.getByText('Super Admin Access Required')).toBeVisible();
  });
});
