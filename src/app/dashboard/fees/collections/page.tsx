'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Download } from 'lucide-react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { INTL_LOCALE, type Locale } from '@/i18n/config';
import { PageBody, PageHeader, PageShell } from '@/components/ui/PageHeader';
import { StatGrid, StatTile } from '@/components/ui/StatTile';
import { Money, formatINR, formatINRShort } from '@/components/ui/Money';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { FilterField, SegmentedControl } from '@/components/ui/FilterBar';
import { Input } from '@/components/ui/Field';
import { Detail, DetailGrid, Note, Panel, PanelBody, PanelHeader } from '@/components/ui/Panel';
import { Button } from '@/components/ui/button';
import { CHART_CURSOR, CHART_GRID, CHART_TICK, CHART_TOOLTIP, categorical } from '@/lib/chartTokens';
import {
    METHOD_ORDER,
    buckets,
    collections,
    presetRange,
    rangeDays,
    receiptsCsv,
    todayIST,
    type CollectionsSummary,
    type PeriodPreset,
} from '@/lib/collections';

const PRESETS: PeriodPreset[] = ['today', 'week', 'month', 'session', 'custom'];
const KNOWN_METHODS = METHOD_ORDER as readonly string[];
const RZ_STATES = ['SUCCESS', 'FAILED', 'ABANDONED', 'INITIATED'] as const;

/** A method's chart colour: fixed by its place in METHOD_ORDER, never by what a period has. */
const methodColour = (m: string) => categorical(KNOWN_METHODS.includes(m) ? KNOWN_METHODS.indexOf(m) : 99);

type ClassRow = CollectionsSummary['byClass'][number];
interface CollectorRow {
    key: string;
    name: string | null;
    receipts: number;
    amount: number;
    methods: { method: string; amount: number }[];
}

