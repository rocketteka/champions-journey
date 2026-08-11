import { setRequestLocale } from 'next-intl/server';
import { AppShell } from '@/components/app-shell';
import { CompanyDashboardView } from '@/components/reports/company-dashboard-view';

export default async function CompanyDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <AppShell>
      <main className="container py-8">
        <CompanyDashboardView />
      </main>
    </AppShell>
  );
}
