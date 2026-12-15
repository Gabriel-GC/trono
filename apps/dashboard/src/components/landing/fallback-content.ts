import type { SiteContentMap } from '@trono/shared';

export const FALLBACK_SITE_CONTENT: SiteContentMap = {
  hero: {
    badge: 'Plataforma SaaS de Autoatendimento',
    title: 'Totens de autoatendimento que aceleram o salão e zeram erros na cozinha.',
    subtitle:
      'A TRONO integra cardápio no totem ou tablet, tela de cozinha (KDS) por praça e gestão em tempo real em uma única plataforma construída para restaurantes, padarias e lanchonetes.',
    primaryCtaLabel: 'Ver Planos',
    primaryCtaHref: '#planos',
    secondaryCtaLabel: 'Solicitar Demonstração',
    secondaryCtaHref: '#contato',
    highlights: [
      'Sincronização em menos de 1 segundo',
      'KDS roteado por praça da cozinha',
      'Pausa de item esgotado em 1 clique',
    ],
  },
  about: {
    title: 'Operação integrada da escolha do pedido até a entrega na mesa.',
    description:
      'Sem depender de anotações manuais ou filas no caixa. Cada pedido feito no totem chega automaticamente na praça correta da cozinha e atualiza o painel do gestor ao vivo.',
    pillars: [
      {
        title: 'Aumento de Ticket Médio',
        description:
          'Cardápio visual com adicionais obrigatórios, opcionais e sugestões que elevam o valor de cada pedido.',
      },
      {
        title: 'Cozinha Sem Papel e Sem Atrito',
        description:
          'Separação automática entre Chapa, Bar e Sobremesas com alertas de tempo e observações em destaque.',
      },
      {
        title: 'Controle Total da Operação',
        description:
          'Acompanhe faturamento, pedidos ao vivo, equipe e telas conectadas em tempo real de qualquer lugar.',
      },
    ],
  },
  features: {
    title: 'Os 3 ambientes da TRONO trabalhando em sincronia',
    subtitle:
      'Cada tela é isolada para o seu papel operacional: o cliente só vê o cardápio, a cozinha só vê a produção e o gestor controla tudo.',
    items: [
      {
        key: 'totem',
        title: 'Tela Cliente-Final (Totem & Mesa)',
        description:
          'Interface rápida e travada no cardápio da sua marca, com validação de complementos e bloqueio instantâneo de itens esgotados.',
      },
      {
        key: 'kds',
        title: 'Tela de Cozinha (KDS por Praça)',
        description:
          'Fila em tempo real com semáforo de tempo de preparo e avanço de status em um toque para agilizar a expedição.',
      },
      {
        key: 'dashboard',
        title: 'Painel do Comerciante',
        description:
          'Gerencie cardápio, praças, equipe, telas contratadas no plano e indicadores financeiros em um só lugar.',
      },
    ],
  },
  contact: {
    title: 'Leve a TRONO para o seu estabelecimento',
    subtitle:
      'Preencha seus dados e nossa equipe comercial entra em contato para ativar sua conta e configurar as telas do seu plano.',
    email: 'comercial@trono.com.br',
    phone: '(11) 3000-0000',
    whatsapp: '(11) 99999-9999',
    address: 'São Paulo — SP',
    businessHours: 'Segunda a Sexta, das 9h às 18h',
  },
  footer: {
    brandTagline:
      'Totens de autoatendimento, KDS por praça e gestão em tempo real para o food-service moderno.',
    copyrightText: '© 2026 TRONO Sistemas de Autoatendimento. Todos os direitos reservados.',
    links: [
      { label: 'Solução', href: '#solucao' },
      { label: 'Como Funciona', href: '#recursos' },
      { label: 'Planos', href: '#planos' },
      { label: 'Contato', href: '#contato' },
    ],
  },
};