export default function CollectionsPage() {
    const t = useTranslations('fees.collections');
    const tg = useTranslations('nav.group');
    const tm = useTranslations('directUpi.staff.method');
    const locale = useLocale() as Locale;
    const intl = INTL_LOCALE[locale];

    const [preset, setPreset] = useState<PeriodPreset>('month');
    const [range, setRange] = useState(() => presetRange('month'));
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    const days = rangeDays(range.from, range.to);
    const problem = !range.from || !range.to ? 'badRange' : days < 1 ? 'badRange' : days > 366 ? 'tooLong' : null;

    const { data, error, isLoading } = useSWR(
        problem ? null : ['fees/collections', range.from, range.to],
        () => collections.summary(range.from, range.to),
        { keepPreviousData: true, revalidateOnFocus: false },
    );

    const methodLabel = (m: string) =>
        KNOWN_METHODS.includes(m) ? tm(m as (typeof METHOD_ORDER)[number]) : m;

    const choosePreset = (p: PeriodPreset) => {
        setPreset(p);
        if (p !== 'custom') setRange(presetRange(p));
    };

    // ── Trend: one row per day or month, one stacked series per method ──
    const { trendRows, trendMethods } = useMemo(() => {
        if (!data) return { trendRows: [], trendMethods: [] as string[] };
        const { from, to, bucket } = data.period;
        const methods = [...new Set(data.trend.map((r) => r.method))].sort(
            (a, b) => (KNOWN_METHODS.indexOf(a) + 1 || 99) - (KNOWN_METHODS.indexOf(b) + 1 || 99),
        );
        const fmt = new Intl.DateTimeFormat(
            intl,
            bucket === 'day' ? { day: 'numeric', month: 'short' } : { month: 'short', year: '2-digit' },
        );
        const rows = buckets(from, to, bucket).map((d) => {
            const row: Record<string, string | number> = { date: d, label: fmt.format(new Date(`${d}T00:00:00`)) };
            for (const m of methods) row[m] = 0;
            return row;
        });
        const byDate = new Map(rows.map((r) => [r.date as string, r]));
        for (const r of data.trend) {
            const row = byDate.get(r.date);
            if (row) row[r.method] = (row[r.method] as number) + r.amount;
        }
        return { trendRows: rows, trendMethods: methods };
    }, [data, intl]);

    // ── Counter staff: one row per person, their methods inside ──
    const collectors = useMemo<CollectorRow[]>(() => {
        const map = new Map<string, CollectorRow>();
        for (const r of data?.byCollector ?? []) {
            const key = String(r.userId ?? 'none');
            const row = map.get(key) ?? { key, name: r.name, receipts: 0, amount: 0, methods: [] };
            row.receipts += r.receipts;
            row.amount += r.amount;
            row.methods.push({ method: r.method, amount: r.amount });
            map.set(key, row);
        }
        return [...map.values()].sort((a, b) => b.amount - a.amount);
    }, [data]);

    const total = data?.totals.amount ?? 0;
    const pct = (amount: number) => (total > 0 ? Math.round((amount / total) * 1000) / 10 : 0);

    const classColumns: Column<ClassRow>[] = [
        {
            key: 'class',
            header: t('col.class'),
            card: 'title',
            render: (r) => <span className="font-medium text-ink">{r.className ?? t('noClass')}</span>,
            sortValue: (r) => r.className ?? '',
        },
        { key: 'students', header: t('col.students'), align: 'right', render: (r) => <span className="tabular">{r.students}</span>, sortValue: (r) => r.students },
        { key: 'receipts', header: t('col.receipts'), align: 'right', hideBelow: 'sm', render: (r) => <span className="tabular">{r.receipts}</span>, sortValue: (r) => r.receipts },
        { key: 'amount', header: t('col.amount'), align: 'right', card: 'trailing', render: (r) => <Money symbol amount={r.amount} />, sortValue: (r) => r.amount },
        { key: 'share', header: t('col.share'), align: 'right', hideBelow: 'md', render: (r) => <span className="tabular text-ink-muted">{pct(r.amount)}%</span>, sortValue: (r) => r.amount },
    ];

    const collectorColumns: Column<CollectorRow>[] = [
        {
            key: 'staff',
            header: t('col.staff'),
            card: 'title',
            render: (r) => <span className="font-medium text-ink">{r.name ?? t('unknownStaff')}</span>,
            sortValue: (r) => r.name ?? '',
        },
        {
            key: 'methods',
            header: t('col.methods'),
            card: 'meta',
            render: (r) => (
                <span className="text-[13px] text-ink-muted">
                    {r.methods.map((m) => `${methodLabel(m.method)} ${formatINR(m.amount, { symbol: true })}`).join(' · ')}
                </span>
            ),
        },
        { key: 'receipts', header: t('col.receipts'), align: 'right', hideBelow: 'sm', render: (r) => <span className="tabular">{r.receipts}</span>, sortValue: (r) => r.receipts },
        { key: 'amount', header: t('col.amount'), align: 'right', card: 'trailing', render: (r) => <Money symbol amount={r.amount} />, sortValue: (r) => r.amount },
    ];

    const downloadCsv = async () => {
        setDownloading(true);
        setDownloadError(null);
        try {
            const rows = await collections.receipts(range.from, range.to);
            if (rows.length === 0) {
                setDownloadError(t('noReceipts'));
                return;
            }
            const url = URL.createObjectURL(new Blob([receiptsCsv(rows)], { type: 'text/csv;charset=utf-8' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `collections-${range.from}-to-${range.to}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } catch {
            setDownloadError(t('downloadFailed'));
        } finally {
            setDownloading(false);
        }
    };

    const online = data?.online;
    const avgHours = online?.approved.avgHoursToDecide;
    const showHealth =
        !!online &&
        (online.pending.count > 0 ||
            online.approved.count > 0 ||
            online.rejected.count > 0 ||
            online.unpaid.count > 0 ||
            online.razorpay.length > 0);

    return (
        <PageShell>
            <PageHeader
                section={tg('fees')}
                title={t('title')}
                description={t('subtitle')}
                actions={
                    <Button variant="outline" onClick={downloadCsv} disabled={downloading || !!problem}>
                        <Download />
                        {downloading ? t('downloading') : t('download')}
                    </Button>
                }
            />
            <PageBody stagger>
                {/* ── Period ── */}
                <div className="flex flex-wrap items-end gap-3">
                    <div className="-mx-1 max-w-full overflow-x-auto px-1">
                        <SegmentedControl
                            value={preset}
                            onValueChange={choosePreset}
                            options={PRESETS.map((p) => ({ value: p, label: t(`preset.${p}`) }))}
                        />
                    </div>
                    <div className="flex w-full gap-3 sm:w-auto">
                        <FilterField label={t('from')} width="md" className="flex-1 sm:flex-none">
                            <Input
                                type="date"
                                value={range.from}
                                max={range.to || undefined}
                                onChange={(e) => {
                                    setPreset('custom');
                                    setRange((r) => ({ ...r, from: e.target.value }));
                                }}
                            />
                        </FilterField>
                        <FilterField label={t('to')} width="md" className="flex-1 sm:flex-none">
                            <Input
                                type="date"
                                value={range.to}
                                min={range.from || undefined}
                                max={todayIST()}
                                onChange={(e) => {
                                    setPreset('custom');
                                    setRange((r) => ({ ...r, to: e.target.value }));
                                }}
                            />
                        </FilterField>
                    </div>
                </div>

                {problem && (
                    <Note pigment="attn" icon={<AlertTriangle />}>
                        {t(problem)}
                    </Note>
                )}
                {downloadError && <Note pigment="attn">{downloadError}</Note>}
                {error && !problem && (
                    <Note pigment="danger" icon={<AlertTriangle />}>
                        {t('loadFailed')}
                    </Note>
                )}

                {/* ── Headline ── */}
                <StatGrid columns={4}>
                    <StatTile
                        label={t('collected')}
                        value={<Money symbol short={total >= 1_00_000} amount={total} />}
                        hint={data ? t('collectedHint', { receipts: data.totals.receipts, students: data.totals.students }) : undefined}
                        pigment="success"
                    />
                    <StatTile
                        label={t('online')}
                        value={<Money symbol short={(data?.totals.online ?? 0) >= 1_00_000} amount={data?.totals.online ?? 0} />}
                        hint={data ? t('onlineHint', { pct: pct(data.totals.online) }) : undefined}
                        pigment="info"
                    />
                    <Link href="/dashboard/fees/online-payments" aria-label={t('openQueue')} className="block rounded-xl">
                        <StatTile
                            label={t('waiting')}
                            value={<Money symbol amount={online?.pending.amount ?? 0} />}
                            hint={
                                online
                                    ? online.pending.olderThan2Days > 0
                                        ? t('waitingOld', { count: online.pending.olderThan2Days })
                                        : t('waitingHint', { count: online.pending.count })
                                    : undefined
                            }
                            pigment="attn"
                            className="h-full"
                        />
                    </Link>
                    <StatTile
                        label={t('adjusted')}
                        value={<Money symbol amount={(data?.adjustments.refunds.amount ?? 0) + (data?.adjustments.waiveOffs.amount ?? 0)} />}
                        hint={
                            data
                                ? t('adjustedHint', {
                                      refunds: formatINR(data.adjustments.refunds.amount, { symbol: true }),
                                      waived: formatINR(data.adjustments.waiveOffs.amount, { symbol: true }),
                                  })
                                : undefined
                        }
                        pigment="danger"
                    />
                </StatGrid>

                {/* ── Trend + methods ── */}
                <div className="grid gap-4 lg:grid-cols-3">
                    <Panel className="lg:col-span-2">
                        <PanelHeader
                            title={t('trend')}
                            description={data?.period.bucket === 'month' ? t('trendMonthly') : t('trendDaily')}
                        />
                        <PanelBody>
                            {data && total === 0 ? (
                                <p className="py-16 text-center text-[13.5px] text-ink-muted">{t('empty')}</p>
                            ) : (
                                <div className="h-64 sm:h-72" aria-busy={isLoading}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={trendRows} margin={{ left: -8, right: 4 }}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID} />
                                            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={CHART_TICK} minTickGap={12} />
                                            <YAxis
                                                axisLine={false}
                                                tickLine={false}
                                                tick={CHART_TICK}
                                                width={52}
                                                tickFormatter={(v: number) => `₹${formatINRShort(v)}`}
                                            />
                                            <Tooltip
                                                {...CHART_TOOLTIP}
                                                cursor={CHART_CURSOR}
                                                formatter={(v, name) => [formatINR(Number(v), { symbol: true }), methodLabel(String(name))]}
                                            />
                                            {trendMethods.map((m, i) => (
                                                <Bar
                                                    key={m}
                                                    dataKey={m}
                                                    stackId="paid"
                                                    fill={methodColour(m)}
                                                    radius={i === trendMethods.length - 1 ? [3, 3, 0, 0] : 0}
                                                    maxBarSize={36}
                                                />
                                            ))}
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </PanelBody>
                    </Panel>

                    <Panel>
                        <PanelHeader title={t('byMethod')} />
                        <PanelBody>
                            {data && data.byMethod.length === 0 ? (
                                <p className="py-6 text-center text-[13.5px] text-ink-muted">{t('empty')}</p>
                            ) : (
                                <ul className="space-y-3.5">
                                    {(data?.byMethod ?? []).map((m) => (
                                        <li key={m.method}>
                                            <div className="flex items-baseline justify-between gap-3">
                                                <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-ink">
                                                    <span
                                                        aria-hidden
                                                        className="size-2.5 shrink-0 rounded-sm"
                                                        style={{ background: methodColour(m.method) }}
                                                    />
                                                    <span className="truncate">{methodLabel(m.method)}</span>
                                                </span>
                                                <Money symbol amount={m.amount} className="text-[13.5px]" />
                                            </div>
                                            <div className="mt-1.5 flex items-center gap-2">
                                                <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-inset">
                                                    <div
                                                        className="h-full rounded-full"
                                                        style={{ width: `${pct(m.amount)}%`, background: methodColour(m.method) }}
                                                    />
                                                </div>
                                                <span className="shrink-0 text-right text-[12px] whitespace-nowrap text-ink-muted tabular">
                                                    {pct(m.amount)}% · {t('receipts', { count: m.receipts })}
                                                </span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </PanelBody>
                    </Panel>
                </div>

                {/* ── Online payment health ── */}
                {showHealth && online && (
                    <Panel>
                        <PanelHeader title={t('health')} description={t('healthHint')} />
                        <PanelBody className="grid gap-6 md:grid-cols-2">
                            <div>
                                <p className="eyebrow mb-3">{t('directUpi')}</p>
                                <DetailGrid columns={2}>
                                    <Detail label={t('approved')}>
                                        <Money symbol amount={online.approved.amount} /> · {online.approved.count}
                                    </Detail>
                                    <Detail label={t('rejected')}>
                                        <Money symbol amount={online.rejected.amount} /> · {online.rejected.count}
                                    </Detail>
                                    <Detail label={t('unpaid')}>
                                        <Money symbol amount={online.unpaid.amount} /> · {online.unpaid.count}
                                    </Detail>
                                    <Detail label={t('avgTime')}>
                                        {avgHours == null
                                            ? '—'
                                            : avgHours < 1
                                              ? t('minutes', { minutes: Math.max(1, Math.round(avgHours * 60)) })
                                              : t('hours', { hours: Math.round(avgHours * 10) / 10 })}
                                    </Detail>
                                </DetailGrid>
                            </div>
                            <div>
                                <p className="eyebrow mb-3">{t('razorpay')}</p>
                                {online.razorpay.length === 0 ? (
                                    <p className="text-[13.5px] text-ink-muted">{t('rz.none')}</p>
                                ) : (
                                    <DetailGrid columns={2}>
                                        {online.razorpay.map((r) => (
                                            <Detail
                                                key={r.state}
                                                label={(RZ_STATES as readonly string[]).includes(r.state) ? t(`rz.${r.state as (typeof RZ_STATES)[number]}`) : r.state}
                                            >
                                                <Money symbol amount={r.amount} /> · {r.count}
                                            </Detail>
                                        ))}
                                    </DetailGrid>
                                )}
                            </div>
                        </PanelBody>
                    </Panel>
                )}

                {/* ── Breakdown tables ── */}
                <div className="grid gap-4 xl:grid-cols-2">
                    <div>
                        <h2 className="mb-2 font-display text-[16px] font-semibold text-ink">{t('byClass')}</h2>
                        <DataTable
                            columns={classColumns}
                            data={data?.byClass ?? null}
                            rowKey={(r) => String(r.classId ?? 'none')}
                            loading={isLoading && !data}
                            emptyMessage={t('empty')}
                            defaultSort={{ key: 'amount', direction: 'desc' }}
                            dense
                        />
                    </div>
                    <div>
                        <h2 className="font-display text-[16px] font-semibold text-ink">{t('byCollector')}</h2>
                        <p className="mb-2 text-[12.5px] text-ink-muted">{t('byCollectorHint')}</p>
                        <DataTable
                            columns={collectorColumns}
                            data={data ? collectors : null}
                            rowKey={(r) => r.key}
                            loading={isLoading && !data}
                            emptyMessage={t('empty')}
                            defaultSort={{ key: 'amount', direction: 'desc' }}
                            dense
                        />
                    </div>
                </div>
            </PageBody>
        </PageShell>
    );
}
