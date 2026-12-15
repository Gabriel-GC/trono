'use client';

import type {
  AdminCreateClientInput,
  AdminCreateClientResponseDTO,
  AdminLeadDTO,
  AdminPlanDTO,
} from '@trono/shared';
import { useEffect, useState, type FormEvent } from 'react';
import {
  formatMoneyBRL,
  slugifyText,
  useAdminCreateClient,
} from '@/lib/admin-queries';
import { errorMessage } from '@/lib/api';

interface CreateClientModalProps {
  open: boolean;
  onClose: () => void;
  plans: AdminPlanDTO[];
  initialLead?: AdminLeadDTO | null;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CreateClientModal({
  open,
  onClose,
  plans,
  initialLead = null,
}: CreateClientModalProps) {
  const createClient = useAdminCreateClient();

  const activePlans = plans.filter((p) => p.isActive);
  const defaultPlanId = activePlans[0]?.id ?? plans[0]?.id ?? '';

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [planId, setPlanId] = useState(defaultPlanId);
  const [documentValue, setDocumentValue] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [kioskExitPin, setKioskExitPin] = useState('1234');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [customConsumer, setCustomConsumer] = useState('');
  const [customKds, setCustomKds] = useState('');
  const [createDefaultStation, setCreateDefaultStation] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<AdminCreateClientResponseDTO | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setCreatedResult(null);
    setCopied(false);

    if (initialLead) {
      setName(initialLead.businessName);
      setSlug(slugifyText(initialLead.businessName));
      setSlugTouched(false);
      setPlanId(initialLead.interestedPlanId ?? defaultPlanId);
      setDocumentValue('');
      setContactPhone(initialLead.phone);
      setKioskExitPin('1234');
      setOwnerName(initialLead.name);
      setOwnerEmail(initialLead.email);
      setOwnerPassword('');
      setCustomConsumer('');
      setCustomKds('');
      setCreateDefaultStation(true);
    } else {
      setName('');
      setSlug('');
      setSlugTouched(false);
      setPlanId(defaultPlanId);
      setDocumentValue('');
      setContactPhone('');
      setKioskExitPin('1234');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword('');
      setCustomConsumer('');
      setCustomKds('');
      setCreateDefaultStation(true);
    }
  }, [open, initialLead, defaultPlanId]);

  if (!open) return null;

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyText(value));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!planId) {
      setFormError('Selecione um plano para vincular ao estabelecimento.');
      return;
    }

    const consumerNum = customConsumer.trim() === '' ? null : Number.parseInt(customConsumer.trim(), 10);
    const kdsNum = customKds.trim() === '' ? null : Number.parseInt(customKds.trim(), 10);
    if (consumerNum !== null && (Number.isNaN(consumerNum) || consumerNum < 0)) {
      setFormError('Override de telas Cliente-Final inválido.');
      return;
    }
    if (kdsNum !== null && (Number.isNaN(kdsNum) || kdsNum < 0)) {
      setFormError('Override de telas KDS inválido.');
      return;
    }

    const payload: AdminCreateClientInput = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      planId,
      document: documentValue.trim() || null,
      contactPhone: contactPhone.trim() || null,
      customMaxConsumerScreens: consumerNum,
      customMaxKdsScreens: kdsNum,
      ownerName: ownerName.trim(),
      ownerEmail: ownerEmail.trim().toLowerCase(),
      createDefaultStation,
      leadId: initialLead?.id ?? null,
      ...(kioskExitPin.trim() ? { kioskExitPin: kioskExitPin.trim() } : {}),
      ...(ownerPassword.trim() ? { ownerPassword: ownerPassword.trim() } : {}),
    };

    try {
      const response = await createClient.mutateAsync(payload);
      setCreatedResult(response);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  }

  async function handleCopyCredentials() {
    if (!createdResult) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const text = [
      `Acesso TRONO — ${createdResult.client.name}`,
      `Link de acesso: ${origin}${createdResult.ownerCredentials.loginPath}`,
      `E-mail: ${createdResult.ownerCredentials.email}`,
      `Senha temporária: ${createdResult.ownerCredentials.temporaryPassword}`,
      'Obs.: No primeiro login, o sistema solicitará a definição de uma nova senha pessoal.',
    ].join('\n');

    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white shadow-2xl">
        {createdResult ? (
          <div className="p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] pb-4">
              <div>
                <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                  Cliente-TRONO provisionado
                </span>
                <h2 className="mt-2 text-xl font-extrabold text-[#0B1320]">
                  Credenciais de Primeiro Acesso
                </h2>
                <p className="mt-1 text-sm text-[#475467]">
                  Copie e envie estas credenciais ao dono do estabelecimento. Por segurança, esta senha
                  temporária não será exibida novamente.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3 rounded-xl border border-[#C5A059]/40 bg-[#0B1320] p-5 text-sm text-white">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">Estabelecimento</span>
                <strong className="text-white">{createdResult.client.name}</strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">Plano vinculado</span>
                <strong className="text-[#C5A059]">{createdResult.client.planName ?? '—'}</strong>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-[#23334D] pt-3">
                <span className="text-slate-400">E-mail de acesso</span>
                <code className="rounded bg-[#111C2E] px-2 py-1 text-xs text-white">
                  {createdResult.ownerCredentials.email}
                </code>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">Senha temporária</span>
                <code className="rounded bg-[#111C2E] px-2.5 py-1 text-sm font-bold text-[#C5A059]">
                  {createdResult.ownerCredentials.temporaryPassword}
                </code>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-400">Tela de login</span>
                <code className="rounded bg-[#111C2E] px-2 py-1 text-xs text-slate-200">
                  {createdResult.ownerCredentials.loginPath}
                </code>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="rounded-lg bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47]"
              >
                {copied ? 'Credenciais copiadas!' : 'Copiar credenciais'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D0D5DD] px-4 py-2.5 text-sm font-semibold text-[#0B1320] hover:bg-slate-50"
              >
                Concluir e fechar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B1320]">
                  {initialLead ? 'Converter Lead em Cliente-TRONO' : 'Novo Cliente-TRONO'}
                </h2>
                <p className="mt-1 text-sm text-[#475467]">
                  Cria o estabelecimento, vincula o plano contratado e gera o acesso inicial do proprietário.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-xs font-semibold text-[#475467] hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </div>
            )}

            <div className="mt-5 space-y-5">
              {/* Dados do Estabelecimento */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#B08D47]">
                  1. Dados do Estabelecimento &amp; Plano
                </h3>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Nome do Estabelecimento *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="Ex.: Hamburgueria Central"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">Slug (URL única) *</label>
                    <input
                      type="text"
                      required
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(e.target.value);
                      }}
                      placeholder="hamburgueria-central"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">Plano Contratado *</label>
                    <select
                      required
                      value={planId}
                      onChange={(e) => setPlanId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatMoneyBRL(p.priceCents)} ({p.maxConsumerScreens} Totens /{' '}
                          {p.maxKdsScreens} KDS)
                          {!p.isActive ? ' [Inativo]' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">CNPJ / CPF</label>
                    <input
                      type="text"
                      value={documentValue}
                      onChange={(e) => setDocumentValue(e.target.value)}
                      placeholder="00.000.000/0001-00"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">WhatsApp / Telefone</label>
                    <input
                      type="text"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      PIN Saída Modo Kiosk (4–12 chars)
                    </label>
                    <input
                      type="text"
                      value={kioskExitPin}
                      onChange={(e) => setKioskExitPin(e.target.value)}
                      placeholder="1234"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                </div>
              </div>

              {/* Overrides opcionais */}
              <div className="rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#475467]">
                  Overrides Negociados de Telas (Opcional — deixe vazio para usar o padrão do plano)
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#0B1320]">
                      Limite customizado Cliente-Final (Totem)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={customConsumer}
                      onChange={(e) => setCustomConsumer(e.target.value)}
                      placeholder="Padrão do plano"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1320]">
                      Limite customizado Cozinha (KDS)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={customKds}
                      onChange={(e) => setCustomKds(e.target.value)}
                      placeholder="Padrão do plano"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-[#C5A059]"
                    />
                  </div>
                </div>
              </div>

              {/* Acesso inicial do dono */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#B08D47]">
                  2. Acesso do Proprietário (CLIENT_OWNER)
                </h3>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Nome do Proprietário *
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Nome completo"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      E-mail de Login *
                    </label>
                    <input
                      type="email"
                      required
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      placeholder="dono@restaurante.com.br"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#0B1320]">
                      Senha temporária (opcional — deixe em branco para gerar automaticamente)
                    </label>
                    <input
                      type="text"
                      minLength={8}
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres ou deixe vazio"
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-mono text-sm outline-none focus:border-[#C5A059]"
                    />
                  </div>
                </div>

                <label className="mt-4 flex items-center gap-2 text-sm text-[#475467]">
                  <input
                    type="checkbox"
                    checked={createDefaultStation}
                    onChange={(e) => setCreateDefaultStation(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Criar praça inicial padrão (&ldquo;Cozinha Principal&rdquo;) automaticamente
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-[#E4E7EC] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D0D5DD] px-4 py-2.5 text-sm font-semibold text-[#475467] hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={createClient.isPending}
                className="rounded-lg bg-[#C5A059] px-5 py-2.5 text-sm font-bold text-[#0B1320] transition hover:bg-[#B08D47] disabled:opacity-60"
              >
                {createClient.isPending ? 'Provisionando...' : 'Criar Cliente-TRONO'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}