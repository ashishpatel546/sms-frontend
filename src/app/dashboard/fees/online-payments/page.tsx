'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppDatePicker } from "@/components/ui/AppDatePicker";
import { useLocale, useTranslations } from 'next-intl';
import toast, { Toaster } from 'react-hot-toast';
import { Smartphone } from 'lucide-react';
import { INTL_LOCALE, type Locale } from '@/i18n/config';
import { PageBody, PageHeader, PageShell } from '@/components/ui/PageHeader';
import { StatGrid, StatTile } from '@/components/ui/StatTile';
import { StatusChip } from '@/components/ui/StatusChip';
import { Money } from '@/components/ui/Money';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { FilterBar, FilterField, Pagination, SearchInput } from '@/components/ui/FilterBar';
import { Select } from '@/components/ui/Field';
import { Note, Panel, PanelBody, PanelHeader } from '@/components/ui/Panel';
import { Button } from '@/components/ui/button';
import {
    directUpi,
    type GatewayConfig,
    type StaffClaim,
    type UpiClaimStatus,
    type UpiSummary,
    formatFeeMonths,
} from '@/lib/direct-upi';
import ClaimReviewDialog from './ClaimReviewDialog';
import { CLAIM_PIGMENT } from './claim-pigment';

const PAGE_SIZE = 20;

const STATUSES: UpiClaimStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'AWAITING_UTR', 'CANCELLED', 'EXPIRED'];
const METHOD_KEYS = ['DIRECT_UPI', 'RAZORPAY', 'UPI', 'CASH', 'CARD', 'CHEQUE', 'ONLINE'] as const;

function monthStart(): string {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA');
}

