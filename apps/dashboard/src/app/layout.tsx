import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'TRONO — Totens de Autoatendimento para Restaurantes, Padarias e Lanchonetes',
  description:
    'Plataforma SaaS de totens de autoatendimento, KDS por praça de cozinha e gestão em tempo real para restaurantes, padarias e lanchonetes.',
  icons: {
    icon: '/brand/trono-mark.svg',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className="scroll-smooth">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
