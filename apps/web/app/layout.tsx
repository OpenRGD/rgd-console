import type { Metadata } from 'next';
import './globals.css';
import { ConsoleWorkspaceProvider } from '@/hooks/use-console';

export const metadata: Metadata = {
  title: 'OpenRGD Console',
  description: 'Offline-first console per l’osservabilità robotica OpenRGD',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="it"><body className="bg-canvas text-slate-100 antialiased">{process.env.NEXT_PUBLIC_RGD_VISUAL_LAB === '1' ? children : <ConsoleWorkspaceProvider>{children}</ConsoleWorkspaceProvider>}</body></html>;
}
