import { MessageCircle } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../../context/StoreContext.jsx';
import { buildWhatsAppUrl, isWhatsAppConfigured } from '../../lib/utils.js';

export default function WhatsAppFloat() {
  const { siteSettings, showToast } = useStore();
  const { pathname } = useLocation();

  // Hide inside Admin console so it never covers tables/drawers
  if (pathname.startsWith('/admin')) return null;

  const rawNumber = siteSettings?.whatsappNumber || 'WHATSAPP_PHONE_NUMBER';
  const configured = isWhatsAppConfigured(rawNumber);
  const href = buildWhatsAppUrl(
    rawNumber,
    siteSettings?.whatsappDefaultMessage || 'Hello TechVault! I have a question.'
  );

  const handleClick = (e) => {
    if (!configured) {
      e.preventDefault();
      showToast(
        'WhatsApp number placeholder is not configured yet. Update WHATSAPP_PHONE_NUMBER in Admin → Settings.',
        'info'
      );
    }
  };

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      aria-label="Contact us on WhatsApp"
      title={configured ? 'Chat on WhatsApp' : 'WhatsApp (configure WHATSAPP_PHONE_NUMBER in Admin Settings)'}
      className="tv-whatsapp-float-offset fixed right-4 sm:right-6 z-40 group flex items-center justify-center w-12 h-12 sm:w-13 sm:h-13 p-0 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-600 text-white shadow-lg shadow-emerald-900/25 hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200"
    >
      <MessageCircle className="w-6 h-6 fill-white/15 shrink-0" />
    </a>
  );
}