export default function OnlinePaymentsPage() {
    const t = useTranslations('directUpi.staff');
    const tg = useTranslations('nav.group');
    const tr = useTranslations('directUpi');
    const locale = useLocale() as Locale;
    const fmtDateTime = useCallback(
        (iso: string | null) =>
            iso
                ? new Date(iso).toLocaleString(INTL_LOCALE[locale], {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                  })
                : '—',
        [locale],
    );

    const [config, setConfig] = useState<GatewayConfig | null>(null);
    const [summary, setSummary] = useState<UpiSummary | null>(null);
    const [from, setFrom] = useState(monthStart());
    const [to, setTo] = useState(new Date().toLocaleDateString('en-CA'));
    const [status, setStatus] = useState<string>('');
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState('');
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState<StaffClaim[] | null>(null);
    const [total, setTotal] = useState(0);
    const [error, setError] = useState<string | null>(null);
    // Which query the rows on screen answer; loading is "not the current one".
    const [nonce, setNonce] = useState(0);
    const queryKey = JSON.stringify([status, debounced, from, to, page, nonce]);
    const [loadedKey, setLoadedKey] = useState<string | null>(null);
    const loading = loadedKey !== queryKey;
    const [openId, setOpenId] = useState<number | null>(null);

    useEffect(() => {
        const h = setTimeout(() => {
            setDebounced(search.trim());
            setPage(1);
        }, 300);
        return () => clearTimeout(h);
    }, [search]);

    useEffect(() => {
        directUpi.config().then(setConfig).catch(() => setConfig(null));
    }, []);

    const loadSummary = useCallback(() => {
        directUpi.summary(from || undefined, to || undefined).then(setSummary).catch(() => setSummary(null));
    }, [from, to]);

    const loadList = useCallback(async (key: string) => {
        try {
            const r = await directUpi.list({
                status: status || undefined,
                search: debounced || undefined,
                from: from || undefined,
                to: to || undefined,
                page,
                limit: PAGE_SIZE,
            });
            setRows(r.items);
            setTotal(r.total);
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setLoadedKey(key);
        }
    }, [status, debounced, from, to, page]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);
    useEffect(() => {
        // Fetching from the API; state is only set after the response.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadList(queryKey);
    }, [loadList, queryKey]);

    const refresh = () => {
        loadSummary();
        setNonce((n) => n + 1);
    };

    const columns: Column<StaffClaim>[] = useMemo(
        () => [
            {
                key: 'student',
                header: t('colStudent'),
                card: 'title',
                render: (r) => (
                    <div className="min-w-0">
                        <div className="font-medium text-ink truncate">{r.student.name || `#${r.student.id}`}</div>
                        <div className="text-[12px] text-ink-muted truncate">
                            {[r.student.className, r.student.sectionName].filter(Boolean).join(' · ')}
                            {r.student.admissionNumber ? ` · ${r.student.admissionNumber}` : ''}
                        </div>
                    </div>
                ),
            },
            {
                key: 'months',
                header: t('colMonths'),
                card: 'meta',
                hideBelow: 'md',
                render: (r) => <span className="tabular text-[13px]">{formatFeeMonths(r.feeMonths, INTL_LOCALE[locale], tr('annualFee'))}</span>,
            },
            {
                key: 'amount',
                header: t('colAmount'),
                align: 'right',
                card: 'trailing',
                render: (r) => <Money symbol amount={r.amountReceived ?? r.amount} />,
            },
            {
                key: 'utr',
                header: t('colUtr'),
                card: 'field',
                render: (r) => <span className="tabular">{r.utr ?? '—'}</span>,
            },
            {
                key: 'submitted',
                header: t('colSubmitted'),
                card: 'field',
                hideBelow: 'lg',
                render: (r) => <span className="tabular text-[13px]">{fmtDateTime(r.utrSubmittedAt ?? r.createdAt)}</span>,
            },
            {
                key: 'status',
                header: t('colStatus'),
                card: 'meta',
                render: (r) => (
                    <StatusChip pigment={CLAIM_PIGMENT[r.status]} label={t(`status.${r.status}`)} size="sm" />
                ),
            },
            {
                key: 'action',
                header: '',
                align: 'right',
                card: 'hidden',
                render: (r) => (
                    <Button
                        size="sm"
                        variant={r.status === 'PENDING' ? 'attn' : 'outline'}
                        onClick={(e) => {
                            e.stopPropagation();
                            setOpenId(r.id);
                        }}
                    >
                        {t('review')}
                    </Button>
                ),
            },
        ],
        [t, tr, locale, fmtDateTime],
    );

    const directUpiOn = config?.gateway === 'DIRECT_UPI' && config.directUpiReady;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <PageShell>
            <Toaster position="top-center" />
            <PageHeader
                section={tg('fees')}
                title={t('title')}
                description={t('subtitle')}
                meta={
                    directUpiOn && config?.upiVpa ? (
                        <span className="tabular text-[13px] text-ink-muted">{t('upiIdLine', { vpa: config.upiVpa })}</span>
                    ) : undefined
                }
            />
            <PageBody stagger>
                {config && !directUpiOn && (
                    <Note pigment="info" icon={<Smartphone />}>
                        {t('notEnabled')}
                    </Note>
                )}

                <StatGrid columns={4}>
                    <StatTile
                        label={t('waiting')}
                        value={<Money symbol amount={summary?.pending.amount ?? 0} />}
                        hint={
                            summary
                                ? summary.pending.olderThan2Days > 0
                                    ? t('olderThan2Days', { count: summary.pending.olderThan2Days })
                                    : t('waitingCount', { count: summary.pending.count })
                                : undefined
                        }
                        pigment="attn"
                        onClick={() => { setStatus('PENDING'); setPage(1); }}
                        className="cursor-pointer"
                    />
                    <StatTile
                        label={t('approved')}
                        value={<Money symbol amount={summary?.approved.amount ?? 0} />}
                        hint={summary ? t('receipts', { count: summary.approved.count }) : undefined}
                        pigment="success"
                    />
                    <StatTile
                        label={t('rejected')}
                        value={summary?.rejected.count ?? 0}
                        hint={summary ? <Money symbol amount={summary.rejected.amount} tone="muted" /> : undefined}
                        pigment="danger"
                    />
                    <StatTile
                        label={t('avgTime')}
                        value={
                            summary?.approved.avgHoursToDecide != null
                                ? summary.approved.avgHoursToDecide < 1
                                    ? t('minutes', { minutes: Math.max(1, Math.round(summary.approved.avgHoursToDecide * 60)) })
                                    : t('hours', { hours: Math.round(summary.approved.avgHoursToDecide * 10) / 10 })
                                : '—'
                        }
                        pigment="info"
                    />
                </StatGrid>

                <Panel>
                    <PanelHeader title={t('byMethod')} description={t('periodNote')} />
                    <PanelBody>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                            {(summary?.collectionByMethod ?? []).map((m) => (
                                <div key={m.method} className="rounded-lg border border-line bg-surface p-3">
                                    <div className="eyebrow">
                                        {(METHOD_KEYS as readonly string[]).includes(m.method)
                                            ? t(`method.${m.method as (typeof METHOD_KEYS)[number]}`)
                                            : m.method}
                                    </div>
                                    <div className="mt-1 font-display text-lg">
                                        <Money symbol amount={m.amount} />
                                    </div>
                                    <div className="text-[12px] text-ink-muted">{t('receipts', { count: m.receipts })}</div>
                                </div>
                            ))}
                        </div>
                    </PanelBody>
                </Panel>

                <DataTable
                    columns={columns}
                    data={rows}
                    rowKey={(r) => r.id}
                    loading={loading}
                    error={error}
                    emptyMessage={t('empty')}
                    onRowClick={(r) => setOpenId(r.id)}
                    isRowFlagged={(r) => r.status === 'PENDING'}
                    toolbar={
                        <FilterBar>
                            <SearchInput value={search} onValueChange={setSearch} placeholder={t('search')} className="basis-full sm:basis-auto" />
                            <FilterField label={t('filterStatus')} width="lg" className="w-full sm:w-56">
                                <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
                                    <option value="">{t('filterDefault')}</option>
                                    {STATUSES.map((s) => (
                                        <option key={s} value={s}>
                                            {t(`status.${s}`)}
                                        </option>
                                    ))}
                                </Select>
                            </FilterField>
                            <FilterField label={t('from')} width="md" className="flex-1 sm:flex-none">
                                <AppDatePicker value={from} max={to || undefined} onChange={(v) => { setFrom(v); setPage(1); }} />
                            </FilterField>
                            <FilterField label={t('to')} width="md" className="flex-1 sm:flex-none">
                                <AppDatePicker value={to} min={from || undefined} onChange={(v) => { setTo(v); setPage(1); }} />
                            </FilterField>
                        </FilterBar>
                    }
                    footer={
                        total > PAGE_SIZE ? (
                            <Pagination page={page} pageCount={pageCount} onPageChange={setPage} total={total} pageSize={PAGE_SIZE} />
                        ) : undefined
                    }
                />
            </PageBody>

            {openId !== null && (
                <ClaimReviewDialog
                    claimId={openId}
                    onClose={() => setOpenId(null)}
                    onDecided={() => {
                        refresh();
                    }}
                    toastSuccess={(m) => toast.success(m)}
                />
            )}
        </PageShell>
    );
}
