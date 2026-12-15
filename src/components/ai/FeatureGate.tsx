"use client";
/**
 * FeatureGate — wraps an AI feature page.
 * Shows the feature if the user's plan includes it; otherwise shows a
 * lock screen with an upgrade prompt.
 */
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Lock, ArrowUpCircle, Sparkles, RefreshCw, WifiOff } from "lucide-react";
import { useAiAccess } from "@/lib/ai-access";
import { useInNativeApp } from "@/lib/native-app";
import { INTL_LOCALE, type Locale } from "@/i18n/config";

/** Features with a translated name (planGate.feature.*). */
const FEATURE_KEYS = [
  "chat",
  "quiz",
  "explain_topic",
  "lesson_plan",
  "question_paper",
  "worksheet",
  "assignment",
  "learning_path",
  "teacher_chat",
] as const;
type FeatureKey = (typeof FEATURE_KEYS)[number];
const isFeatureKey = (f: string): f is FeatureKey => (FEATURE_KEYS as readonly string[]).includes(f);

/** AI platform roles with a translated plural (planGate.role.*). */
const ROLE_KEYS = ["student", "teacher"] as const;
type RoleKey = (typeof ROLE_KEYS)[number];
const isRoleKey = (r: string): r is RoleKey => (ROLE_KEYS as readonly string[]).includes(r);

interface Props {
  feature: string;
  children: React.ReactNode;
  /** If provided, the upgrade CTA calls this instead of linking to /dashboard/ai/subscription
   *  (used on portals where that route isn't reachable, e.g. the parent portal). */
  onUpgradeClick?: () => void;
}

export function FeatureGate({ feature, children, onUpgradeClick }: Props) {
  const access = useAiAccess();
  const t = useTranslations("ai.planGate");
  // Google Play: no buying, and no pointing to buying, inside the Android app.
  const inApp = useInNativeApp();
  const locale = useLocale() as Locale;
  const featureName = (f: string) => (isFeatureKey(f) ? t(`feature.${f}`) : f.replace(/_/g, " "));

  // ── Loading skeleton ───────────────────────────────────────────────────────
  if (access.loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-4 animate-pulse">
        <div className="h-8 w-48 bg-slate-200 dark:bg-white/10 rounded-xl" />
        <div className="h-4 w-full bg-slate-200 dark:bg-white/10 rounded-lg" />
        <div className="h-4 w-3/4 bg-slate-200 dark:bg-white/10 rounded-lg" />
        <div className="h-40 w-full bg-slate-200 dark:bg-white/10 rounded-2xl" />
      </div>
    );
  }

  // ── Status check failed — plan is unknown, don't show the subscribe upsell ─
  if (access.unreachable) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 flex flex-col items-center text-center gap-5">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center shadow-sm">
          <WifiOff className="w-7 h-7 text-slate-400" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-ink">{t("unreachableTitle")}</h2>
          <p className="text-sm text-ink-muted leading-relaxed max-w-sm">
            {t("unreachableBody")}
          </p>
        </div>
        <button
          onClick={() => access.refetch()}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors shadow-sm"
        >
          <RefreshCw className="w-4 h-4" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  // ── Role check (configurable from hub admin) ───────────────────────────────
  // If the feature has an allowed-roles list and the user has none of them,
  // show a role message instead of an upgrade prompt.
  const allowedRoles = access.featureRoles[feature];
  const roleBlocked =
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    access.roles.length > 0 &&
    !access.roles.some((r) => allowedRoles.includes(r));

  if (roleBlocked) {
    const label = featureName(feature);
    const roleText = new Intl.ListFormat(INTL_LOCALE[locale], { type: "conjunction" }).format(
      allowedRoles.map((r) => (isRoleKey(r) ? t(`role.${r}`) : `${r}s`)),
    );
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center">
        <Sparkles className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-ink">{t("roleBlockedTitle")}</h2>
        <p className="text-sm text-ink-muted mt-1">{t("roleBlockedBody", { feature: label, roles: roleText })}</p>
      </div>
    );
  }

  const hasAccess = access.hasActivePlan && access.features[feature] === true;

  // ── Feature available ──────────────────────────────────────────────────────
  if (hasAccess) return <>{children}</>;

  // ── Feature locked ─────────────────────────────────────────────────────────
  const featureLabel = featureName(feature);
  const noActivePlan = !access.hasActivePlan;

  return (
    <div className="max-w-xl mx-auto px-4 py-16 flex flex-col items-center text-center gap-6">
      {/* Icon */}
      <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center shadow-sm">
        <Lock className="w-7 h-7 text-amber-500" />
      </div>

      {/* Heading */}
      <div className="space-y-2">
        <h2 className="text-xl font-bold text-ink">{featureLabel}</h2>
        {noActivePlan ? (
          <p className="text-sm text-ink-muted leading-relaxed max-w-sm">
            {inApp ? t("noPlanApp") : t("noPlan")}
          </p>
        ) : (
          <p className="text-sm text-ink-muted leading-relaxed max-w-sm">
            {t.rich(inApp ? "planMissingApp" : "planMissing", {
              plan: access.planDisplayName,
              b: (c) => <span className="font-semibold text-ink">{c}</span>,
            })}
          </p>
        )}
      </div>

      {/* CTA */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {inApp ? null : onUpgradeClick ? (
          <button
            onClick={onUpgradeClick}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors shadow-sm"
          >
            <ArrowUpCircle className="w-4 h-4" />
            {noActivePlan ? t("viewPlans") : t("upgradePlan")}
          </button>
        ) : (
          <Link
            href="/dashboard/ai/subscription"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors shadow-sm"
          >
            <ArrowUpCircle className="w-4 h-4" />
            {noActivePlan ? t("viewPlans") : t("upgradePlan")}
          </Link>
        )}

        {/* Already subscribed but still shown as locked? Force a fresh check —
            this clears the cached access result that may predate the
            subscription becoming active. */}
        <button
          onClick={() => access.refetch()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-ink-muted text-sm font-medium hover:text-ink hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          {t("refreshStatus")}
        </button>
      </div>

      {/* Blurred preview */}
      <div className="mt-2 w-full rounded-2xl border border-dashed border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-white/40 to-white/90 dark:via-slate-900/40 dark:to-slate-900/90 z-10" />
        <div className="space-y-3 blur-[3px] opacity-50 select-none pointer-events-none">
          <div className="h-4 w-2/3 bg-slate-300 dark:bg-white/20 rounded" />
          <div className="h-4 w-full bg-slate-300 dark:bg-white/20 rounded" />
          <div className="h-4 w-5/6 bg-slate-300 dark:bg-white/20 rounded" />
          <div className="h-10 w-full bg-slate-300 dark:bg-white/20 rounded-xl" />
          <div className="h-4 w-3/4 bg-slate-300 dark:bg-white/20 rounded" />
          <div className="h-10 w-32 bg-violet-200 dark:bg-violet-900/40 rounded-xl" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center z-20">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-800 shadow-lg rounded-xl px-4 py-2.5 text-sm font-semibold text-ink border border-slate-100 dark:border-white/10">
            <Sparkles className="w-4 h-4 text-violet-500" />
            {inApp ? t("lockedApp") : t("upgradeToUnlock")}
          </div>
        </div>
      </div>
    </div>
  );
}
