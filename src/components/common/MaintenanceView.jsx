import { Link } from 'react-router-dom';
import { Wrench, MessageCircle, Shield, Mail, Phone } from 'lucide-react';
import { buildWhatsAppUrl, isWhatsAppConfigured } from '../../lib/utils.js';

export default function MaintenanceView({ siteSettings }) {
  const waNumber = siteSettings?.whatsappNumber || 'WHATSAPP_PHONE_NUMBER';
  const waConfigured = isWhatsAppConfigured(waNumber);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#060b14] via-[#0b1f3a] to-[#0b63ce] p-4 sm:p-8 text-white">
      <div className="w-full max-w-xl bg-white/10 backdrop-blur-md border border-white/15 rounded-3xl p-6 sm:p-10 text-center space-y-6 shadow-2xl">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
          <Wrench className="w-8 h-8 text-sky-300" />
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">
            {siteSettings?.storeName || 'TechVault Electronics'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {siteSettings?.maintenanceTitle || 'Scheduled System Upgrade in Progress'}
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-md mx-auto">
            {siteSettings?.maintenanceMessage ||
              'We are upgrading our catalog and checkout experience to serve you faster. Please check back shortly.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-sky-100/90 pt-2">
          {siteSettings?.hotline && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10">
              <Phone className="w-3.5 h-3.5" /> {siteSettings.hotline}
            </span>
          )}
          {siteSettings?.supportEmail && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10">
              <Mail className="w-3.5 h-3.5" /> {siteSettings.supportEmail}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <a
            href={buildWhatsAppUrl(waNumber, siteSettings?.whatsappDefaultMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            {waConfigured ? 'Message on WhatsApp' : 'WhatsApp (Setup Needed)'}
          </a>
          <Link
            to="/admin"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-sm font-semibold transition-colors"
          >
            <Shield className="w-4 h-4" />
            Admin Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
