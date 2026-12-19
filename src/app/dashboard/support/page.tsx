"use client";

import { useState, useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getUser } from "@/lib/auth";
import { useRoleLabel } from "@/i18n/useRoleLabel";
import QRCode from "react-qr-code";
import QRCodeGen from "qrcode";
import { Mail, MessageCircle, ChevronDown, ChevronUp, Printer, PlayCircle } from "lucide-react";
import { BUS_SHARING_VIDEO_URL } from "@/lib/guide-videos";
import ReactMarkdown from "react-markdown";
import { useSchoolInfo, getSchoolLogoDataUrl } from "@/lib/useSchoolInfo";
import { buildInstallGuideHtml } from "@/lib/install-guide-html";

// Preview shrink factor for the A4 sheet. The `<iframe>` itself always stays
// true 210mm x 297mm — this only scales how it's displayed, so print output
// is never affected.
const INSTALL_GUIDE_PREVIEW_SCALE = 0.55;

export default function DashboardSupportPage() {
  const t = useTranslations("support");
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<"contact" | "faqs" | "install">("faqs");
  const [user, setUser] = useState<any>(null);
  const roleLabel = useRoleLabel(user?.role);

  // Form State
  const [issue, setIssue] = useState("");
  
  // FAQ State
  const [faqs, setFaqs] = useState<{question: string, answer: string}[]>([]);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  // Install guide state — a school-branded, printable "install this app"
  // handout, generated from the same data already trusted for receipts
  // (useSchoolInfo). Unlike the equivalent tool in the hub console, the
  // portal URL never needs deriving or overriding: this page IS the portal
  // the QR code should point at, on whatever host it's actually served
  // from (prod, stage, or a local tunnel), so `window.location.origin` is
  // always correct.
  const schoolInfo = useSchoolInfo();
  // The tenant's real name, resolved per request — a single deployment serves
  // every school, so this can never come from a build-time env var.
  const schoolName = schoolInfo?.name ?? "";
  const [includeLogo, setIncludeLogo] = useState(true);
  const [includeContact, setIncludeContact] = useState(true);
  const [guideSrcDoc, setGuideSrcDoc] = useState("");
  const guideFrameRef = useRef<HTMLIFrameElement>(null);

  const supportNumber = "7838160389";
  const supportEmail = "support@colegios.in";

  useEffect(() => {
    // Load logged in user
    const u = getUser();
    if (u) {
      setUser(u);
    }

    // Load FAQs — the translated file for hi/bn, the English one if that fails.
    let cancelled = false;
    const loadFaqFile = (url: string) =>
      fetch(url).then(res => {
        if (!res.ok) throw new Error("Failed to load FAQs");
        return res.json();
      });
    const localized =
      locale === "hi" || locale === "bn"
        ? loadFaqFile(`/faq.${locale}.json`).catch(() => loadFaqFile('/faq.json'))
        : loadFaqFile('/faq.json');
    localized
      .then(data => { if (!cancelled) setFaqs(data); })
      .catch(err => console.error("Error loading FAQs:", err));
    return () => { cancelled = true; };
  }, [locale]);

  // Regenerate the handout when its tab is opened or an input it depends on
  // changes. Deferred until the tab is actually visited (not on page load)
  // since it costs a network round trip for the base64 logo.
  useEffect(() => {
    if (activeTab !== "install" || !schoolInfo) return;
    let cancelled = false;

    (async () => {
      const logoDataUrl = includeLogo ? await getSchoolLogoDataUrl() : null;
      if (cancelled) return;

      const portalUrl = window.location.origin;
      const qrDataUrl = await QRCodeGen.toDataURL(portalUrl, {
        errorCorrectionLevel: "H",
        width: 256,
        margin: 0,
        color: { dark: "#0C1320", light: "#ffffff" },
      });
      if (cancelled) return;

      setGuideSrcDoc(
        buildInstallGuideHtml({
          schoolName: schoolInfo.name,
          portalUrl,
          qrDataUrl,
          logoUrl: logoDataUrl,
          contactPhone: includeContact ? schoolInfo.phone : null,
          contactEmail: includeContact ? schoolInfo.email : null,
          t,
          lang: locale,
        })
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, schoolInfo, includeLogo, includeContact, t, locale]);

  const printInstallGuide = async () => {
    const frameWindow = guideFrameRef.current?.contentWindow;
    const frameDocument = guideFrameRef.current?.contentDocument;
    if (!frameWindow || !frameDocument) return;
    // Archivo's metrics differ from the fallback stack fitToPage() first
    // measures against — printing before the real face lands can misjudge
    // the one-page fit for long school names.
    await frameDocument.fonts?.ready;
    frameWindow.focus();
    frameWindow.print();
  };

  const handleWhatsAppSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!issue || !user) return;
    
    // Construct the WhatsApp message
    const name = `${user.firstName || ''} ${user.lastName || ''}`.trim();
    const message = `Hello, I need help.\n\n*Name:* ${name}\n*Mobile:* ${user.mobile || 'N/A'}\n*School:* ${schoolName || 'N/A'}\n*Role:* ${user.role || 'N/A'}\n\n*Issue Details:*\n${issue}`;
    
    // Encode the URI and redirect to wa.me
    const encodeMessage = encodeURIComponent(message);
    const waUrl = `https://wa.me/91${supportNumber}?text=${encodeMessage}`;
    
    window.open(waUrl, '_blank');
  };

  const toggleFaq = (index: number) => {
    if (openFaqIndex === index) {
      setOpenFaqIndex(null); // Close if already open
    } else {
      setOpenFaqIndex(index);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full">
      <div className="mb-8">
        <h1 className="font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-ink">{t("page.title")}</h1>
        <p className="text-slate-500 mt-2">{t("page.subtitle")}</p>
      </div>

      {/* Tabs Layout */}
      <div className="flex border-b border-slate-200 mb-8">
        <button
          onClick={() => setActiveTab("faqs")}
          className={`pb-4 px-6 text-sm font-semibold transition-colors border-b-2 ${
            activeTab === "faqs" 
              ? "border-blue-600 text-blue-600" 
              : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
          }`}
        >
          {t("tabs.faqs")}
        </button>
        <button
          onClick={() => setActiveTab("contact")}
          className={`pb-4 px-6 text-sm font-semibold transition-colors border-b-2 ${
            activeTab === "contact" 
              ? "border-blue-600 text-blue-600" 
              : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
          }`}
        >
          {t("tabs.contact")}
        </button>
        <button
          onClick={() => setActiveTab("install")}
          className={`pb-4 px-6 text-sm font-semibold transition-colors border-b-2 ${
            activeTab === "install"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
          }`}
        >
          {t("tabs.install")}
        </button>
      </div>

      {/* Tab Content */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden min-h-125">
        
        {/* FAQs Section */}
        {activeTab === "faqs" && (
          <div className="p-6 md:p-8">
            <div className="mb-8 max-w-4xl">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">{t("videos.title")}</h2>
              <a
                href={BUS_SHARING_VIDEO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 md:p-5 border border-slate-200 rounded-xl bg-slate-50 hover:bg-slate-100/50 transition-colors"
              >
                <PlayCircle className="size-6 shrink-0 text-blue-600" aria-hidden />
                <span className="flex-1 font-semibold text-slate-800">{t("videos.busSharing")}</span>
                <span className="shrink-0 text-sm font-semibold text-blue-600">{t("videos.watch")}</span>
              </a>
            </div>
            <h2 className="text-xl font-semibold text-slate-800 mb-6">{t("faqs.title")}</h2>
            {faqs.length === 0 ? (
              <div className="text-center text-slate-500 py-12">
                <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                {t("faqs.loading")}
              </div>
            ) : (
              <div className="space-y-4 max-w-4xl">
                {faqs.map((faq, index) => (
                  <div key={index} className="border border-slate-200 rounded-xl overflow-hidden transition-all duration-200 bg-slate-50 hover:bg-slate-100/50">
                    <button
                      onClick={() => toggleFaq(index)}
                      className="w-full flex items-center justify-between p-4 md:p-5 text-left focus:outline-none"
                    >
                      <span className="font-semibold text-slate-800 pr-8">{faq.question}</span>
                      <span className="text-slate-400 shrink-0">
                        {openFaqIndex === index ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                      </span>
                    </button>
                    
                    <div 
                      className={`overflow-hidden transition-all duration-300 ease-in-out ${
                        openFaqIndex === index ? "max-h-96 opacity-100" : "max-h-0 opacity-0"
                      }`}
                    >
                      <div className="p-4 md:p-5 pt-0 text-slate-600 border-t border-slate-200 bg-white leading-relaxed">
                        <ReactMarkdown
                          components={{
                            strong: ({node, ...props}) => <strong className="font-semibold text-slate-800" {...props} />
                          }}
                        >
                          {faq.answer}
                        </ReactMarkdown>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            
            <div className="mt-12 p-6 bg-blue-50 rounded-xl border border-blue-100 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-blue-900 font-semibold mb-1">{t("faqs.stillNeedHelp")}</h3>
                <p className="text-blue-700/80 text-sm">{t("faqs.stillNeedHelpBody")}</p>
              </div>
              <button 
                onClick={() => setActiveTab("contact")}
                className="shrink-0 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-xs transition-colors"
              >
                {t("faqs.contactUs")}
              </button>
            </div>
          </div>
        )}

        {/* Contact form Section */}
        {activeTab === "contact" && (
          <div className="flex flex-col md:flex-row h-full">
            {/* Left Contact Info */}
            <div className="md:w-5/12 bg-slate-50 p-6 md:p-8 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col justify-between">
              <div>
                <h2 className="text-xl font-semibold text-slate-800 mb-6">{t("contact.title")}</h2>
                
                <div className="space-y-4">
                  <div className="flex items-start gap-4 p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
                      <Mail size={20} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5">{t("contact.emailUs")}</p>
                      <a href={`mailto:${supportEmail}`} className="font-medium text-slate-800 hover:text-blue-600 transition-colors">
                        {supportEmail}
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-4 p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
                    <div className="p-2.5 bg-green-50 text-green-600 rounded-lg">
                      <MessageCircle size={20} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5">WhatsApp</p>
                      <p className="font-medium text-slate-800">+91 {supportNumber}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="hidden md:flex flex-col items-center mt-12 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
                <QRCode value={`https://wa.me/91${supportNumber}`} size={120} level="M" />
                <p className="text-slate-500 text-xs font-medium uppercase tracking-widest mt-4">{t("contact.scanToConnect")}</p>
              </div>
            </div>

            {/* Right Contact Form */}
            <div className="flex-1 p-6 md:p-8">
              <form onSubmit={handleWhatsAppSubmit} className="max-w-md mx-auto xl:mx-0 xl:max-w-lg space-y-5">
                
                {/* Prefilled Profile details summary */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">{t("contact.yourDetails")}</p>
                  <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-sm">
                     <div className="text-slate-500">{t("contact.name")}</div>
                     <div className="font-medium text-slate-800 text-right">{user?.firstName} {user?.lastName}</div>
                     <div className="text-slate-500">{t("contact.mobile")}</div>
                     <div className="font-medium text-slate-800 text-right">{user?.mobile || t("contact.notAvailable")}</div>
                     <div className="text-slate-500">{t("contact.role")}</div>
                     <div className="font-medium text-slate-800 text-right capitalize">{roleLabel}</div>
                     <div className="text-slate-500">{t("contact.school")}</div>
                     <div className="font-medium text-slate-800 text-right">{schoolName || '—'}</div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">{t("contact.howCanWeHelp")} <span className="text-red-500">*</span></label>
                  <textarea
                    required
                    value={issue}
                    onChange={(e) => setIssue(e.target.value)}
                    rows={5}
                    placeholder={t("contact.issuePlaceholder")}
                    className="w-full bg-white border border-slate-300 text-slate-900 placeholder-slate-400 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-transparent transition-shadow resize-none"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full relative group overflow-hidden py-3.5 rounded-xl font-bold text-white bg-green-600 hover:bg-green-500 shadow-md transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    <MessageCircle size={20} />
                    <span>{t("contact.sendWhatsApp")}</span>
                  </button>
                  <p className="text-center text-xs text-slate-500 mt-3">
                    {t("contact.sendHint")}
                  </p>
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Install Guide Section */}
        {activeTab === "install" && (
          <div className="p-6 md:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-semibold text-slate-800 mb-1">{t("install.title")}</h2>
                <p className="text-slate-500 text-sm max-w-xl">
                  {t("install.subtitle")}
                </p>
              </div>
              <button
                onClick={() => void printInstallGuide()}
                disabled={!guideSrcDoc}
                className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg shadow-xs transition-colors"
              >
                <Printer size={16} />
                {t("install.print")}
              </button>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2 mb-5">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLogo}
                  onChange={(e) => setIncludeLogo(e.target.checked)}
                  disabled={!schoolInfo?.logoUrl}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                />
                {t("install.includeLogo")}
                {!schoolInfo?.logoUrl && (
                  <span className="text-xs text-slate-400">{t("install.noneUploaded")}</span>
                )}
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeContact}
                  onChange={(e) => setIncludeContact(e.target.checked)}
                  disabled={!schoolInfo?.phone && !schoolInfo?.email}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                />
                {t("install.includeContact")}
                {!schoolInfo?.phone && !schoolInfo?.email && (
                  <span className="text-xs text-slate-400">{t("install.noneOnFile")}</span>
                )}
              </label>
            </div>

            <div className="overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
              {/* Outer box is sized to the post-scale footprint so the scroll
                  container never inherits the pre-scale 210mm x 297mm — the
                  sheet stays true A4 (what prints), the preview just shrinks. */}
              <div
                className="mx-auto"
                style={{
                  width: `calc(210mm * ${INSTALL_GUIDE_PREVIEW_SCALE})`,
                  height: `calc(297mm * ${INSTALL_GUIDE_PREVIEW_SCALE})`,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: "210mm",
                    height: "297mm",
                    transform: `scale(${INSTALL_GUIDE_PREVIEW_SCALE})`,
                    transformOrigin: "top left",
                  }}
                >
                  {guideSrcDoc ? (
                    <iframe
                      ref={guideFrameRef}
                      srcDoc={guideSrcDoc}
                      title={t("install.previewTitle")}
                      style={{ width: "210mm", height: "297mm", border: "none", background: "#fff", display: "block" }}
                    />
                  ) : (
                    <div
                      style={{ width: "210mm", height: "297mm" }}
                      className="flex items-center justify-center bg-white text-slate-400 text-sm"
                    >
                      {t("install.preparing")}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-3">
              {t.rich("install.printTip", {
                b: (c) => <span className="text-slate-700 font-medium">{c}</span>,
              })}
            </p>
          </div>
        )}
      </div>

    </div>
  );
}
