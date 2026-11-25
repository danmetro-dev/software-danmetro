import type { Metadata } from 'next';
import './globals.css';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'DANMETRO — Gestão em Metrologia e Qualidade',
  description: 'Sistema integrado de Ordens de Serviço, Cotações, Equipamentos QR, Padrões e Rastreabilidade Metrológica.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-[#f6f7f9] text-slate-900 antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
